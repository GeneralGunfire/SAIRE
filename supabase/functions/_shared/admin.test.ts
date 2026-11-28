import { describe, expect, it } from 'vitest'

import { checkCreate, checkPassword, generatePassword, isValidUsername, normaliseUsername, usernameToEmail } from './admin'
import { usernameToEmail as clientEmail } from '../../../src/lib/auth/username'

describe('usernames', () => {
  it('normalises and validates', () => {
    expect(normaliseUsername('  Rajen ')).toBe('rajen')
    expect(isValidUsername('rajen')).toBe(true)
    expect(isValidUsername('ab')).toBe(false)
    expect(isValidUsername('Has Space')).toBe(false)
    expect(isValidUsername('-bad')).toBe(false)
  })
  it('maps to the same internal address the app signs in with', () => {
    expect(usernameToEmail('Rajen')).toBe(clientEmail('Rajen'))
  })
})

describe('generatePassword', () => {
  const rng = (seed: number) => { let s = seed; return (n: number) => { s = (s * 1664525 + 1013904223) >>> 0; return s % n } }
  it('is long, unambiguous and always has upper, lower and a digit', () => {
    for (let seed = 1; seed < 200; seed++) {
      const p = generatePassword(rng(seed))
      expect(p).toHaveLength(16)
      expect(p).toMatch(/[A-Z]/); expect(p).toMatch(/[a-z]/); expect(p).toMatch(/[0-9]/)
      expect(p).not.toMatch(/[0O1lI]/)
    }
  })
  it('differs between runs', () => {
    expect(generatePassword(rng(1))).not.toBe(generatePassword(rng(2)))
  })
})

describe('checkCreate', () => {
  it('accepts a good request', () => expect(checkCreate({ username: 'Rajen', display_name: 'Rajen N', role: 'editor' })).toBeNull())
  it('explains each problem', () => {
    expect(checkCreate({ username: 'x', display_name: 'A', role: 'editor' })).toContain('username')
    expect(checkCreate({ username: 'rajen', display_name: ' ', role: 'editor' })).toContain('name')
    expect(checkCreate({ username: 'rajen', display_name: 'A', role: 'boss' as never })).toContain('role')
  })
})

describe('checkPassword', () => {
  it('requires length, variety, no username, not one repeated character', () => {
    expect(checkPassword('short1A', 'tessy')).toContain('12')
    expect(checkPassword('alllowercaseonly', 'tessy')).toContain('Mix')
    expect(checkPassword('Tessy-is-here-1234', 'tessy')).toContain('username')
    expect(checkPassword('aaaaaaaaaaaaaaaa', null)).toBeTruthy()
    expect(checkPassword('Correct-horse-battery-9', 'tessy')).toBeNull()
  })
})
