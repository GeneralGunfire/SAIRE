import { useState } from 'react'

import { btn, btnGhost, Field, input, Notice } from '@/components/research/ui'
import { teamSignOut, useAuth, useMe } from '@/lib/auth/auth'
import { usernameToEmail } from '@/lib/auth/username'
import { supabase } from '@/lib/supabase'
import { checkPassword } from '../../../supabase/functions/_shared/admin'

/**
 * Change your own password. The current one is checked first by signing in with it, so someone at an unlocked screen
 * cannot quietly take the account over.
 */
export function ChangePasswordForm({ onDone, currentLabel = 'Current password' }: { onDone?: () => void; currentLabel?: string }) {
  const me = useMe()
  const { refresh } = useAuth()
  const [cur, setCur] = useState('')
  const [pw, setPw] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const problem = checkPassword(pw, me.username)
    if (problem) return setError(problem)
    if (pw !== again) return setError('The two new passwords are not the same.')
    if (pw === cur) return setError('Choose a password you have not used before.')
    setBusy(true)
    try {
      if (!me.username) throw new Error('This account has no username, so its password cannot be changed here. Ask an administrator.')
      const check = await supabase.auth.signInWithPassword({ email: usernameToEmail(me.username), password: cur })
      if (check.error) throw new Error('The current password is not right.')
      const up = await supabase.auth.updateUser({ password: pw })
      if (up.error) throw new Error(/same|different/i.test(up.error.message) ? 'Choose a password you have not used before.' : 'The password could not be changed. Please try again.')
      await supabase.rpc('password_changed') // clears the "must change" flag; absent before migration 008
      setCur(''); setPw(''); setAgain('')
      setDone(true)
      await refresh()
      onDone?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The password could not be changed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className='max-w-md space-y-4' autoComplete='off'>
      <Field label={currentLabel} htmlFor='pw-cur'><input id='pw-cur' type='password' autoComplete='current-password' className={input} value={cur} onChange={e => setCur(e.target.value)} /></Field>
      <Field label='New password' hint='At least 12 characters, mixing lower-case letters with capitals or numbers, and not containing your username.' htmlFor='pw-new'><input id='pw-new' type='password' autoComplete='new-password' className={input} value={pw} onChange={e => setPw(e.target.value)} /></Field>
      <Field label='New password again' htmlFor='pw-again'><input id='pw-again' type='password' autoComplete='new-password' className={input} value={again} onChange={e => setAgain(e.target.value)} /></Field>
      {error && <Notice>{error}</Notice>}
      {done && <Notice tone='ok'>Your password has been changed.</Notice>}
      <button type='submit' className={btn} disabled={busy || !cur || !pw || !again}>{busy ? 'Changing…' : 'Change password'}</button>
    </form>
  )
}

/** Shown instead of the workspace until an account with a temporary password has chosen its own. */
export function ChangePasswordGate() {
  return (
    <div className='bg-background text-foreground grid min-h-dvh place-items-center px-5 py-12'>
      <div className='w-full max-w-md'>
        <h1 className='text-3xl font-bold tracking-[-0.025em]'>Choose your own password</h1>
        <p className='text-muted-foreground mt-2 mb-6 text-sm leading-relaxed'>You signed in with a temporary password that an administrator gave you. Before you continue, choose a password only you know.</p>
        <ChangePasswordForm currentLabel='Temporary password' />
        <button type='button' className={`${btnGhost} mt-6`} onClick={() => void teamSignOut().then(() => { window.location.assign('/team/login') })}>Sign out instead</button>
      </div>
    </div>
  )
}
