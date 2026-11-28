// Pure helpers for the saire-admin edge function and its tests: no Deno, no network, no database.

export const ROLES = ['admin', 'editor', 'researcher', 'viewer'] as const
export type Role = (typeof ROLES)[number]

const USERNAME_RE = /^[a-z0-9][a-z0-9_.-]{2,31}$/
export const normaliseUsername = (s: string) => String(s ?? '').trim().toLowerCase()
export const isValidUsername = (s: string) => USERNAME_RE.test(s)
/** Must match src/lib/auth/username.ts: each username maps to an internal, non-routable address. */
export const usernameToEmail = (s: string) => `${normaliseUsername(s)}@team.saire.invalid`

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ' // no I or O
const LOWER = 'abcdefghijkmnpqrstuvwxyz' // no l
const DIGIT = '23456789' // no 0 or 1
const ALL = UPPER + LOWER + DIGIT

/**
 * A temporary password the administrator reads out or sends: 16 characters from an unambiguous alphabet, always with an
 * upper-case letter, a lower-case letter and a digit. `random` returns a uniform integer in [0, n); the function passes
 * crypto.getRandomValues-backed randomness, tests pass a fixed one.
 */
export function generatePassword(random: (n: number) => number, length = 16): string {
  const pick = (set: string) => set[random(set.length)]
  const chars = [pick(UPPER), pick(LOWER), pick(DIGIT)]
  while (chars.length < length) chars.push(pick(ALL))
  for (let i = chars.length - 1; i > 0; i--) { const j = random(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]] } // shuffle
  return chars.join('')
}

export type CreateInput = { username: string; display_name: string; role: Role }

/** Returns a plain-English problem, or null if the request is acceptable. */
export function checkCreate(i: Partial<CreateInput>): string | null {
  const u = normaliseUsername(i.username ?? '')
  if (!isValidUsername(u)) return 'The username must be 3 to 32 characters: lower-case letters, numbers, dots, dashes and underscores, starting with a letter or number.'
  if (!String(i.display_name ?? '').trim()) return 'Give the person a name.'
  if (String(i.display_name).trim().length > 120) return 'The name is too long.'
  if (!ROLES.includes(i.role as Role)) return 'Choose a role.'
  return null
}

/** A new password a person chooses for themselves. */
export function checkPassword(pw: string, username?: string | null): string | null {
  if (pw.length < 12) return 'Use at least 12 characters.'
  if (pw.length > 128) return 'That password is too long.'
  if (!/[a-z]/.test(pw) || !/[A-Z0-9]/.test(pw)) return 'Mix lower-case letters with capitals or numbers.'
  if (username && pw.toLowerCase().includes(username.toLowerCase())) return 'The password must not contain your username.'
  if (/^(.)\1+$/.test(pw)) return 'That password is too simple.'
  return null
}
