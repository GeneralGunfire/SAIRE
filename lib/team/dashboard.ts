import { createClient } from '@/lib/supabase/server'
import { needsSetup, type Investigation } from '@/lib/team/queries'

export type SessionRow = {
  id: string
  investigation_id: string | null
  title: string
  status: string
  started_by: string | null
  started_at: string | null
  ended_at: string | null
  created_at: string
}

export type MemberRow = { investigation_id: string; user_id: string; role: string; added_at: string }

export type ActivityItem = {
  key: string
  at: string
  text: string
  actor: string | null
  href: string
  context: string
  kind: 'investigation' | 'session' | 'member'
}

export type DayCount = { day: string; count: number }

export type AttentionItem = { key: string; title: string; reason: string; href: string; action: string }

export type DashboardData = {
  setupNeeded: boolean
  failed: boolean
  investigations: Investigation[]
  mine: Set<string>
  memberCounts: Record<string, number>
  sessions: (SessionRow & { investigationTitle: string })[]
  activity: ActivityItem[]
  /** Recorded events per day for the last 28 days, oldest first. Derived from the same real timestamps as the feed. */
  intensity: DayCount[]
  /** Server time (ms) the data was read, so relative groupings are stable within a render. */
  generatedAt: number
  attention: AttentionItem[]
}

const INV_COLUMNS = 'id, title, summary, objectives, status, created_at, updated_at'
const SESSION_COLUMNS = 'id, investigation_id, title, status, owner_id, started_at, ended_at, created_at'

// Work Sessions use waiting/live/completed; the dashboard labels them scheduled/live/ended.
const STATUS_LABEL: Record<string, string> = { waiting: 'scheduled', live: 'live', completed: 'ended' }

const MINUTE = 60_000

/**
 * One round of three parallel reads (investigations, memberships, sessions) under the signed-in user's RLS.
 * Everything else on the dashboard is derived from those rows, so there are no duplicate requests.
 *
 * There is no activity-event table yet. The feed is built from timestamps the platform genuinely records
 * (created/updated, session start/end, member added). Actors are only known where a user id is stored,
 * and other people's names are not readable under profile RLS, so they are shown as "A team member".
 */
export async function getDashboardData(meId: string): Promise<DashboardData> {
  const supabase = await createClient()
  const [inv, mem, ses] = await Promise.all([
    supabase.from('investigations').select(INV_COLUMNS).order('updated_at', { ascending: false }).limit(100),
    supabase.from('investigation_members').select('investigation_id, user_id, role, added_at').limit(1000),
    supabase.from('work_sessions').select(SESSION_COLUMNS).order('created_at', { ascending: false }).limit(50)
  ])

  const errors = [inv.error, mem.error, ses.error]
  const setupNeeded = errors.some(needsSetup)
  const failed = !setupNeeded && errors.some(Boolean)

  const investigations = (inv.data ?? []) as Investigation[]
  const members = (mem.data ?? []) as MemberRow[]
  const byId = new Map(investigations.map(i => [i.id, i]))

  const mine = new Set(members.filter(m => m.user_id === meId).map(m => m.investigation_id))
  const memberCounts: Record<string, number> = {}
  for (const m of members) memberCounts[m.investigation_id] = (memberCounts[m.investigation_id] ?? 0) + 1

  type RawSession = { id: string; investigation_id: string | null; title: string; status: string; owner_id: string; started_at: string | null; ended_at: string | null; created_at: string }
  const sessions = ((ses.data ?? []) as RawSession[]).map(s => ({
    id: s.id,
    investigation_id: s.investigation_id,
    title: s.title,
    status: STATUS_LABEL[s.status] ?? s.status,
    started_by: s.owner_id,
    started_at: s.started_at,
    ended_at: s.ended_at,
    created_at: s.created_at,
    investigationTitle: (s.investigation_id ? byId.get(s.investigation_id)?.title : null) ?? 'No investigation'
  }))

  const events = buildActivity(meId, investigations, members, sessions)

  return {
    setupNeeded,
    failed,
    investigations,
    mine,
    memberCounts,
    sessions,
    activity: events.slice(0, 12),
    intensity: dayCounts(events),
    generatedAt: Date.now(),
    attention: buildAttention(investigations, mine, sessions)
  }
}

const actorName = (meId: string, id: string | null | undefined) => (id ? (id === meId ? 'You' : 'A team member') : null)

function buildActivity(
  meId: string,
  investigations: Investigation[],
  members: MemberRow[],
  sessions: (SessionRow & { investigationTitle?: string })[]
): ActivityItem[] {
  const byId = new Map(investigations.map(i => [i.id, i]))
  const items: ActivityItem[] = []
  const creatorByInv = new Map<string, string>()

  for (const i of investigations) {
    const href = `/team/investigations/${i.id}`
    items.push({ key: `inv-c-${i.id}`, at: i.created_at, text: 'created the investigation', actor: null, href, context: i.title, kind: 'investigation' })
    // updated_at is bumped on every edit; only report it when it is clearly later than creation.
    if (new Date(i.updated_at).getTime() - new Date(i.created_at).getTime() > MINUTE) {
      items.push({ key: `inv-u-${i.id}`, at: i.updated_at, text: 'Investigation updated', actor: null, href, context: i.title, kind: 'investigation' })
    }
  }
  for (const m of members) if (m.role === 'lead') creatorByInv.set(m.investigation_id, m.user_id)
  for (const it of items) {
    if (it.key.startsWith('inv-c-')) it.actor = actorName(meId, creatorByInv.get(it.key.slice(6)))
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
      kind: 'member'
    })
  }

  for (const s of sessions) {
    const inv = s.investigation_id ? byId.get(s.investigation_id) : undefined
    const href = `/team/work-sessions/${s.id}`
    const context = inv ? `${s.title} · ${inv.title}` : s.title
    if (s.started_at) {
      items.push({ key: `ses-s-${s.id}`, at: s.started_at, text: 'started a work session', actor: actorName(meId, s.started_by), href, context, kind: 'session' })
    } else {
      items.push({ key: `ses-c-${s.id}`, at: s.created_at, text: 'scheduled a work session', actor: actorName(meId, s.started_by), href, context, kind: 'session' })
    }
    if (s.ended_at) {
      items.push({ key: `ses-e-${s.id}`, at: s.ended_at, text: 'Work session ended', actor: null, href, context, kind: 'session' })
    }
  }

  return items.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
}

const dayKey = (d: Date | string | number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg' }).format(new Date(d)) // YYYY-MM-DD

function dayCounts(events: ActivityItem[], days = 28, now = Date.now()): DayCount[] {
  const counts = new Map<string, number>()
  for (const e of events) counts.set(dayKey(e.at), (counts.get(dayKey(e.at)) ?? 0) + 1)
  return Array.from({ length: days }, (_, i) => {
    const day = dayKey(now - (days - 1 - i) * 86_400_000)
    return { day, count: counts.get(day) ?? 0 }
  })
}

function buildAttention(investigations: Investigation[], mine: Set<string>, sessions: SessionRow[]): AttentionItem[] {
  const byId = new Map(investigations.map(i => [i.id, i]))
  const out: AttentionItem[] = []

  for (const s of sessions.filter(s => s.status === 'live')) {
    out.push({
      key: `live-${s.id}`,
      title: s.title,
      reason: `Work session is live${s.investigation_id && byId.get(s.investigation_id) ? ` in ${byId.get(s.investigation_id)!.title}` : ''}.`,
      href: `/team/work-sessions/${s.id}`,
      action: 'Return to session'
    })
  }

  for (const i of investigations.filter(i => mine.has(i.id) && (i.status === 'draft' || i.status === 'active'))) {
    const missing = [!i.summary && 'a summary', !i.objectives && 'objectives'].filter(Boolean)
    if (missing.length === 0) continue
    out.push({
      key: `inc-${i.id}`,
      title: i.title,
      reason: `${i.status === 'draft' ? 'Draft' : 'Active'} investigation without ${missing.join(' or ')}.`,
      href: `/team/investigations/${i.id}`,
      action: 'Open investigation'
    })
  }

  for (const s of sessions.filter(s => s.status === 'scheduled')) {
    out.push({
      key: `sch-${s.id}`,
      title: s.title,
      reason: `Work session waiting for someone to join.`,
      href: `/team/work-sessions/${s.id}`,
      action: 'Open session'
    })
  }
  return out.slice(0, 6)
}

const TZ = 'Africa/Johannesburg'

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
