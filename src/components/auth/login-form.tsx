import { forwardRef, useEffect, useId, useRef, useState } from 'react'

import { Link, useLocation, useNavigate } from 'react-router-dom'

import { Checkbox } from '@/components/ui/checkbox'
import { readerSignIn, teamSignIn, useAuth } from '@/lib/auth/auth'
import { readerConfig } from '@/lib/reader/api'
import { accounts, type AccountType } from '@/lib/auth-config'

import { Field, FormMessage, PasswordInput, Spinner, fieldClass } from './fields'

const caps = 'text-xs font-semibold uppercase tracking-[0.22em]'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Errors = { email?: string; password?: string; form?: string }

const Input = forwardRef<HTMLInputElement, React.ComponentProps<'input'>>((props, ref) => (
  <input ref={ref} {...props} className={fieldClass} />
))
Input.displayName = 'Input'

/**
 * One login screen for both account types. Team signs in with a username (kept on a wrong password, and
 * "Keep me signed in" decides whether the login survives closing the browser). Reader has no sign-in yet:
 * accounts launch later, so it validates the form and says so instead of pretending to sign anyone in.
 */
export function LoginForm({ type }: { type: AccountType }) {
  const account = accounts[type]
  const isTeam = type === 'team'
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from
  const { refresh } = useAuth()
  const id = useId()
  const userRef = useRef<HTMLInputElement>(null)
  const passRef = useRef<HTMLInputElement>(null)
  const [resetNote, setResetNote] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [username, setUsername] = useState('')
  const [busy, setBusy] = useState(false)
  const [accountsOpen, setAccountsOpen] = useState(false)

  useEffect(() => {
    userRef.current?.focus()
  }, [])
  useEffect(() => {
    if (!isTeam) void readerConfig().then(c => setAccountsOpen(c.accounts))
  }, [isTeam])

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const password = String(data.get('password') ?? '')

    if (isTeam) {
      setBusy(true)
      setErrors({})
      const result = await teamSignIn(username, password, data.get('keep') === 'on')
      if (result) {
        setBusy(false)
        setErrors({ form: result.error })
        if (passRef.current) passRef.current.value = ''
        passRef.current?.focus()
        return
      }
      await refresh()
      navigate(from && from.startsWith('/team') ? from : account.destination, { replace: true })
      return
    }

    const email = String(data.get('email') ?? '').trim()
    const next: Errors = {}
    if (!email) next.email = 'Enter your email address.'
    else if (!EMAIL_RE.test(email)) next.email = 'Enter a valid email address.'
    if (!password) next.password = 'Enter your password.'
    else if (password.length < 8) next.password = 'Your password must be at least 8 characters.'
    if (!next.email && !next.password) {
      setErrors({})
      setBusy(true)
      const open = (await readerConfig()).accounts
      const result = await readerSignIn(email, password, data.get('keep') === 'on', open)
      if (result) {
        setBusy(false)
        setErrors({ form: result.error })
        if (passRef.current) passRef.current.value = ''
        passRef.current?.focus()
        return
      }
      await refresh()
      navigate(from && from.startsWith('/read') ? from : account.destination, { replace: true })
      return
    }
    setErrors(next)
    if (next.email) userRef.current?.focus()
    else if (next.password) passRef.current?.focus()
  }

  const userId = `${id}-user`
  const passId = `${id}-password`

  return (
    <div className='auth-rise flex flex-col gap-6'>
      <div>
        <h1 className='text-4xl leading-[1.05] font-semibold tracking-[-0.03em] sm:text-5xl'>{account.title}</h1>
        <p className='text-muted-foreground mt-4'>{account.description}</p>
      </div>

      <nav aria-label='Account type' className='grid grid-cols-2 gap-1 rounded-full border bg-white p-1'>
        {(
          [
            ['reader', 'Reader', '/login'],
            ['team', 'Team', '/team/login'],
          ] as const
        ).map(([key, label, href]) => (
          <Link
            key={key}
            to={href}
            aria-current={key === type ? 'page' : undefined}
            className={`inline-flex h-9 items-center justify-center rounded-full transition-colors ${caps} ${key === type ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            {label}
          </Link>
        ))}
      </nav>

      <form noValidate onSubmit={onSubmit} aria-busy={busy} aria-label={`${account.label} login`} className='flex flex-col gap-5'>
        {errors.form && <FormMessage tone='error'>{errors.form}</FormMessage>}

        {isTeam ? (
          <Field id={userId} label='Username'>
            <Input
              ref={userRef}
              id={userId}
              name='username'
              type='text'
              autoComplete='username'
              autoCapitalize='none'
              spellCheck={false}
              required
              disabled={busy}
              value={username}
              onChange={e => setUsername(e.target.value)}
              placeholder='Your username'
            />
          </Field>
        ) : (
          <Field id={userId} label='Email address' error={errors.email}>
            <Input
              ref={userRef}
              id={userId}
              name='email'
              type='email'
              inputMode='email'
              autoComplete='email'
              autoCapitalize='none'
              spellCheck={false}
              disabled={busy}
              placeholder='you@example.com'
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? `${userId}-error` : undefined}
            />
          </Field>
        )}

        <Field id={passId} label='Password' error={isTeam ? null : errors.password}>
          <PasswordInput
            ref={passRef}
            id={passId}
            name='password'
            autoComplete='current-password'
            placeholder='Enter your password'
            disabled={busy}
            aria-invalid={!isTeam && !!errors.password}
            aria-describedby={!isTeam && errors.password ? `${passId}-error` : undefined}
          />
        </Field>

        <div className='flex items-center justify-between text-sm'>
          <Checkbox name='keep' defaultChecked>
            Keep me signed in
          </Checkbox>
          {isTeam ? (
            <button
              type='button'
              onClick={() => setResetNote(true)}
              className='text-muted-foreground hover:text-foreground underline-offset-4 transition-colors hover:underline'
            >
              Reset password
            </button>
          ) : (
            <Link to='/forgot-password' className='text-muted-foreground hover:text-foreground underline-offset-4 transition-colors hover:underline'>
              Reset password
            </Link>
          )}
        </div>
        {resetNote && (
          <FormMessage tone='info'>
            Ask an administrator to reset your password.
          </FormMessage>
        )}

        <button
          type='submit'
          disabled={busy}
          className={`bg-primary text-primary-foreground flex h-12 w-full cursor-pointer items-center justify-center gap-2.5 rounded-full transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-70 ${caps} ${busy ? 'btn-sweep' : ''}`}
        >
          {busy && <Spinner />}
          {busy ? 'Signing in' : 'Sign in'}
        </button>
      </form>

      <p className='text-muted-foreground text-center text-sm'>
        {account.createAccountHref && !accountsOpen ? (
          <>
            You do not need an account to read.{' '}
            <Link to='/read' className='text-foreground font-semibold underline-offset-4 hover:underline'>
              Go to the reader site
            </Link>
          </>
        ) : account.createAccountHref ? (
          <>
            New to SAIRE?{' '}
            <Link to={account.createAccountHref} className='text-foreground font-semibold underline-offset-4 hover:underline'>
              Create account
            </Link>
          </>
        ) : (
          <>
            Team accounts are created by an administrator.{' '}
            <Link to={account.switchTo.href} className='text-foreground font-semibold underline-offset-4 hover:underline'>
              {account.switchTo.label}
            </Link>
          </>
        )}
      </p>
    </div>
  )
}
