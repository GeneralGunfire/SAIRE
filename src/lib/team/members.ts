import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'

import { must, supabase } from '../research/db'

import type { TeamRole } from './roles'

export type Member = { id: string; display_name: string | null; username: string | null; team_role: TeamRole; active: boolean; must_change_password: boolean | null; created_at: string | null }

/** Everyone on the team. Before migration 008 only the name directory exists, so everyone is shown as a researcher. */
export async function teamMembers(): Promise<Member[]> {
  const r = await supabase.rpc('team_members')
  if (!r.error) return (r.data ?? []) as Member[]
  const d = must(await supabase.rpc('team_directory'), 'load the team') as { id: string; display_name: string | null; username: string | null }[]
  return d.map(p => ({ ...p, team_role: 'researcher' as TeamRole, active: true, must_change_password: null, created_at: null }))
}

export async function setRole(userId: string, role: TeamRole) {
  must(await supabase.rpc('set_team_role', { p_user: userId, p_role: role }), 'change the role')
}

export class AdminError extends Error {}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('saire-admin', { body })
  if (!error) return data as T
  if (error instanceof FunctionsFetchError) throw new AdminError('The account service could not be reached. It may not be deployed yet.')
  if (error instanceof FunctionsHttpError) {
    let message = ''
    try { message = ((await error.context.json()) as { error?: string }).error ?? '' } catch { /* no body */ }
    if (error.context?.status === 404 && !message) throw new AdminError('The account service is not deployed yet (function saire-admin was not found).')
    throw new AdminError(message || 'That did not work. Please try again.')
  }
  throw new AdminError('That did not work. Please try again.')
}

/** Creates a team account. The temporary password is returned once and is not stored anywhere. */
export const createMember = (i: { username: string; display_name: string; role: TeamRole }) => call<{ id: string; username: string; temporaryPassword: string }>({ mode: 'create_member', ...i })
export const resetPassword = (userId: string) => call<{ temporaryPassword: string }>({ mode: 'reset_password', userId })
export const setActive = (userId: string, active: boolean) => call<{ ok: true }>({ mode: 'set_active', userId, active })

/** Is the account service deployed? An administrator's "ping" is answered with "Unknown mode" when it is. */
export async function adminServiceStatus(): Promise<'deployed' | 'missing' | 'error'> {
  const { error } = await supabase.functions.invoke('saire-admin', { body: { mode: 'ping' } })
  if (!error) return 'deployed'
  if (error instanceof FunctionsFetchError) return 'missing'
  if (error instanceof FunctionsHttpError) return error.context?.status === 404 ? 'missing' : 'deployed'
  return 'error'
}
