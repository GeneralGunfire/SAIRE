'use client'

import { useActionState, useId, useState } from 'react'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BookOpen, Eye, EyeOff, Users } from 'lucide-react'

import { accounts, type AccountType } from '@/lib/auth-config'
import { signIn } from '@/lib/auth-client'
import { teamSignIn } from '@/lib/auth/actions'

const inputClass =
  'border-input bg-white h-12 w-full rounded-lg border px-4 text-sm outline-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-foreground aria-[invalid=true]:border-destructive'

const delay = (ms: number) => ({ ['--delay' as string]: `${ms}ms` })

type Errors = { email?: string; password?: string; form?: string }

/** One login form for both account types. Only the config (copy, destination, links) differs. */
export function LoginForm({ type }: { type: AccountType }) {
  const account = accounts[type]
  const router = useRouter()
  const id = useId()
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [submitting, setSubmitting] = useState(false)
  const [resetNote, setResetNote] = useState(false)
  const isTeam = type === 'team'
  // Team signs in with a username through a server action; Reader keeps the email flow.
  const [teamState, teamAction, teamPending] = useActionState(teamSignIn, undefined)

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const email = String(data.get('email') ?? '').trim()
    const password = String(data.get('password') ?? '')

    const next: Errors = {}
    if (!email) next.email = 'Enter your email address.'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = 'Enter a valid email address.'
    if (!password) next.password = 'Enter your password.'
    else if (password.length < 8) next.password = 'Your password must be at least 8 characters.'
    setErrors(next)
    if (Object.keys(next).length) return

    setSubmitting(true)
    try {
      await signIn(type, { email, password })
      router.push(account.destination)
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Something went wrong. Please try again.' })
      setSubmitting(false)
    }
  }

  const emailId = `${id}-email`
  const passwordId = `${id}-password`

  return (
    <div className='flex flex-col gap-6'>
      <h1 className='animate-element text-3xl font-bold tracking-[-0.025em] sm:text-4xl' style={delay(0)}>
        {account.title}
      </h1>
      <p className='animate-element text-muted-foreground -mt-3' style={delay(80)}>
        {account.description}
      </p>

      <nav aria-label='Account type' className='animate-element grid grid-cols-2 gap-3' style={delay(160)}>
        {([
          ['reader', 'Reader', '/login', BookOpen],
          ['team', 'Team', '/team/login', Users]
        ] as const).map(([key, label, href, Icon]) => (
          <Link
            key={key}
            href={href}
            aria-current={key === type ? 'page' : undefined}
            className={`inline-flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors ${key === type ? 'bg-primary text-primary-foreground border-primary' : 'bg-white hover:bg-muted'}`}
          >
            <Icon className='size-4' aria-hidden='true' />
            {label}
          </Link>
        ))}
      </nav>

      <div className='animate-element text-muted-foreground flex items-center gap-4 text-xs tracking-[0.14em] uppercase' style={delay(200)}>
        <span className='bg-border h-px flex-1' />
        {isTeam ? 'Log in with username' : 'Log in with email'}
        <span className='bg-border h-px flex-1' />
      </div>

      <form noValidate action={isTeam ? teamAction : undefined} onSubmit={isTeam ? undefined : onSubmit} className='flex flex-col gap-5' aria-label={`${account.label} login`}>
        {isTeam ? (
          <div className='animate-element' style={delay(240)}>
            <label htmlFor={emailId} className='text-sm font-medium'>
              Username
            </label>
            <input
              id={emailId}
              name='username'
              type='text'
              autoComplete='username'
              autoCapitalize='none'
              spellCheck={false}
              required
              placeholder='Your username'
              className={`${inputClass} mt-2`}
            />
          </div>
        ) : (
          <div className='animate-element' style={delay(240)}>
            <label htmlFor={emailId} className='text-sm font-medium'>
              Email address
            </label>
            <input
              id={emailId}
              name='email'
              type='email'
              autoComplete='email'
              placeholder='you@example.com'
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? `${emailId}-error` : undefined}
              className={`${inputClass} mt-2`}
            />
            {errors.email && (
              <p id={`${emailId}-error`} className='text-destructive mt-1.5 text-sm'>
                {errors.email}
              </p>
            )}
          </div>
        )}

        <div className='animate-element' style={delay(320)}>
          <div className='flex items-center justify-between'>
            <label htmlFor={passwordId} className='text-sm font-medium'>
              Password
            </label>
            <button
              type='button'
              onClick={() => setResetNote(true)}
              className='text-muted-foreground hover:text-foreground text-sm underline-offset-4 transition-colors hover:underline'
            >
              Forgot password?
            </button>
          </div>
          <div className='relative mt-2'>
            <input
              id={passwordId}
              name='password'
              type={showPassword ? 'text' : 'password'}
              autoComplete='current-password'
              placeholder='Enter your password'
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? `${passwordId}-error` : undefined}
              className={`${inputClass} pr-12`}
            />
            <button
              type='button'
              onClick={() => setShowPassword(v => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              className='text-muted-foreground hover:text-foreground absolute inset-y-0 right-0 grid w-12 place-items-center transition-colors'
            >
              {showPassword ? <EyeOff className='size-5' /> : <Eye className='size-5' />}
            </button>
          </div>
          {errors.password && (
            <p id={`${passwordId}-error`} className='text-destructive mt-1.5 text-sm'>
              {errors.password}
            </p>
          )}
          {resetNote && (
            <p role='status' className='text-muted-foreground mt-2 text-sm'>
              {isTeam ? 'Ask an administrator to reset your password.' : 'Password reset will be available once accounts launch.'}
            </p>
          )}
        </div>

        {(errors.form || teamState?.error) && (
          <p role='alert' className='text-destructive text-sm'>
            {errors.form ?? teamState?.error}
          </p>
        )}

        <button
          type='submit'
          disabled={submitting || teamPending}
          className='animate-element bg-primary text-primary-foreground hover:bg-primary/85 h-12 w-full rounded-lg text-sm font-medium transition-colors active:translate-y-px disabled:opacity-60'
          style={delay(400)}
        >
          {submitting || teamPending ? 'Logging in…' : 'Log in'}
        </button>
      </form>

      {account.createAccountHref && (
        <p className='animate-element text-muted-foreground text-center text-sm' style={delay(480)}>
          Don&rsquo;t have an account?{' '}
          <Link href={account.createAccountHref} className='text-foreground font-semibold hover:underline underline-offset-4'>
            Create account
          </Link>
        </p>
      )}
    </div>
  )
}
