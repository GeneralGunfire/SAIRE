import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { InkBoard, type Msg } from './ink'
import { HOLD_MS, FADE_MS } from './ink-math'

let clock = 0
const now = () => clock

/** Two boards joined back to back, as the data channels join two browsers. A is sharing. */
function pair() {
  const a: InkBoard = new InkBoard('aaaaaaaa', (m: Msg) => b.receive('aaaaaaaa', m), now)
  const b: InkBoard = new InkBoard('bbbbbbbb', (m: Msg) => a.receive('bbbbbbbb', m), now)
  a.sharerId = b.sharerId = 'aaaaaaaa'
  return { a, b }
}

beforeEach(() => {
  clock = 0
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

describe('InkBoard', () => {
  it('shows a pen stroke on the other side as it is drawn, then ends it', () => {
    const { a, b } = pair()
    const id = a.begin('pen', '#2563eb', false, { x: 0.1, y: 0.1 })!
    a.append(id, { x: 0.2, y: 0.2 })
    a.append(id, { x: 0.3, y: 0.3 })
    vi.advanceTimersByTime(60)
    expect(b.strokes.get(id)!.pts).toHaveLength(3)
    a.end(id)
    expect(b.strokes.get(id)!.endedAt).toBe(0)
  })

  it('keeps only start and latest point for shapes', () => {
    const { a, b } = pair()
    const id = a.begin('arrow', '#2563eb', false, { x: 0.1, y: 0.1 })!
    for (const x of [0.2, 0.3, 0.4]) a.append(id, { x, y: 0.5 })
    vi.advanceTimersByTime(60)
    expect(b.strokes.get(id)!.pts).toEqual([{ x: 0.1, y: 0.1 }, { x: 0.4, y: 0.5 }])
  })

  it('fades unkept drawings away and never removes kept ones', () => {
    const { a } = pair()
    const fade = a.begin('pen', '#2563eb', false, { x: 0, y: 0 })!
    const kept = a.begin('pen', '#2563eb', true, { x: 0, y: 0 })!
    a.end(fade)
    a.end(kept)
    clock = HOLD_MS + FADE_MS + 1
    a.prune()
    expect(a.strokes.has(fade)).toBe(false)
    expect(a.strokes.has(kept)).toBe(true)
  })

  it('undo removes my latest kept drawing on both sides; clear removes all of mine', () => {
    const { a, b } = pair()
    const one = a.begin('pen', '#2563eb', true, { x: 0, y: 0 })!
    a.end(one)
    const two = a.begin('box', '#2563eb', true, { x: 0, y: 0 })!
    a.end(two)
    expect(a.undo()).toBe(true)
    expect(b.strokes.has(two)).toBe(false)
    expect(b.strokes.has(one)).toBe(true)
    a.clearMine()
    expect(b.strokes.size).toBe(0)
  })

  it('lets the sharer stop the other person drawing', () => {
    const { a, b } = pair()
    expect(b.canDraw()).toBe(true)
    a.setAllow(false)
    expect(b.allow).toBe(false)
    expect(b.canDraw()).toBe(false)
    expect(b.begin('pen', '#c026d3', false, { x: 0, y: 0 })).toBeNull()
    a.setAllow(true)
    expect(b.begin('pen', '#c026d3', false, { x: 0, y: 0 })).not.toBeNull()
  })

  it('ignores drawing from the other person while it is switched off', () => {
    const { a, b } = pair()
    const id = b.begin('pen', '#c026d3', false, { x: 0.5, y: 0.5 })!
    expect(a.strokes.has(id)).toBe(true)
    a.setAllow(false)
    b.allow = true // a rogue or out-of-date client
    const id2 = b.begin('pen', '#c026d3', false, { x: 0.5, y: 0.5 })!
    expect(a.strokes.has(id2)).toBe(false)
  })

  it('tells the viewer when the sharer’s drawings are already in the video', () => {
    const { a, b } = pair()
    a.setBaked(true)
    expect(b.baked).toBe(true)
    b.setBaked(false) // only the sharer can say this
    expect(a.baked).toBe(true)
    a.setBaked(false)
    expect(b.baked).toBe(false)
  })

  it('announces both rules to a partner who connects later', () => {
    const { a, b } = pair()
    a.allow = false
    a.baked = true
    a.announce()
    expect(b.allow).toBe(false)
    expect(b.baked).toBe(true)
  })

  it('only the sharer can change the rule', () => {
    const { a, b } = pair()
    b.setAllow(false)
    expect(a.allow).toBe(true)
  })

  it('tracks the other pointer and drops it when it leaves', () => {
    const { a, b } = pair()
    a.movePointer({ x: 0.25, y: 0.75 })
    expect(b.pointers.get('aaaaaaaa')).toMatchObject({ x: 0.25, y: 0.75 })
    a.movePointer(null)
    expect(b.pointers.has('aaaaaaaa')).toBe(false)
  })

  it('rejects malformed messages', () => {
    const { a } = pair()
    a.receive('bbbbbbbb', { t: 'b', id: 'x', tool: 'laser', color: 'red', keep: false, p: { x: 1, y: 1 } })
    a.receive('bbbbbbbb', { t: 'ptr', x: 'no', y: 1 })
    a.receive('bbbbbbbb', null)
    a.receive('bbbbbbbb', 'hello')
    expect(a.strokes.size).toBe(0)
    expect(a.pointers.size).toBe(0)
  })

  it('cannot edit or remove the other person’s drawings', () => {
    const { a, b } = pair()
    const id = a.begin('pen', '#2563eb', true, { x: 0, y: 0 })!
    b.receive('aaaaaaaa', { t: 'x', id }) // from a: fine
    expect(b.strokes.has(id)).toBe(false)
    const id2 = a.begin('pen', '#2563eb', true, { x: 0, y: 0 })!
    a.receive('bbbbbbbb', { t: 'x', id: id2 }) // b tries to remove a's stroke
    expect(a.strokes.has(id2)).toBe(true)
  })
})

describe('stroke style', () => {
  it('carries the drawer’s fade time and thickness to the other side', () => {
    const { a, b } = pair()
    const id = a.begin('pen', '#dc2626', false, { x: 0.1, y: 0.1 }, { hold: 8000, w: 1.9 })!
    expect(b.strokes.get(id)).toMatchObject({ color: '#dc2626', hold: 8000, w: 1.9 })
  })
  it('clamps absurd values and falls back to defaults', () => {
    const { a, b } = pair()
    a.receive('bbbbbbbb', { t: 'b', id: 'q', tool: 'pen', color: '#000000', keep: false, p: { x: 0, y: 0 }, hold: 9e9, w: -4 })
    expect(a.strokes.get('q')).toMatchObject({ hold: 30000, w: 0.5 })
    const id = b.begin('pen', '#000000', false, { x: 0, y: 0 })!
    expect(a.strokes.get(id)).toMatchObject({ hold: 3500, w: 1 })
  })
  it('honours a longer fade time before fading', () => {
    const { a } = pair()
    const id = a.begin('pen', '#000000', false, { x: 0, y: 0 }, { hold: 8000 })!
    a.end(id)
    clock = 7000
    a.prune()
    expect(a.strokes.has(id)).toBe(true)
    clock = 8000 + FADE_MS + 1
    a.prune()
    expect(a.strokes.has(id)).toBe(false)
  })
  it('wakes the canvas on every change, without waking React', () => {
    const { a, b } = pair()
    let draws = 0
    let states = 0
    b.subscribeDraw(() => draws++)
    b.subscribe(() => states++)
    a.movePointer({ x: 0.5, y: 0.5 })
    const id = a.begin('pen', '#000000', false, { x: 0, y: 0 })!
    a.append(id, { x: 0.1, y: 0.1 })
    vi.advanceTimersByTime(30)
    a.end(id)
    expect(draws).toBeGreaterThanOrEqual(4)
    expect(states).toBeLessThanOrEqual(1) // only stroke starts notify React state listeners
  })
})
