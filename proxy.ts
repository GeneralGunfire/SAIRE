import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * Enforces access to /team/* on every request (not just in the UI):
 *  - refreshes the SAIRE session cookie
 *  - sends anyone without a verified TEAM account to /team/login
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  if (pathname === '/team/login') return NextResponse.next()

  let response = NextResponse.next({ request })

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    db: { schema: 'saire' },
    cookieOptions: { name: 'saire-auth' },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: list => {
        list.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
      }
    }
  })

  const deny = () => NextResponse.redirect(new URL('/team/login', request.url))

  const { data } = await supabase.auth.getUser()
  if (!data.user) return deny()

  const { data: profile } = await supabase.from('profiles').select('account_type').eq('id', data.user.id).maybeSingle()
  if (profile?.account_type !== 'team') return deny()

  return response
}

export const config = { matcher: ['/team/:path*'] }
