import { describe, expect, it } from 'vitest'

import { arrowBarbs, colorFor, contentRect, FADE_MS, fromNorm, HOLD_MS, isGone, strokeAlpha, toNorm } from './ink-math'

describe('contentRect', () => {
  it('letterboxes a wide picture in a tall box', () => {
    const r = contentRect(1000, 1000, 1600, 900)
    expect(r.w).toBeCloseTo(1000)
    expect(r.h).toBeCloseTo(562.5)
    expect(r.x).toBeCloseTo(0)
    expect(r.y).toBeCloseTo(218.75)
  })
  it('pillarboxes a tall picture in a wide box', () => {
    const r = contentRect(1000, 500, 500, 500)
    expect(r).toEqual({ x: 250, y: 0, w: 500, h: 500 })
  })
  it('falls back to the whole box before the picture has a size', () => {
    expect(contentRect(300, 200, 0, 0)).toEqual({ x: 0, y: 0, w: 300, h: 200 })
  })
})

describe('toNorm / fromNorm', () => {
  const r = { x: 100, y: 50, w: 800, h: 400 }
  it('round-trips', () => {
    const p = toNorm(500, 250, r)!
    expect(p).toEqual({ x: 0.5, y: 0.5 })
    expect(fromNorm(p, r)).toEqual({ x: 500, y: 250 })
  })
  it('ignores points outside the picture unless clamping', () => {
    expect(toNorm(50, 250, r)).toBeNull()
    expect(toNorm(50, 250, r, true)).toEqual({ x: 0, y: 0.5 })
    expect(toNorm(2000, 2000, r, true)).toEqual({ x: 1, y: 1 })
  })
})

describe('strokeAlpha', () => {
  it('stays solid while drawing and while held, then fades to nothing', () => {
    expect(strokeAlpha({ keep: false, endedAt: null }, 99999)).toBe(1)
    expect(strokeAlpha({ keep: false, endedAt: 1000 }, 1000 + HOLD_MS)).toBe(1)
    expect(strokeAlpha({ keep: false, endedAt: 1000 }, 1000 + HOLD_MS + FADE_MS / 2)).toBeCloseTo(0.5)
    expect(isGone({ keep: false, endedAt: 1000 }, 1000 + HOLD_MS + FADE_MS)).toBe(true)
  })
  it('never fades a kept drawing', () => {
    expect(strokeAlpha({ keep: true, endedAt: 0 }, 1e9)).toBe(1)
  })
})

describe('colorFor', () => {
  it('gives the two people different colours that both sides agree on', () => {
    const mine = colorFor('a', 'a', 'b')
    const theirs = colorFor('a', 'b', 'b')
    expect(mine).not.toBe(theirs)
    expect(colorFor('b', 'a', 'a')).toBe(mine)
    expect(colorFor('b', 'b', 'a')).toBe(theirs)
  })
})

describe('arrowBarbs', () => {
  it('puts both barbs behind the tip', () => {
    const [l, r] = arrowBarbs({ x: 0, y: 0 }, { x: 100, y: 0 }, 10)
    expect(l.x).toBeLessThan(100)
    expect(r.x).toBeLessThan(100)
    expect(l.y).toBeCloseTo(-r.y)
  })
})
