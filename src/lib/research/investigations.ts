import { cleanTags, likeTerm, type Investigation, type Member, type Person } from './types'
import { notify } from '../team/notifications'

import { logActivity, must, supabase, uuid } from './db'

export type InvSort = 'updated' | 'created' | 'title' | 'target'
export type InvFilters = {
  q?: string
  status?: string
  category?: string
  member?: string
  tag?: string
  sort?: InvSort
  /** true: only archived. false/undefined: everything except archived. */
  archived?: boolean
}

export type InvInput = {
  title: string
  summary?: string
  research_question?: string
  background?: string
  objectives?: string
  scope?: string
  location?: string
  category?: string | null
  status?: string
  priority?: string
  tags?: string[]
  target_date?: string | null
}

const COLS =
  'id, title, summary, objectives, research_question, background, scope, location, category, priority, tags, target_date, status, created_by, created_at, updated_at'

const SORTS: Record<InvSort, { col: string; asc: boolean }> = {
  updated: { col: 'updated_at', asc: false },
  created: { col: 'created_at', asc: false },
  title: { col: 'title', asc: true },
  target: { col: 'target_date', asc: true },
}

export async function listInvestigations(f: InvFilters = {}): Promise<Investigation[]> {
  let q = supabase.from('investigations').select(COLS)
  if (f.archived) q = q.eq('status', 'archived')
  else q = q.neq('status', 'archived')
  if (f.status) q = q.eq('status', f.status)
  if (f.category) q = q.eq('category', f.category)
  if (f.tag) q = q.contains('tags', [f.tag])
  if (f.member) {
    const ids = must(await supabase.from('investigation_members').select('investigation_id').eq('user_id', f.member), 'load members') ?? []
    q = q.in('id', ids.length ? ids.map(r => r.investigation_id) : ['00000000-0000-0000-0000-000000000000'])
  }
  const term = f.q ? likeTerm(f.q) : ''
  if (term) {
    const t = `%${term}%`
    q = q.or(['title', 'summary', 'research_question', 'background', 'scope', 'objectives'].map(c => `${c}.ilike.${t}`).join(','))
  }
  const s = SORTS[f.sort ?? 'updated']
  q = q.order(s.col, { ascending: s.asc, nullsFirst: false }).limit(500)
  return must(await q, 'load investigations') as Investigation[]
}

export async function getInvestigation(id: string): Promise<Investigation | null> {
  return must(await supabase.from('investigations').select(COLS).eq('id', id).maybeSingle(), 'load the investigation') as Investigation | null
}

export type InvStats = { sources: number; questions: number; unanswered: number; findings: number; notes: number }
export type ListExtras = { stats: Map<string, InvStats>; members: Member[] }

/** Counts for the list view, from a handful of lightweight selects (no per-row requests). */
export async function listExtras(): Promise<ListExtras> {
  const [src, qs, fs, ns, ms] = await Promise.all([
    supabase.from('investigation_sources').select('investigation_id').limit(20000),
    supabase.from('research_questions').select('investigation_id, status').limit(20000),
    supabase.from('findings').select('investigation_id').limit(20000),
    supabase.from('investigation_notes').select('investigation_id').limit(20000),
    supabase.from('investigation_members').select('investigation_id, user_id, role, added_at').limit(20000),
  ])
  const stats = new Map<string, InvStats>()
  const get = (id: string) => stats.get(id) ?? (stats.set(id, { sources: 0, questions: 0, unanswered: 0, findings: 0, notes: 0 }), stats.get(id)!)
  for (const r of must(src, 'load counts') ?? []) get(r.investigation_id).sources++
  for (const r of must(qs, 'load counts') ?? []) {
    const s = get(r.investigation_id)
    s.questions++
    if (r.status === 'unanswered' || r.status === 'unresolved') s.unanswered++
  }
  for (const r of must(fs, 'load counts') ?? []) get(r.investigation_id).findings++
  for (const r of must(ns, 'load counts') ?? []) get(r.investigation_id).notes++
  return { stats, members: (must(ms, 'load members') ?? []) as Member[] }
}

export async function listTags(): Promise<[string, number][]> {
  const rows = must(await supabase.from('investigations').select('tags').limit(2000), 'load tags') ?? []
  const n = new Map<string, number>()
  for (const r of rows) for (const t of r.tags ?? []) n.set(t, (n.get(t) ?? 0) + 1)
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

function validate(i: InvInput) {
  const title = i.title.trim()
  if (!title) throw new Error('Give the investigation a title.')
  if (title.length > 200) throw new Error('The title is too long (200 characters at most).')
  if ((i.research_question ?? '').length > 2000) throw new Error('The research question is too long.')
  if ((i.summary ?? '').length > 4000) throw new Error('The description is too long.')
  if ((i.background ?? '').length > 10000 || (i.scope ?? '').length > 8000 || (i.objectives ?? '').length > 8000) throw new Error('One of the text fields is too long.')
  return title
}
const nul = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null)

export async function createInvestigation(userId: string, i: InvInput, memberIds: string[] = []): Promise<string> {
  const title = validate(i)
  const id = uuid()
  must(
    await supabase.from('investigations').insert({
      id, title, created_by: userId, status: i.status || 'proposed', priority: i.priority || 'normal',
      summary: nul(i.summary), research_question: nul(i.research_question), background: nul(i.background), objectives: nul(i.objectives),
      scope: nul(i.scope), location: nul(i.location), category: i.category || null, tags: cleanTags(i.tags ?? []), target_date: i.target_date || null,
    }),
    'create the investigation',
  )
  // The creator becomes the lead through a database trigger. Others are added as members.
  const others = memberIds.filter(m => m !== userId)
  if (others.length) await supabase.from('investigation_members').insert(others.map(user_id => ({ investigation_id: id, user_id, role: 'member' })))
  await logActivity({ investigation_id: id, type: 'investigation_created', summary: `Created the investigation “${title}”` })
  return id
}

export async function updateInvestigation(id: string, patch: Partial<InvInput>, note?: string) {
  const row: Record<string, unknown> = {}
  if (patch.title !== undefined) row.title = validate({ ...patch, title: patch.title })
  for (const k of ['summary', 'research_question', 'background', 'objectives', 'scope', 'location'] as const) if (patch[k] !== undefined) row[k] = nul(patch[k])
  if (patch.category !== undefined) row.category = patch.category || null
  if (patch.status !== undefined) row.status = patch.status
  if (patch.priority !== undefined) row.priority = patch.priority
  if (patch.tags !== undefined) row.tags = cleanTags(patch.tags)
  if (patch.target_date !== undefined) row.target_date = patch.target_date || null
  must(await supabase.from('investigations').update(row).eq('id', id), 'save the changes')
  await logActivity({ investigation_id: id, type: patch.status ? 'status_changed' : 'investigation_updated', summary: note ?? 'Updated the investigation details' })
}

export async function deleteInvestigation(id: string) {
  must(await supabase.from('investigations').delete().eq('id', id), 'delete the investigation')
}

/* ---------- people ---------- */

export async function teamDirectory(): Promise<Person[]> {
  return (must(await supabase.rpc('team_directory'), 'load the team') ?? []) as Person[]
}

export async function listMembers(investigationId: string): Promise<Member[]> {
  return (must(await supabase.from('investigation_members').select('investigation_id, user_id, role, added_at').eq('investigation_id', investigationId).order('added_at'), 'load members') ?? []) as Member[]
}

export async function addMember(investigationId: string, userId: string) {
  must(await supabase.from('investigation_members').insert({ investigation_id: investigationId, user_id: userId, role: 'member' }), 'add that person')
  await logActivity({ investigation_id: investigationId, type: 'member_added', summary: 'Added a team member' })
  await notify([userId], { kind: 'added_to_investigation', title: 'You were added to an investigation', link: `/team/investigations/${investigationId}`, entity_kind: 'investigation', entity_id: investigationId })
}

export async function removeMember(investigationId: string, userId: string) {
  must(await supabase.from('investigation_members').delete().eq('investigation_id', investigationId).eq('user_id', userId), 'remove that person')
  await logActivity({ investigation_id: investigationId, type: 'member_removed', summary: 'Removed a team member' })
}

export const personName = (people: Person[], id: string, meId?: string) => {
  if (meId && id === meId) return 'You'
  const p = people.find(x => x.id === id)
  return p?.display_name || p?.username || 'A team member'
}

export type InvCounts = { questions: number; unanswered: number; sources: number; findings: number; notes: number; drafts: number }

/** Counts for one investigation's tabs and overview. */
export async function countsFor(id: string): Promise<InvCounts> {
  const head = (table: string) => supabase.from(table).select('id', { count: 'exact', head: true }).eq('investigation_id', id)
  const [qs, un, ss, fs, ns, ds] = await Promise.all([
    head('research_questions'),
    head('research_questions').in('status', ['unanswered', 'unresolved']),
    supabase.from('investigation_sources').select('source_id', { count: 'exact', head: true }).eq('investigation_id', id),
    head('findings'),
    head('investigation_notes'),
    head('investigation_documents'),
  ])
  return { questions: qs.count ?? 0, unanswered: un.count ?? 0, sources: ss.count ?? 0, findings: fs.count ?? 0, notes: ns.count ?? 0, drafts: ds.count ?? 0 }
}
