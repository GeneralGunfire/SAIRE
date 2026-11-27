import { redirect } from 'next/navigation'

import { createClient } from '@/lib/supabase/server'

/**
 * Team logs in with a username. Supabase Auth needs an email, so each username maps deterministically to an
 * internal, non-routable address. People never see or type it. The address is only an identity key.
 */
const USERNAME_RE = /^[a-z0-9][a-z0-9_.-]{2,31}$/

export function normaliseUsername(input: string) {
  return input.trim().toLowerCase()
}

export function isValidUsername(username: string) {
  return USERNAME_RE.test(username)
}

export function usernameToEmail(username: string) {
  return `${normaliseUsername(username)}@team.saire.invalid`
}

export type TeamProfile = { id: string; username: string | null; display_name: string | null }

/**
 * Server-side gate for the team workspace. Verifies the session with Supabase and confirms the account
 * really is a team account. Anything else is sent to the team login. Do not rely on hidden links.
 */
export async function requireTeam(): Promise<TeamProfile> {
  const supabase = await createClient()
  const { data: userData } = await supabase.auth.getUser()
  if (!userData.user) redirect('/team/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, account_type, username, display_name')
    .eq('id', userData.user.id)
    .maybeSingle()

  if (!profile || profile.account_type !== 'team') redirect('/team/login')
  return { id: profile.id, username: profile.username, display_name: profile.display_name }
}
