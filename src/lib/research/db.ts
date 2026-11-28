import type { PostgrestError } from '@supabase/supabase-js'

import { supabase } from '@/lib/supabase'

export { supabase }

/** Codes meaning "the table or schema does not exist or is not exposed yet": migration 004 has not been run. */
const SETUP = new Set(['42P01', '3F000', 'PGRST106', 'PGRST205', 'PGRST202', '42703'])

export class SetupError extends Error {
  constructor() {
    super('The research tables are not set up in the database yet. Run supabase/saire/004_research.sql.')
    this.name = 'SetupError'
  }
}
export const isSetupError = (e: unknown): e is SetupError => e instanceof SetupError

/** Unwraps a Supabase response: returns the data, or throws an Error with a plain message. */
export function must<T>(res: { data: T | null; error: PostgrestError | null }, what = 'save that'): T {
  if (res.error) {
    if (SETUP.has(res.error.code)) throw new SetupError()
    // a rule written into the database (for example "there must always be an administrator") says what is wrong in plain words
    if (res.error.code === 'P0001' && res.error.message) throw new Error(res.error.message)
    if (res.error.code === '42501') throw new Error('You do not have permission to do that.')
    if (res.error.code === '23505') throw new Error('That already exists.')
    if (res.error.code === '23514') throw new Error('One of the values is not allowed. Check the lengths and choices and try again.')
    throw new Error(`Could not ${what}. Please try again.`)
  }
  return res.data as T
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.')

/** Runs a mutation and logs it to the activity feed. Logging never blocks or fails the action itself. */
export async function logActivity(entry: { investigation_id?: string | null; source_id?: string | null; type: string; summary: string }) {
  try {
    await supabase.from('activity').insert({ investigation_id: entry.investigation_id ?? null, source_id: entry.source_id ?? null, type: entry.type, summary: entry.summary.slice(0, 500) })
  } catch {
    /* the log is best-effort */
  }
}

export const uuid = () => crypto.randomUUID()
