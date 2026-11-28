import { describe, expect, it } from 'vitest'

import { ACCENT_KEYS, appearanceVars, cleanAppearance, DEFAULT_APPEARANCE, LOOK_KEYS } from './appearance'

describe('workspace appearance', () => {
  it('repairs anything unusable and keeps good values', () => {
    expect(cleanAppearance(null)).toEqual(DEFAULT_APPEARANCE)
    expect(cleanAppearance({ look: 'night', accent: 'nope', pictures: false })).toEqual({ look: 'night', accent: 'look', pictures: false })
  })
  it('only ever sets colours: never a typeface or a size', () => {
    for (const look of LOOK_KEYS) for (const accent of ACCENT_KEYS) {
      for (const k of Object.keys(appearanceVars({ ...DEFAULT_APPEARANCE, look, accent }))) expect(k).toMatch(/^--(background|foreground|card|popover|secondary|muted|accent|border|input|primary|ring)/)
    }
  })
  it('the default look changes nothing, a chosen accent changes only the accent', () => {
    expect(appearanceVars(DEFAULT_APPEARANCE)['--primary']).toBeUndefined()
    expect(appearanceVars({ ...DEFAULT_APPEARANCE, accent: 'blue' })['--primary']).toBe('#1e40af')
    expect(appearanceVars({ ...DEFAULT_APPEARANCE, look: 'dark', accent: 'blue' })['--primary']).toBe('#7aa7ff')
    expect(appearanceVars({ ...DEFAULT_APPEARANCE, look: 'sepia' })['--background']).toBe('#f1e6d0')
  })
})
