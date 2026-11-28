/**
 * Team logs in with a username. Supabase Auth needs an email, so each username maps deterministically to an
 * internal, non-routable address. People never see or type it. The address is only an identity key.
 */
const USERNAME_RE = /^[a-z0-9][a-z0-9_.-]{2,31}$/

export const normaliseUsername = (input: string) => input.trim().toLowerCase()
export const isValidUsername = (username: string) => USERNAME_RE.test(username)
export const usernameToEmail = (username: string) => `${normaliseUsername(username)}@team.saire.invalid`
