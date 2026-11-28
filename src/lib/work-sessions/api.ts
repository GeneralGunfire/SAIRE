import { supabase } from '@/lib/supabase'

/** Thin wrappers over the 003 functions and tables. Row Level Security is the real protection. */

export type SessionStatus = 'waiting' | 'live' | 'completed'

export type WorkSession = {
  id: string
  owner_id: string
  title: string
  description: string | null
  status: SessionStatus
  created_at: string
  started_at: string | null
  ended_at: string | null
}

export type Invite = { code: string; expires_at: string }
export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

const COLUMNS = 'id, owner_id, title, description, status, created_at, started_at, ended_at'
const SETUP_CODES = ['42P01', 'PGRST205', 'PGRST202', '3F000']

function fail(error: { code?: string } | null, generic: string): { ok: false; error: string } {
  if (error?.code && SETUP_CODES.includes(error.code)) {
    return { ok: false, error: 'The Work Sessions tables are not set up in the database yet.' }
  }
  return { ok: false, error: generic }
}

export async function listSessions(): Promise<Result<WorkSession[]>> {
  const { data, error } = await supabase.from('work_sessions').select(COLUMNS).order('created_at', { ascending: false }).limit(50)
  if (error) return fail(error, 'Could not load your sessions.')
  return { ok: true, value: (data ?? []) as WorkSession[] }
}

export async function getSession(id: string): Promise<Result<WorkSession | null>> {
  const { data, error } = await supabase.from('work_sessions').select(COLUMNS).eq('id', id).maybeSingle()
  if (error) return fail(error, 'Could not load this session.')
  return { ok: true, value: (data as WorkSession | null) ?? null }
}

export async function createSession(title: string): Promise<Result<{ id: string; code: string }>> {
  const clean = title.trim() || 'Work session'
  const { data, error } = await supabase.rpc('create_work_session', { p_title: clean })
  if (error || !data) return fail(error, 'Could not start the session. Please try again.')
  const row = data as { id: string; code: string }
  return { ok: true, value: { id: row.id, code: row.code } }
}

export async function joinSession(code: string): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('join_work_session', { p_code: code })
  if (error || !data) return fail(error, 'That code is not valid, or it has expired.')
  return { ok: true, value: data as string }
}

/** The owner's current invitation, or null if it has expired (make a new one). */
export async function currentInvite(sessionId: string): Promise<Result<Invite | null>> {
  const { data, error } = await supabase.rpc('current_invite', { p_session: sessionId })
  if (error) return fail(error, 'Could not load the invitation.')
  const row = data as Invite | null
  return { ok: true, value: row && row.code ? { code: row.code, expires_at: row.expires_at } : null }
}

export async function newInvite(sessionId: string): Promise<Result<string>> {
  const { data, error } = await supabase.rpc('regenerate_invite', { p_session: sessionId })
  if (error || !data) return fail(error, 'Could not make a new code.')
  return { ok: true, value: data as string }
}

export async function endSession(sessionId: string): Promise<Result<true>> {
  const { error } = await supabase.rpc('end_work_session', { p_session: sessionId })
  if (error) return fail(error, 'Could not end the session.')
  return { ok: true, value: true }
}
