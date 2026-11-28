import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'

import { setKeepSignedIn, supabase } from '@/lib/supabase'

import { isValidUsername, normaliseUsername, usernameToEmail } from './username'

export type TeamRoleName = 'admin' | 'editor' | 'researcher' | 'viewer'
export type TeamProfile = { id: string; username: string | null; display_name: string | null; role: TeamRoleName; must_change_password: boolean }

export type ReaderProfile = { id: string; display_name: string | null; email: string | null }

type AuthState = { status: 'loading' } | { status: 'out' } | { status: 'team'; me: TeamProfile } | { status: 'reader'; me: ReaderProfile }

const Ctx = createContext<{ state: AuthState; refresh: () => Promise<void> } | null>(null)

/** Reads the session and works out what kind of SAIRE account it is. An account with no SAIRE profile (such as a Margin one) is treated as signed out. */
async function load(): Promise<AuthState> {
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user
  if (!user) return { status: 'out' }
  // Roles, deactivation and the forced password change arrive with migration 008. Until it has been run, fall back to
  // the original columns so signing in keeps working (everyone is then a researcher).
  const full = await supabase.from('profiles').select('id, account_type, username, display_name, team_role, active, must_change_password').eq('id', user.id).maybeSingle()
  type Row = { id: string; account_type: string; username: string | null; display_name: string | null; team_role?: TeamRoleName; active?: boolean; must_change_password?: boolean }
  let profile = full.data as Row | null
  if (full.error) profile = (await supabase.from('profiles').select('id, account_type, username, display_name').eq('id', user.id).maybeSingle()).data as Row | null
  if (profile && profile.account_type === 'reader') return { status: 'reader', me: { id: profile.id, display_name: profile.display_name, email: user.email ?? null } }
  if (!profile || profile.account_type !== 'team' || profile.active === false) return { status: 'out' }
  return { status: 'team', me: { id: profile.id, username: profile.username, display_name: profile.display_name, role: profile.team_role ?? 'researcher', must_change_password: profile.must_change_password === true } }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' })
  const refresh = useCallback(async () => setState(await load()), [])

  useEffect(() => {
    let live = true
    void load().then(s => live && setState(s))
    const { data: sub } = supabase.auth.onAuthStateChange(event => {
      // Never await supabase calls inside this callback; defer them.
      if (event === 'SIGNED_OUT') setState({ status: 'out' })
      else if (event === 'SIGNED_IN' || event === 'USER_UPDATED') setTimeout(() => void load().then(s => live && setState(s)), 0)
    })
    return () => {
      live = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const value = useMemo(() => ({ state, refresh }), [state, refresh])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

/** The signed-in team member. Only call inside <RequireTeam>. */
export function useMe(): TeamProfile {
  const { state } = useAuth()
  if (state.status !== 'team') throw new Error('useMe called without a team session')
  return state.me
}

/**
 * Client-side gate for /team/*. It sends people to the login page; the real protection is Row Level Security
 * in the database, which denies anyone who is not a team account.
 */
export function RequireTeam({ children }: { children: React.ReactNode }) {
  const { state } = useAuth()
  const loc = useLocation()
  if (state.status === 'loading') return <div className='bg-background min-h-dvh' role='status' aria-label='Loading' />
  if (state.status === 'out' || state.status === 'reader') return <Navigate to='/team/login' replace state={{ from: loc.pathname + loc.search }} />
  return <>{children}</>
}

export type SignInResult = { error: string; username?: string } | undefined
const GENERIC_ERROR = 'Incorrect username or password.'

/** Team login: username + password. Signs out again if the account is not a team account. */
export async function teamSignIn(rawUsername: string, password: string, keep: boolean): Promise<SignInResult> {
  const username = normaliseUsername(rawUsername)
  if (!username || !password) return { error: 'Enter your username and password.', username }
  if (!isValidUsername(username)) return { error: GENERIC_ERROR, username }

  // Chosen BEFORE signing in, because the session is written to the matching storage as it is created.
  setKeepSignedIn(keep)
  const { data, error } = await supabase.auth.signInWithPassword({ email: usernameToEmail(username), password })
  if (error || !data.user) return { error: GENERIC_ERROR, username }

  let { data: profile } = (await supabase.from('profiles').select('account_type, active').eq('id', data.user.id).maybeSingle()) as { data: { account_type: string; active?: boolean } | null }
  if (!profile) profile = (await supabase.from('profiles').select('account_type').eq('id', data.user.id).maybeSingle()).data // before migration 008 there is no "active" column
  if (!profile || profile.account_type !== 'team' || profile.active === false) {
    await supabase.auth.signOut()
    return { error: GENERIC_ERROR, username }
  }
  return undefined
}

export async function teamSignOut() {
  sessionStorage.removeItem('saire-start-done') // so the chosen start page applies at the next sign-in
  await supabase.auth.signOut()
}

/* ---------------------------------- readers ---------------------------------- */

const READER_ERROR = 'Incorrect email or password.'

/** Reader sign-in with an email address. A team account is not a reader account, so it is turned away here. */
export async function readerSignIn(email: string, password: string, keep: boolean, accountsOpen: boolean): Promise<{ error: string } | undefined> {
  setKeepSignedIn(keep)
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
  if (error || !data.user) return { error: error?.message?.toLowerCase().includes('email not confirmed') ? 'Confirm your email address first: use the link we sent you.' : READER_ERROR }
  let { data: profile } = await supabase.from('profiles').select('account_type').eq('id', data.user.id).maybeSingle()
  if (!profile && accountsOpen) {
    // first sign-in after confirming the email address: make the reader profile now that there is a session
    let name: string | null = null
    try { name = localStorage.getItem('saire-pending-name') } catch { /* blocked */ }
    await supabase.rpc('register_reader', { p_display_name: name })
    try { localStorage.removeItem('saire-pending-name') } catch { /* blocked */ }
    profile = (await supabase.from('profiles').select('account_type').eq('id', data.user.id).maybeSingle()).data
  }
  if (!profile || profile.account_type !== 'reader') {
    await supabase.auth.signOut()
    return { error: profile ? 'That is a team account. Use the team login.' : 'There is no SAIRE reader account for that email address.' }
  }
  return undefined
}

/** Creates a reader account. Only called when an administrator has opened registration. */
export async function readerSignUp(email: string, password: string, displayName: string): Promise<{ error: string } | { confirm: boolean }> {
  try { localStorage.setItem('saire-pending-name', displayName.trim().slice(0, 120)) } catch { /* blocked */ }
  const { data, error } = await supabase.auth.signUp({ email: email.trim().toLowerCase(), password })
  if (error) {
    const m = error.message.toLowerCase()
    if (m.includes('already')) return { error: 'There is already an account with that email address. Try signing in, or reset your password.' }
    if (m.includes('password')) return { error: 'Choose a stronger password (at least 8 characters).' }
    if (m.includes('rate') || error.status === 429) return { error: 'Too many attempts. Please wait a few minutes and try again.' }
    return { error: 'The account could not be created. The shared sign-in service declined it, so sign-up is not available right now.' }
  }
  if (data.session) {
    await supabase.rpc('register_reader', { p_display_name: displayName.trim() || null })
    try { localStorage.removeItem('saire-pending-name') } catch { /* blocked */ }
    return { confirm: false }
  }
  return { confirm: true } // an email is on its way; the profile is made at the first sign-in
}

export async function readerSignOut(everywhere = false) {
  await supabase.auth.signOut({ scope: everywhere ? 'global' : 'local' })
}

/** Sends a password-reset email. It uses the project's own email service; if that is not set up the request fails honestly. */
export async function readerForgot(email: string): Promise<{ error: string } | undefined> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: `${window.location.origin}/reset-password` })
  if (error) return { error: error.status === 429 ? 'Too many requests. Please wait a few minutes.' : 'The reset email could not be sent. Email delivery may not be set up yet.' }
  return undefined
}

export async function setPassword(password: string): Promise<{ error: string } | undefined> {
  const { error } = await supabase.auth.updateUser({ password })
  return error ? { error: error.message.toLowerCase().includes('password') ? 'Choose a stronger password (at least 8 characters).' : 'The password could not be changed. Sign in again and retry.' } : undefined
}

/** The signed-in reader or team member, or null. For the reader pages, which work for everyone. */
export function useViewer(): { id: string; name: string | null; kind: 'reader' | 'team' } | null {
  const { state } = useAuth()
  if (state.status === 'reader') return { id: state.me.id, name: state.me.display_name, kind: 'reader' }
  if (state.status === 'team') return { id: state.me.id, name: state.me.display_name ?? state.me.username, kind: 'team' }
  return null
}
