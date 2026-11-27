'use server'

import { redirect } from 'next/navigation'

import { createClient } from '@/lib/supabase/server'
import { isValidUsername, normaliseUsername, usernameToEmail } from './team'

export type TeamSignInResult = { error: string } | undefined

const GENERIC_ERROR = 'Incorrect username or password.'

/** Team login: username + password. Verifies the account is a team account before letting anyone in. */
export async function teamSignIn(_prev: TeamSignInResult, formData: FormData): Promise<TeamSignInResult> {
  const username = normaliseUsername(String(formData.get('username') ?? ''))
  const password = String(formData.get('password') ?? '')

  if (!username || !password) return { error: 'Enter your username and password.' }
  if (!isValidUsername(username)) return { error: GENERIC_ERROR }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email: usernameToEmail(username), password })
  if (error || !data.user) return { error: GENERIC_ERROR }

  const { data: profile } = await supabase
    .from('profiles')
    .select('account_type')
    .eq('id', data.user.id)
    .maybeSingle()

  if (!profile || profile.account_type !== 'team') {
    // A valid sign-in that is not a team account (e.g. a Margin user): no access, and no session left behind.
    await supabase.auth.signOut()
    return { error: GENERIC_ERROR }
  }

  redirect('/team')
}

export async function teamSignOut() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/team/login')
}
