import { useEffect, useState } from 'react'

import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'

import { AuthShell } from '@/components/auth/auth-shell'
import { Field, FormMessage, PasswordInput, Spinner, fieldClass } from '@/components/auth/fields'
import { LoginForm } from '@/components/auth/login-form'
import { readerForgot, readerSignUp, setPassword, useAuth } from '@/lib/auth/auth'
import { readerConfig } from '@/lib/reader/api'
import { useTitle } from '@/lib/use-title'

const caps = 'text-xs font-semibold uppercase tracking-[0.22em]'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const submitCls = `bg-primary text-primary-foreground flex h-12 w-full cursor-pointer items-center justify-center gap-2.5 rounded-full transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-70 ${caps}`

export function ReaderLogin() {
  useTitle('Sign in — SAIRE')
  const { state } = useAuth()
  const from = (useLocation().state as { from?: string } | null)?.from
  if (state.status === 'reader') return <Navigate to={from && from.startsWith('/read') ? from : '/read'} replace />
  return (
    <AuthShell>
      <LoginForm type='reader' />
    </AuthShell>
  )
}

export function TeamLogin() {
  useTitle('Team login — SAIRE')
  const { state } = useAuth()
  const from = (useLocation().state as { from?: string } | null)?.from
  // A signed-in team member who opens the login page goes straight to the workspace.
  if (state.status === 'team') return <Navigate to={from && from.startsWith('/team') ? from : '/team'} replace />
  return (
    <AuthShell>
      <LoginForm type='team' />
    </AuthShell>
  )
}

function Heading({ title, body }: { title: string; body?: string }) {
  return (
    <div>
      <h1 className='text-4xl leading-[1.05] font-semibold tracking-[-0.03em] sm:text-5xl'>{title}</h1>
      {body && <p className='text-muted-foreground mt-4'>{body}</p>}
    </div>
  )
}

/**
 * Reader registration. It only works when an administrator has opened registration (the shared sign-in service
 * belongs to another application too, so it is off until that is safe). When closed, this page says so plainly.
 */
export function Register() {
  useTitle('Create a reader account — SAIRE')
  const navigate = useNavigate()
  const { state, refresh } = useAuth()
  const [open, setOpen] = useState<boolean | null>(null)
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => { void readerConfig().then(c => setOpen(c.accounts)) }, [])
  if (state.status === 'reader') return <Navigate to='/read' replace />

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const next: typeof errors = {}
    if (!EMAIL_RE.test(form.email.trim())) next.email = 'Enter a valid email address.'
    if (form.password.length < 8) next.password = 'Use at least 8 characters.'
    setErrors(next)
    if (next.email || next.password) return
    setBusy(true)
    const r = await readerSignUp(form.email, form.password, form.name)
    setBusy(false)
    if ('error' in r) return setErrors({ form: r.error })
    if (r.confirm) return setDone(true)
    await refresh()
    navigate('/read', { replace: true })
  }

  return (
    <AuthShell>
      <div className='auth-rise flex flex-col gap-6'>
        <Heading title='Create an account' body='Keep your saved reading, lists, followed subjects and settings on every device. You never need an account just to read.' />
        {open === null ? <p className='text-muted-foreground text-sm' role='status'>Checking…</p> : !open ? (
          <div className='flex flex-col gap-5'>
            <FormMessage tone='info'>Reader accounts are not open yet. SAIRE shares its sign-in service with another application, so registration stays closed until it can be opened safely. Everything on the reader site still works without an account: your saved reading and settings are kept on this device.</FormMessage>
            <Link to='/read' className={submitCls}>Go to the reader site</Link>
            <p className='text-muted-foreground text-center text-sm'>Already have an account? <Link to='/login' className='text-foreground font-semibold underline-offset-4 hover:underline'>Sign in</Link></p>
          </div>
        ) : done ? (
          <div className='flex flex-col gap-5'>
            <FormMessage tone='info'>We have sent a confirmation link to {form.email.trim()}. Open it, then sign in. If it does not arrive in a few minutes, check your spam folder.</FormMessage>
            <Link to='/login' className={submitCls}>Go to sign in</Link>
          </div>
        ) : (
          <form noValidate onSubmit={submit} aria-busy={busy} className='flex flex-col gap-5'>
            {errors.form && <FormMessage tone='error'>{errors.form}</FormMessage>}
            <Field id='rg-name' label='Your name (optional)'><input id='rg-name' className={fieldClass} autoComplete='name' maxLength={120} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field>
            <Field id='rg-email' label='Email address' error={errors.email}><input id='rg-email' type='email' inputMode='email' autoComplete='email' autoCapitalize='none' spellCheck={false} className={fieldClass} aria-invalid={!!errors.email} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></Field>
            <Field id='rg-pass' label='Password' error={errors.password}><PasswordInput id='rg-pass' autoComplete='new-password' placeholder='At least 8 characters' aria-invalid={!!errors.password} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></Field>
            <button type='submit' disabled={busy} className={submitCls}>{busy && <Spinner />}{busy ? 'Creating' : 'Create account'}</button>
            <p className='text-muted-foreground text-center text-sm'>Already have an account? <Link to='/login' className='text-foreground font-semibold underline-offset-4 hover:underline'>Sign in</Link></p>
          </form>
        )}
      </div>
    </AuthShell>
  )
}

export function ForgotPassword() {
  useTitle('Reset your password — SAIRE')
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(null)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!EMAIL_RE.test(email.trim())) return setError('Enter a valid email address.')
    setState('busy'); setError(null)
    const r = await readerForgot(email)
    if (r) { setState('idle'); setError(r.error) } else setState('sent')
  }
  return (
    <AuthShell>
      <div className='auth-rise flex flex-col gap-6'>
        <Heading title='Reset your password' body='Enter the email address of your reader account and we will send you a link to choose a new password.' />
        {state === 'sent' ? (
          <FormMessage tone='info'>If there is a reader account for {email.trim()}, a reset link is on its way. It can take a few minutes.</FormMessage>
        ) : (
          <form noValidate onSubmit={submit} className='flex flex-col gap-5'>
            {error && <FormMessage tone='error'>{error}</FormMessage>}
            <Field id='fp-email' label='Email address'><input id='fp-email' type='email' autoComplete='email' autoCapitalize='none' className={fieldClass} value={email} onChange={e => setEmail(e.target.value)} /></Field>
            <button type='submit' disabled={state === 'busy'} className={submitCls}>{state === 'busy' && <Spinner />}{state === 'busy' ? 'Sending' : 'Send the link'}</button>
          </form>
        )}
        <p className='text-muted-foreground text-center text-sm'><Link to='/login' className='text-foreground font-semibold underline-offset-4 hover:underline'>Back to sign in</Link></p>
      </div>
    </AuthShell>
  )
}

/** Where the emailed link lands: the link signs the person in for a moment so they can choose a new password. */
export function ResetPassword() {
  useTitle('Choose a new password — SAIRE')
  const navigate = useNavigate()
  const { state } = useAuth()
  const [pw, setPw] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (pw.length < 8) return setError('Use at least 8 characters.')
    setBusy(true); setError(null)
    const r = await setPassword(pw)
    setBusy(false)
    if (r) setError(r.error); else navigate('/read', { replace: true })
  }
  const signedIn = state.status === 'reader' || state.status === 'team'
  return (
    <AuthShell>
      <div className='auth-rise flex flex-col gap-6'>
        <Heading title='Choose a new password' />
        {state.status === 'loading' ? <p className='text-muted-foreground text-sm' role='status'>Checking your link…</p> : !signedIn ? (
          <div className='flex flex-col gap-5'>
            <FormMessage tone='error'>This link has expired or was already used. Ask for a new one.</FormMessage>
            <Link to='/forgot-password' className={submitCls}>Send a new link</Link>
          </div>
        ) : (
          <form noValidate onSubmit={submit} className='flex flex-col gap-5'>
            {error && <FormMessage tone='error'>{error}</FormMessage>}
            <Field id='rp-pass' label='New password'><PasswordInput id='rp-pass' autoComplete='new-password' placeholder='At least 8 characters' value={pw} onChange={e => setPw(e.target.value)} /></Field>
            <button type='submit' disabled={busy} className={submitCls}>{busy && <Spinner />}{busy ? 'Saving' : 'Save password'}</button>
          </form>
        )}
      </div>
    </AuthShell>
  )
}
