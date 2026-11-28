import { Navigate, useLocation } from 'react-router-dom'

import { AuthShell } from '@/components/auth/auth-shell'
import { LoginForm } from '@/components/auth/login-form'
import { PlaceholderNotice } from '@/components/auth/placeholder-notice'
import { useAuth } from '@/lib/auth/auth'
import { useTitle } from '@/lib/use-title'

export function ReaderLogin() {
  useTitle('Reader login — SAIRE')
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

// Placeholder: the reader registration flow has not been built yet.
export function Register() {
  useTitle('Create a reader account — SAIRE')
  return (
    <PlaceholderNotice
      label='Reader account'
      title='Create your account.'
      body='Reader registration is coming soon. Once it opens, you will be able to create an account here to read our latest articles and research.'
      links={[
        { href: '/login', text: 'Back to reader login', primary: true },
        { href: '/', text: 'Back to site' },
      ]}
    />
  )
}

// Placeholder destination for reader accounts.
export function ReaderArea() {
  useTitle('Reader area — SAIRE')
  return (
    <PlaceholderNotice
      label='Reader account'
      title='Reader area.'
      body='Your reader area is coming soon. This is where you will find our latest articles, research and updates.'
      links={[
        { href: '/', text: 'Back to site', primary: true },
        { href: '/login', text: 'Back to reader login' },
      ]}
    />
  )
}
