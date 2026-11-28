import { createClient } from '@/lib/supabase/server'
import { needsSetup } from '@/lib/team/queries'
import { rowToShape, type AnnotationRow, type Shape } from './annotations'
import { CAPTURE_BUCKET, type CaptureRow, type EventRow, type NoteRow, type Person, type WorkSession } from './types'

const SESSION_COLS =
  'id, owner_id, investigation_id, title, description, status, max_participants, allow_partner_annotate, allow_partner_notes, created_at, started_at, ended_at, summary'

// "Function not found / table not found / schema not exposed" all mean the migration has not been run yet.
const missing = (e: { code?: string } | null) => needsSetup(e) || e?.code === 'PGRST202'

export type SessionListItem = WorkSession & { people: number }

/** Sessions the signed-in user takes part in. Row-level security means nobody else's appear. */
export async function listSessions(opts: { status?: 'open' | 'completed'; q?: string; from?: string; to?: string; limit?: number } = {}) {
  const supabase = await createClient()
  let q = supabase.from('work_sessions').select(SESSION_COLS).order('created_at', { ascending: false })
  if (opts.status === 'open') q = q.neq('status', 'completed')
  if (opts.status === 'completed') q = q.eq('status', 'completed')
  if (opts.q) {
    const term = opts.q.slice(0, 100).replace(/[\\%_]/g, m => `\\${m}`).replace(/[,()*]/g, ' ')
    q = q.ilike('title', `%${term}%`)
  }
  if (opts.from) q = q.gte('created_at', opts.from)
  if (opts.to) q = q.lte('created_at', `${opts.to}T23:59:59.999Z`)
  q = q.limit(opts.limit ?? 50)
  const { data, error } = await q
  const sessions = (data ?? []) as WorkSession[]

  const counts = new Map<string, number>()
  if (sessions.length) {
    const { data: parts } = await supabase
      .from('work_session_participants')
      .select('session_id')
      .in('session_id', sessions.map(s => s.id))
    for (const p of (parts ?? []) as { session_id: string }[]) counts.set(p.session_id, (counts.get(p.session_id) ?? 0) + 1)
  }

  return {
    rows: sessions.map(s => ({ ...s, people: counts.get(s.id) ?? 0 })) as SessionListItem[],
    setupNeeded: missing(error),
    failed: !!error && !missing(error)
  }
}

export type SessionBundle = {
  session: WorkSession
  people: Person[]
  notes: NoteRow[]
  shapes: Shape[]
  captures: (CaptureRow & { url: string | null; downloadUrl: string | null })[]
  events: EventRow[]
  invite: { code: string; expires_at: string } | null
}

export async function getSessionBundle(id: string): Promise<SessionBundle | null | 'setup'> {
  const supabase = await createClient()
  const { data: session, error } = await supabase.from('work_sessions').select(SESSION_COLS).eq('id', id).maybeSingle()
  if (missing(error)) return 'setup'
  if (!session) return null // not found, or not a participant: indistinguishable on purpose

  const [people, notes, ann, caps, events, invite] = await Promise.all([
    supabase.rpc('session_people', { p_session: id }),
    supabase.from('work_session_notes').select('*').eq('session_id', id).is('deleted_at', null).order('created_at'),
    supabase.from('work_session_annotations').select('*').eq('session_id', id).is('deleted_at', null).order('created_at'),
    supabase.from('work_session_captures').select('*').eq('session_id', id).order('created_at', { ascending: false }),
    supabase.from('work_session_events').select('*').eq('session_id', id).order('created_at', { ascending: false }).limit(200),
    (session as WorkSession).status !== 'completed'
      ? supabase.rpc('current_invite', { p_session: id })
      : Promise.resolve({ data: null })
  ])

  const captureRows = (caps.data ?? []) as CaptureRow[]
  const urls = new Map<string, string>()
  const downloads = new Map<string, string>()
  if (captureRows.length) {
    const paths = captureRows.map(c => c.storage_path)
    const bucket = supabase.storage.from(CAPTURE_BUCKET)
    const [view, dl] = await Promise.all([bucket.createSignedUrls(paths, 3600), bucket.createSignedUrls(paths, 3600, { download: true })])
    for (const s of view.data ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl)
    for (const s of dl.data ?? []) if (s.path && s.signedUrl) downloads.set(s.path, s.signedUrl)
  }

  return {
    session: session as WorkSession,
    people: (people.data ?? []) as Person[],
    notes: (notes.data ?? []) as NoteRow[],
    shapes: ((ann.data ?? []) as AnnotationRow[]).map(rowToShape),
    captures: captureRows.map(c => ({ ...c, url: urls.get(c.storage_path) ?? null, downloadUrl: downloads.get(c.storage_path) ?? null })),
    events: (events.data ?? []) as EventRow[],
    invite: (invite.data as { code: string; expires_at: string } | null) ?? null
  }
}

/** Sessions linked to one investigation (for its Collaborate tab). */
export async function listInvestigationSessions(investigationId: string) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('work_sessions')
    .select(SESSION_COLS)
    .eq('investigation_id', investigationId)
    .order('created_at', { ascending: false })
    .limit(50)
  return { rows: (data ?? []) as WorkSession[], setupNeeded: missing(error) }
}
