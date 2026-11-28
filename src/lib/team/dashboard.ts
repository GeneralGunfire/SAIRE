import { createClient } from '@/lib/supabase'
import { needsSetup, type Investigation } from '@/lib/team/queries'

export type MemberRow = { investigation_id: string; user_id: string; role: string; added_at: string }

export type ActivityItem = {
  key: string
  at: string
  text: string
  actor: string | null
  href: string
  context: string
  kind: 'investigation' | 'member'
}

export type DayCount = { day: string; count: number }

export type AttentionItem = { key: string; title: string; reason: string; href: string; action: string }

export type DashboardData = {
  setupNeeded: boolean
  failed: boolean
  investigations: Investigation[]
  /** Investigation ids the signed-in user is a member of. */
  mine: Set<string>
  memberCounts: Record<string, number>
  activity: ActivityItem[]
  /** Recorded events per day for the last 28 days, oldest first. Derived from the same real timestamps as the feed. */
  intensity: DayCount[]
  /** Time (ms) the data was read, so relative groupings are stable within a render. */
  generatedAt: number
  attention: AttentionItem[]
}

const INV_COLUMNS = 'id, title, summary, objectives, status, created_at, updated_at'
const MINUTE = 60_000
const TZ = 'Africa/Johannesburg'

/**
 * One round of two parallel reads (investigations, memberships) under the signed-in user's RLS.
 * Everything else on the dashboard is derived from those rows, so there are no duplicate requests.
 *
 * There is no activity-event table yet. The feed is built from timestamps the platform genuinely records
 * (created/updated, member added). Actors are only known where a user id is stored, and other people's names
 * are not readable under profile RLS, so they are shown as "A team member".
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

  const events = buildActivity(meId, investigations, members)
  return {
    setupNeeded,
    failed,
    investigations,
    mine,
    memberCounts,
    activity: events.slice(0, 12),
    intensity: dayCounts(events),
    generatedAt: Date.now(),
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
    items.push({ key: `inv-c-${i.id}`, at: i.created_at, text: 'created the investigation', actor: actorName(meId, lead.get(i.id)), href, context: i.title, kind: 'investigation' })
    // updated_at is bumped on every edit; only report it when it is clearly later than creation.
    if (new Date(i.updated_at).getTime() - new Date(i.created_at).getTime() > MINUTE) {
      items.push({ key: `inv-u-${i.id}`, at: i.updated_at, text: 'Investigation updated', actor: null, href, context: i.title, kind: 'investigation' })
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
    })
  }
  return items.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
}

const dayKey = (d: Date | string | number) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(d)) // YYYY-MM-DD

export function dayCounts(events: ActivityItem[], days = 28, now = Date.now()): DayCount[] {
  const counts = new Map<string, number>()
  for (const e of events) counts.set(dayKey(e.at), (counts.get(dayKey(e.at)) ?? 0) + 1)
  return Array.from({ length: days }, (_, i) => {
    const day = dayKey(now - (days - 1 - i) * 86_400_000)
    return { day, count: counts.get(day) ?? 0 }
  })
}

/** Investigations the user belongs to that are still open but missing the basics. */
export function buildAttention(investigations: Investigation[], mine: Set<string>): AttentionItem[] {
  const out: AttentionItem[] = []
  for (const i of investigations.filter(i => mine.has(i.id) && (i.status === 'draft' || i.status === 'active'))) {
    const missing = [!i.summary && 'a summary', !i.objectives && 'objectives'].filter(Boolean)
    if (missing.length === 0) continue
    out.push({
      key: `inc-${i.id}`,
      title: i.title,
      reason: `${i.status === 'draft' ? 'Draft' : 'Active'} investigation without ${missing.join(' or ')}.`,
      href: `/team/investigations/${i.id}`,
      action: 'Open investigation',
    })
  }
  return out.slice(0, 6)
}

export function greeting(now = new Date()) {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: TZ }).format(now)) % 24
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export const longDate = (now = new Date()) =>
  new Intl.DateTimeFormat('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ }).format(now)

export function relativeTime(iso: string, now = Date.now()) {
  const diff = now - new Date(iso).getTime()
  if (diff < 0 || diff < MINUTE) return 'just now'
  const m = Math.floor(diff / MINUTE)
  if (m < 60) return `${m} min ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.floor(h / 24)
  if (d < 7) return `${d} day${d === 1 ? '' : 's'} ago`
  return new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ })
}
