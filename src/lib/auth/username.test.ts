import { describe, expect, it } from 'vitest'

import { isValidUsername, normaliseUsername, usernameToEmail } from './username'

describe('team usernames', () => {
  it('trims and lower-cases', () => expect(normaliseUsername('  Tessy ')).toBe('tessy'))
  it('maps to the internal address', () => expect(usernameToEmail(' Tessy')).toBe('tessy@team.saire.invalid'))
  it('accepts normal usernames', () => {
    expect(isValidUsername('tessy')).toBe(true)
    expect(isValidUsername('a.b-c_9')).toBe(true)
  })
  it('rejects bad usernames', () => {
    for (const bad of ['', 'ab', '-abc', 'has space', 'UPPER', 'a'.repeat(33), 'x@y.com']) expect(isValidUsername(bad)).toBe(false)
  })
})
