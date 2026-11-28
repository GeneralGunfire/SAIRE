import { beforeEach, describe, expect, it } from 'vitest'

import { annotate } from './annotate-store'

describe('annotate store', () => {
  beforeEach(() => {
    annotate.reset()
    annotate.setAnnotating(false)
  })

  it('switches tools and panel state, and notifies once per real change', () => {
    let n = 0
    const off = annotate.subscribe(() => n++)
    annotate.setAnnotating(true)
    annotate.setAnnotating(true) // no change
    annotate.setTool('pen')
    annotate.setTool('pen') // no change
    off()
    expect(n).toBe(2)
    expect(annotate.get()).toMatchObject({ annotating: true, tool: 'pen' })
  })

  it('reset returns to Point with the panel off but keeps settings', () => {
    annotate.set({ color: '#dc2626', holdSeconds: 8 })
    annotate.setAnnotating(true)
    annotate.setTool('arrow')
    annotate.reset()
    expect(annotate.get()).toMatchObject({ annotating: false, tool: 'point' })
    expect(annotate.get().settings).toMatchObject({ color: '#dc2626', holdSeconds: 8 })
  })
})
