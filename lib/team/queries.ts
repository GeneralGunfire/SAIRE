import { createClient } from '@/lib/supabase/server'

export type Investigation = {
  id: string
  title: string
  summary: string | null
  objectives: string | null
  status: string
  created_at: string
  updated_at: string
}

export type CollabSession = {
  id: string
  title: string
  status: string
  started_at: string | null
  created_at: string
}

// Postgres/PostgREST codes meaning "the table or schema does not exist / is not exposed yet".
const SETUP_CODES = new Set(['42P01', '3F000', 'PGRST106', 'PGRST205', '42501'])

export const needsSetup = (error: { code?: string } | null) => !!error?.code && SETUP_CODES.has(error.code)

const COLUMNS = 'id, title, summary, objectives, status, created_at, updated_at'

export const STATUSES = ['draft', 'active', 'paused', 'complete', 'archived'] as const

export async function listInvestigations(opts: { status?: string; q?: string; limit?: number } = {}) {
  const supabase = await createClient()
  let q = supabase.from('investigations').select(COLUMNS).order('updated_at', { ascending: false })
  if (opts.status) q = q.eq('status', opts.status)
  if (opts.q) {
    // escape LIKE wildcards and the characters that are special in a PostgREST filter value
    const term = opts.q
      .slice(0, 100)
      .replace(/[\\%_]/g, m => `\\${m}`)
      .replace(/[,()*]/g, ' ')
    q = q.ilike('title', `%${term}%`)
  }
  if (opts.limit) q = q.limit(opts.limit)
  const { data, error } = await q
  return { rows: (data ?? []) as Investigation[], setupNeeded: needsSetup(error), failed: !!error && !needsSetup(error) }
}

export async function getInvestigation(id: string) {
  const supabase = await createClient()
  const { data, error } = await supabase.from('investigations').select(COLUMNS).eq('id', id).maybeSingle()
  return { row: (data ?? null) as Investigation | null, setupNeeded: needsSetup(error) }
}

export async function countMembers(id: string) {
  const supabase = await createClient()
  const { count } = await supabase
    .from('investigation_members')
    .select('user_id', { count: 'exact', head: true })
    .eq('investigation_id', id)
  return count ?? 0
}

export async function listSessions(investigationId?: string) {
  const supabase = await createClient()
  let q = supabase
    .from('collab_sessions')
    .select('id, title, status, started_at, created_at')
    .order('created_at', { ascending: false })
    .limit(20)
  if (investigationId) q = q.eq('investigation_id', investigationId)
  const { data, error } = await q
  return { rows: (data ?? []) as CollabSession[], setupNeeded: needsSetup(error) }
}

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })
