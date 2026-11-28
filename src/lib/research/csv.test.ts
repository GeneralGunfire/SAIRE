import { describe, expect, it } from 'vitest'

import { parseCsv } from './csv'
import { cleanTags, likeTerm, normaliseStatus, statusLabel } from './types'

describe('parseCsv', () => {
  it('reads plain rows and guesses the delimiter', () => {
    expect(parseCsv('a,b,c\n1,2,3').rows).toEqual([['a', 'b', 'c'], ['1', '2', '3']])
    expect(parseCsv('a;b\n1;2').delimiter).toBe(';')
  })
  it('handles quotes, escaped quotes, embedded commas and newlines', () => {
    const r = parseCsv('name,note\n"Smith, J","said ""hi"""\n"two\nlines",x').rows
    expect(r).toEqual([['name', 'note'], ['Smith, J', 'said "hi"'], ['two\nlines', 'x']])
  })
  it('copes with CRLF, a BOM and blank lines', () => {
    expect(parseCsv('﻿a,b\r\n\r\n1,2\r\n').rows).toEqual([['a', 'b'], ['1', '2']])
  })
  it('stops at the row limit and says it truncated', () => {
    const big = Array.from({ length: 50 }, (_, i) => `${i},x`).join('\n')
    const r = parseCsv(big, 10)
    expect(r.rows).toHaveLength(10)
    expect(r.truncated).toBe(true)
  })
})

describe('research helpers', () => {
  it('cleans, lower-cases and de-duplicates tags', () => {
    expect(cleanTags([' Water ', 'water', 'ESKOM', '', 'big   data'])).toEqual(['water', 'eskom', 'big data'])
  })
  it('escapes search terms', () => {
    expect(likeTerm('50%_off, (x)*')).toBe(String.raw`50\%\_off   x`)
  })
  it('maps legacy statuses to the new lifecycle', () => {
    expect(normaliseStatus('draft')).toBe('proposed')
    expect(normaliseStatus('paused')).toBe('active')
    expect(normaliseStatus('complete')).toBe('completed')
    expect(statusLabel('review')).toBe('Review')
  })
})
