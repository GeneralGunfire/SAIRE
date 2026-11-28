import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'

import { setKeepSignedIn, supabase } from '@/lib/supabase'

import { isValidUsername, normaliseUsername, usernameToEmail } from './username'

export type TeamRoleName = 'admin' | 'editor' | 'researcher' | 'viewer'
export type TeamProfile = { id: string; username: string | null; display_name: string | null; role: TeamRoleName; must_change_password: boolean }

type AuthState = { status: 'loading' } | { status: 'out' } | { status: 'team'; me: TeamProfile }

const Ctx = createContext<{ state: AuthState; refresh: () => Promise<void> } | null>(null)

/** Reads the session, then confirms the account really is a TEAM account (a Margin or reader account is not). */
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
  if (state.status === 'out') return <Navigate to='/team/login' replace state={{ from: loc.pathname + loc.search }} />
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
