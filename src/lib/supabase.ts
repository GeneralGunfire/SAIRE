import { createClient as createSupabaseClient } from '@supabase/supabase-js'

/**
 * SAIRE's Supabase client (one per browser tab).
 *
 * The Supabase project is shared with another application (Margin), so the client is fenced in:
 *  - `db.schema: 'saire'`  every query goes to the `saire` schema, never to `public`.
 *  - `storageKey`          SAIRE's session is stored under its own key, separate from Margin's.
 * Only the public anon key is used. Row Level Security on the `saire` schema does the real protecting.
 *
 * "Keep me signed in": the session lives in localStorage when ticked and in sessionStorage when not, so an
 * unticked login ends when the browser closes. The choice is remembered under PERSIST_KEY.
 */
export const PERSIST_KEY = 'saire-persist'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configured = Boolean(url && anon)

const persistent = () => {
  try {
    return localStorage.getItem(PERSIST_KEY) !== '0'
  } catch {
    return true
  }
}

const storage = {
  getItem: (key: string) => {
    try {
      return (persistent() ? localStorage : sessionStorage).getItem(key) ?? localStorage.getItem(key) ?? sessionStorage.getItem(key)
    } catch {
      return null
    }
  },
  setItem: (key: string, value: string) => {
    try {
      const [keep, drop] = persistent() ? [localStorage, sessionStorage] : [sessionStorage, localStorage]
      keep.setItem(key, value)
      drop.removeItem(key)
    } catch {
      /* storage blocked */
    }
  },
  removeItem: (key: string) => {
    try {
      localStorage.removeItem(key)
      sessionStorage.removeItem(key)
    } catch {
      /* storage blocked */
    }
  },
}

export function setKeepSignedIn(keep: boolean) {
  try {
    localStorage.setItem(PERSIST_KEY, keep ? '1' : '0')
  } catch {
    /* storage blocked */
  }
}

export const supabase = createSupabaseClient(url ?? 'http://localhost', anon ?? 'missing', {
  db: { schema: 'saire' },
  auth: { storageKey: 'saire-auth', storage, persistSession: true, autoRefreshToken: true },
})

/** Kept as a function so the query modules read the same as before: `createClient().from(...)`. */
export const createClient = () => supabase
