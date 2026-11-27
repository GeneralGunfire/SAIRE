import type { AccountType } from './auth-config'

export type Credentials = { email: string; password: string }

/**
 * Placeholder for authentication. No backend is connected yet.
 * Replace the body with the real sign-in call (e.g. Supabase) later; the login form already awaits this
 * and routes to the account's destination when it resolves. Throw an Error to show a message on the form.
 */
// Parameters are unused until the real sign-in call exists.
/* eslint-disable-next-line @typescript-eslint/no-unused-vars */
export async function signIn(_type: AccountType, _credentials: Credentials): Promise<void> {
  // TODO: authenticate against the backend and confirm the account type matches `_type`.
}
