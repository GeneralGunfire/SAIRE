import { describe, expect, it } from 'vitest'

import { formatCode, inviteLink, parseInvite } from './invite'

describe('parseInvite', () => {
  it('accepts a bare code in any case', () => {
    expect(parseInvite('a1b2c3d4e5')).toBe('A1B2C3D4E5')
  })
  it('accepts dashes and spaces', () => {
    expect(parseInvite(' A1B2C-3D4E5 ')).toBe('A1B2C3D4E5')
    expect(parseInvite('a1b2c 3d4e5')).toBe('A1B2C3D4E5')
  })
  it('accepts a full link', () => {
    expect(parseInvite('https://x.test/team/work-sessions?join=A1B2C-3D4E5')).toBe('A1B2C3D4E5')
    expect(parseInvite('https://x.test/team/work-sessions?a=1&join=A1B2C3D4E5#top')).toBe('A1B2C3D4E5')
  })
  it('rejects anything that is not a code', () => {
    expect(parseInvite('')).toBeNull()
    expect(parseInvite('hello')).toBeNull()
    expect(parseInvite('A1B2C3D4E')).toBeNull() // 9 characters
    expect(parseInvite('A1B2C3D4E5F')).toBeNull() // 11 characters
    expect(parseInvite('G1B2C3D4E5')).toBeNull() // not hex
  })
})

describe('formatting', () => {
  it('splits a code for reading aloud', () => {
    expect(formatCode('A1B2C3D4E5')).toBe('A1B2C-3D4E5')
  })
  it('builds a link that parses back', () => {
    expect(parseInvite(inviteLink('https://x.test', 'A1B2C3D4E5'))).toBe('A1B2C3D4E5')
  })
})
