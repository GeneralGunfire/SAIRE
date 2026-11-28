import { describe, expect, it } from 'vitest'

import { deriveStatus, type LinkFacts } from './link-status'

const base: LinkFacts = { channel: 'ready', peerPresent: true, ice: 'none', everConnected: false }
const s = (f: Partial<LinkFacts>) => deriveStatus({ ...base, ...f })

describe('deriveStatus', () => {
  it('is joining until the channel opens', () => {
    expect(s({ channel: 'joining', peerPresent: false })).toBe('joining')
  })
  it('waits when alone', () => {
    expect(s({ peerPresent: false })).toBe('waiting')
  })
  it('connects, then is connected only when ICE says so', () => {
    expect(s({ ice: 'new' })).toBe('connecting')
    expect(s({ ice: 'checking' })).toBe('connecting')
    expect(s({ ice: 'connected', everConnected: true })).toBe('connected')
    expect(s({ ice: 'completed', everConnected: true })).toBe('connected')
  })
  it('reports a drop as reconnecting, not live', () => {
    expect(s({ ice: 'disconnected', everConnected: true })).toBe('reconnecting')
    expect(s({ ice: 'failed', everConnected: true })).toBe('reconnecting')
    expect(s({ ice: 'checking', everConnected: true })).toBe('reconnecting')
  })
  it('says failed only if it never connected', () => {
    expect(s({ ice: 'failed' })).toBe('failed')
  })
  it('keeps showing connected through a signalling blip', () => {
    expect(s({ channel: 'lost', ice: 'connected', everConnected: true })).toBe('connected')
  })
  it('notices the other person leaving', () => {
    expect(s({ peerPresent: false, ice: 'disconnected', everConnected: true })).toBe('peer-away')
  })
})
