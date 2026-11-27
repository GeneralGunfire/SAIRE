import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

/** Server-side SAIRE client (reads the session from cookies). Same fencing as the browser client. */
export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    db: { schema: 'saire' },
    cookieOptions: { name: 'saire-auth' },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: list => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
        } catch {
          // Called from a Server Component: the proxy refreshes the session instead.
        }
      }
    }
  })
}
