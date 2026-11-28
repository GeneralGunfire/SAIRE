import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'

import { setKeepSignedIn, supabase } from '@/lib/supabase'

import { isValidUsername, normaliseUsername, usernameToEmail } from './username'

export type TeamProfile = { id: string; username: string | null; display_name: string | null }

type AuthState = { status: 'loading' } | { status: 'out' } | { status: 'team'; me: TeamProfile }

const Ctx = createContext<{ state: AuthState; refresh: () => Promise<void> } | null>(null)

/** Reads the session, then confirms the account really is a TEAM account (a Margin or reader account is not). */
async function load(): Promise<AuthState> {
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user
  if (!user) return { status: 'out' }
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, account_type, username, display_name')
    .eq('id', user.id)
    .maybeSingle()
  if (!profile || profile.account_type !== 'team') return { status: 'out' }
  return { status: 'team', me: { id: profile.id, username: profile.username, display_name: profile.display_name } }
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

  const { data: profile } = await supabase.from('profiles').select('account_type').eq('id', data.user.id).maybeSingle()
  if (!profile || profile.account_type !== 'team') {
    await supabase.auth.signOut()
    return { error: GENERIC_ERROR, username }
  }
  return undefined
}

export async function teamSignOut() {
  await supabase.auth.signOut()
}
