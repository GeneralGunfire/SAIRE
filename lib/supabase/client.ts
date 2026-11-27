import { createBrowserClient } from '@supabase/ssr'

/**
 * SAIRE's browser Supabase client.
 *
 * The Supabase project is shared with another application (Margin), so the client is fenced in:
 *  - `db.schema: 'saire'`       every query goes to the `saire` schema, never to `public`.
 *  - `cookieOptions.name`       SAIRE's session cookies carry their own name.
 * Only the public anon key is used. Row Level Security on the `saire` schema does the real protecting.
 */
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    db: { schema: 'saire' },
    cookieOptions: { name: 'saire-auth' }
  })
}
