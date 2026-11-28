/** Invitation codes are 10 hex characters (see gen_invite_code in 003). People type, paste or follow them. */
export const CODE_PATTERN = /^[0-9A-F]{10}$/

/**
 * Accepts a bare code, a code with a dash or spaces ("A1B2C-3D4E5"), or a full invitation link
 * (".../team/work-sessions?join=A1B2C-3D4E5") and returns the clean 10-character code, or null.
 */
export function parseInvite(input: string): string | null {
  const raw = input.trim()
  if (!raw) return null
  const fromLink = /[?&]join=([^&#\s]+)/i.exec(raw)
  let candidate = fromLink ? fromLink[1] : raw
  try {
    candidate = decodeURIComponent(candidate)
  } catch {
    /* leave as typed */
  }
  const code = candidate.replace(/[^0-9A-Za-z]/g, '').toUpperCase()
  return CODE_PATTERN.test(code) ? code : null
}

/** "A1B2C3D4E5" -> "A1B2C-3D4E5", easier to read aloud. */
export function formatCode(code: string): string {
  return code.length === 10 ? `${code.slice(0, 5)}-${code.slice(5)}` : code
}

export function inviteLink(origin: string, code: string): string {
  return `${origin}/team/work-sessions?join=${formatCode(code)}`
}
