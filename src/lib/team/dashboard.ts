import { createClient } from '@/lib/supabase'
import { isClosed, statusLabel } from '@/lib/research/types'
import { needsSetup, type Investigation } from '@/lib/team/queries'

export type MemberRow = { investigation_id: string; user_id: string; role: string; added_at: string }

export type ActivityLabel = 'Created' | 'Updated' | 'Member'

export type ActivityItem = {
  key: string
  at: string
  text: string
  actor: string | null
  href: string
  context: string
  kind: 'investigation' | 'member'
  /** Short type used by the charts and the list: Created, Updated or Member. */
  label: ActivityLabel
}

export type AttentionItem = { key: string; title: string; reason: string; href: string; action: string }

export type Calendar = {
  /** Twelve weeks, Monday-first, oldest first. */
  weeks: { start: string; n: number }[]
  /** Five weeks of days (35 cells) ending on the current week, so the grid is Monday to Sunday. */
  days: { k: string; n: number; future: boolean }[]
  thisWeek: number
  lastWeek: number
  /** Events recorded across the 35-day grid. */
  month: number
}

export type Mix = {
  /** Events in the last 30 days, by type and by who (where known), most first. */
  types: [ActivityLabel, number][]
  people: [string, number][]
  recent: number
}

export type DashboardData = {
  setupNeeded: boolean
  failed: boolean
  investigations: Investigation[]
  /** Investigation ids the signed-in user is a member of. */
  mine: Set<string>
  memberCounts: Record<string, number>
  activity: ActivityItem[]
  calendar: Calendar
  mix: Mix
  /** Time (ms) the data was read, so relative groupings are stable within a render. */
  generatedAt: number
  attention: AttentionItem[]
}

const INV_COLUMNS = 'id, title, summary, objectives, research_question, status, created_at, updated_at'
const MINUTE = 60_000
const DAY = 86_400_000
const TZ = 'Africa/Johannesburg'

/**
 * One round of two parallel reads (investigations, memberships) under the signed-in user's RLS.
 * Everything else on the dashboard is derived from those rows, so there are no duplicate requests.
 *
 * There is no activity-event table yet. The feed and charts are built from timestamps the platform genuinely
 * records (created/updated, member added). Actors are only known where a user id is stored, and other people's
 * names are not readable under profile RLS, so they are shown as "A team member".
 */
export async function getDashboardData(meId: string): Promise<DashboardData> {
  const supabase = createClient()
  const [inv, mem] = await Promise.all([
    supabase.from('investigations').select(INV_COLUMNS).order('updated_at', { ascending: false }).limit(100),
    supabase.from('investigation_members').select('investigation_id, user_id, role, added_at').limit(1000),
  ])

  const errors = [inv.error, mem.error]
  const setupNeeded = errors.some(needsSetup)
  const failed = !setupNeeded && errors.some(Boolean)

  const investigations = (inv.data ?? []) as Investigation[]
  const members = (mem.data ?? []) as MemberRow[]

  const mine = new Set(members.filter(m => m.user_id === meId).map(m => m.investigation_id))
  const memberCounts: Record<string, number> = {}
  for (const m of members) memberCounts[m.investigation_id] = (memberCounts[m.investigation_id] ?? 0) + 1

  const now = Date.now()
  const events = buildActivity(meId, investigations, members)
  return {
    setupNeeded,
    failed,
    investigations,
    mine,
    memberCounts,
    activity: events.slice(0, 6),
    calendar: buildCalendar(events, now),
    mix: buildMix(events, now),
    generatedAt: now,
    attention: buildAttention(investigations, mine),
  }
}

const actorName = (meId: string, id: string | null | undefined) => (id ? (id === meId ? 'You' : 'A team member') : null)

export function buildActivity(meId: string, investigations: Investigation[], members: MemberRow[]): ActivityItem[] {
  const byId = new Map(investigations.map(i => [i.id, i]))
  const lead = new Map<string, string>()
  for (const m of members) if (m.role === 'lead') lead.set(m.investigation_id, m.user_id)

  const items: ActivityItem[] = []
  for (const i of investigations) {
    const href = `/team/investigations/${i.id}`
    items.push({ key: `inv-c-${i.id}`, at: i.created_at, text: 'created the investigation', actor: actorName(meId, lead.get(i.id)), href, context: i.title, kind: 'investigation', label: 'Created' })
    // updated_at is bumped on every edit; only report it when it is clearly later than creation.
    if (new Date(i.updated_at).getTime() - new Date(i.created_at).getTime() > MINUTE) {
      items.push({ key: `inv-u-${i.id}`, at: i.updated_at, text: 'Investigation updated', actor: null, href, context: i.title, kind: 'investigation', label: 'Updated' })
    }
  }
  for (const m of members) {
    const inv = byId.get(m.investigation_id)
    if (!inv || m.role === 'lead') continue
    items.push({
      key: `mem-${m.investigation_id}-${m.user_id}`,
      at: m.added_at,
      text: m.user_id === meId ? 'joined the investigation' : 'was added to the investigation',
      actor: actorName(meId, m.user_id),
      href: `/team/investigations/${inv.id}`,
      context: inv.title,
      kind: 'member',
      label: 'Member',
    })
  }
  return items.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
}

/* ---------- day arithmetic on YYYY-MM-DD keys, in Johannesburg time ---------- */

export const dayKey = (d: Date | string | number) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(d))
const asUtc = (k: string) => new Date(`${k}T12:00:00Z`)
export const addDays = (k: string, n: number) => dayKey(new Date(asUtc(k).getTime() + n * DAY))
/** Monday of the week containing `k`. */
export const startOfWeek = (k: string) => addDays(k, -((asUtc(k).getUTCDay() + 6) % 7))

export function buildCalendar(events: ActivityItem[], now = Date.now()): Calendar {
  const today = dayKey(now)
  const perDay = new Map<string, number>()
  for (const e of events) perDay.set(dayKey(e.at), (perDay.get(dayKey(e.at)) ?? 0) + 1)
  const sum = (from: string, days: number) => Array.from({ length: days }, (_, d) => perDay.get(addDays(from, d)) ?? 0).reduce((a, b) => a + b, 0)

  const first = addDays(startOfWeek(today), -77)
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const start = addDays(first, i * 7)
    return { start, n: sum(start, 7) }
  })
  const gridStart = addDays(startOfWeek(today), -28)
  const days = Array.from({ length: 35 }, (_, i) => {
    const k = addDays(gridStart, i)
    return { k, n: perDay.get(k) ?? 0, future: k > today }
  })
  return { weeks, days, thisWeek: weeks[11].n, lastWeek: weeks[10].n, month: days.reduce((a, d) => a + d.n, 0) }
}

export function buildMix(events: ActivityItem[], now = Date.now()): Mix {
  const cut = addDays(dayKey(now), -29)
  const recent = events.filter(e => dayKey(e.at) >= cut)
  const tally = <K extends string>(f: (e: ActivityItem) => K) =>
    Object.entries(recent.reduce<Record<string, number>>((a, e) => ((a[f(e)] = (a[f(e)] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1]) as [K, number][]
  return { types: tally(e => e.label), people: tally(e => e.actor ?? 'Not recorded'), recent: recent.length }
}

/** Investigations the user belongs to that are still open but missing the basics: a research question or a description. */
export function buildAttention(investigations: Investigation[], mine: Set<string>): AttentionItem[] {
  const out: AttentionItem[] = []
  for (const i of investigations.filter(i => mine.has(i.id) && !isClosed(i.status))) {
    const missing = [!i.research_question && 'a research question', !i.summary && 'a description'].filter(Boolean)
    if (missing.length === 0) continue
    out.push({
      key: `inc-${i.id}`,
      title: i.title,
      reason: `${statusLabel(i.status)}, missing ${missing.join(' and ')}`,
      href: `/team/investigations/${i.id}`,
      action: 'Open investigation',
    })
  }
  return out
}

export function greeting(now = new Date()) {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: TZ }).format(now)) % 24
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export const longDate = (now = new Date()) =>
  new Intl.DateTimeFormat('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }).format(now)

export const shortDay = (k: string) => new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'short', timeZone: TZ }).format(asUtc(k))

export function relativeTime(iso: string, now = Date.now()) {
  const diff = now - new Date(iso).getTime()
  if (diff < 0 || diff < MINUTE) return 'just now'
  const m = Math.floor(diff / MINUTE)
  if (m < 60) return `${m} min ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.floor(h / 24)
  if (d < 7) return `${d} d ago`
  return new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ })
}
