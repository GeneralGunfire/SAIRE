import { Outlet } from 'react-router-dom'

import { AuthProvider } from '@/lib/auth/auth'

/**
 * Wraps every page that needs to know who is signed in (the logins and the team workspace). The public landing page
 * sits outside it, so visitors do not download the database client or wait for a sign-in check.
 */
export default function AuthLayout() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  )
}
