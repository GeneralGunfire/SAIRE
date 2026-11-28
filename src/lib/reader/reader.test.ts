import { describe, expect, it } from 'vitest'

import type { Pub } from './api'
import { numberRefs, outline, safeHref, slugify } from './outline'
import { cleanPrefs, DEFAULT_PREFS, prefsToVars } from './prefs'
import { editorialOrder, forYou, related, relatedTopics, suggest, updatesSince } from './recommend'

const pub = (o: Partial<Pub> & { id: string }): Pub => ({ slug: o.id, title: o.id, subtitle: null, summary: null, type: 'article', format: 'document', byline: 'SAIRE', topics: [], tags: [], investigation: null, cover: null, featured: false, words: 800, published_at: '2025-01-01T00:00:00Z', updated_at: '2025-01-01T00:00:00Z', size: null, updated: false, ...o })
const names = {
  topics: [{ slug: 'water', name: 'Water', summary: null, intro: null, image: null, count: 2 }, { slug: 'energy', name: 'Energy', summary: null, intro: null, image: null, count: 1 }],
  investigations: [{ slug: 'taps', title: 'Dry taps', summary: null, status: 'ongoing' as const, image: null, topics: [], published_at: null, updated_at: '', count: 2, latest: null }],
}

describe('preferences', () => {
  it('repairs anything unusable and keeps good values', () => {
    expect(cleanPrefs(null)).toEqual(DEFAULT_PREFS)
    expect(cleanPrefs({ theme: 'night', size: 99, font: 'comic', lh: 'relaxed' })).toMatchObject({ theme: 'night', size: 1, font: 'sans', lh: 'relaxed' })
  })
  it('turns choices into css variables, including the colour scheme', () => {
    const v = prefsToVars({ ...DEFAULT_PREFS, theme: 'dark', size: 3 })
    expect(v['--r-bg']).toBe('#1f1e1c')
    expect(v['--r-size']).toBe('21px')
    expect(v.colorScheme).toBe('dark')
  })
})

describe('recommendations', () => {
  const a = pub({ id: 'a', topics: ['water'], investigation: 'taps', published_at: '2025-03-01T00:00:00Z' })
  const b = pub({ id: 'b', topics: ['water'], investigation: 'taps', published_at: '2025-02-01T00:00:00Z' })
  const c = pub({ id: 'c', topics: ['water', 'energy'], published_at: '2025-04-01T00:00:00Z' })
  const d = pub({ id: 'd', topics: ['energy'], tags: ['grid'] })
  it('puts the same investigation first and says why', () => {
    const r = related(a, [a, b, c, d], names)
    expect(r.map(x => x.pub.id)).toEqual(['b', 'c'])
    expect(r[0].reason).toContain('Dry taps')
    expect(r[1].reason).toBe('Also on Water')
  })
  it('personalises only from real signals, and only when allowed', () => {
    const s = { followedTopics: ['energy'], followedInvestigations: [], savedIds: [], readIds: [], finishedIds: [], personalise: true }
    expect(forYou([a, b, c, d], s, names).map(x => x.pub.id)).toEqual(['c', 'd'])
    expect(forYou([a, b, c, d], { ...s, personalise: false }, names)).toEqual([])
    expect(forYou([a, b, c, d], { ...s, followedTopics: [] }, names)).toEqual([])
    expect(forYou([a, b, c, d], { ...s, finishedIds: ['c'] }, names).map(x => x.pub.id)).toEqual(['d'])
  })
  it('lists what changed in followed subjects since a date', () => {
    const e = pub({ id: 'e', topics: ['water'], published_at: '2025-05-01T00:00:00Z' })
    const f = pub({ id: 'f', topics: ['water'], updated: true, updated_at: '2025-05-02T00:00:00Z' })
    const u = updatesSince([a, e, f], ['water'], [], '2025-04-15T00:00:00Z')
    expect(u.map(x => [x.pub.id, x.kind])).toEqual([['f', 'updated'], ['e', 'new']])
  })
  it('finds subjects that appear together, and orders featured work first', () => {
    expect(relatedTopics('water', [a, c], names.topics).map(t => t.slug)).toEqual(['energy'])
    expect(editorialOrder([b, pub({ id: 'z', featured: true, published_at: '2020-01-01T00:00:00Z' }), a]).map(x => x.id)).toEqual(['z', 'a', 'b'])
  })
  it('suggests while typing', () => {
    expect(suggest('wat', [pub({ id: 'x', title: 'Water in Free State' })], names).map(s => s.kind)).toEqual(['topic', 'article'])
    expect(suggest('w', [], names)).toEqual([])
  })
})

describe('document helpers', () => {
  const doc = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Why it matters' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Late ' }, { type: 'reference', attrs: { kind: 'source', id: 's2', label: 'B' } }, { type: 'reference', attrs: { kind: 'source', id: 's1', label: 'A' } }, { type: 'reference', attrs: { kind: 'note', id: 'n1', label: 'N' } }] },
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Why it matters' }] },
    ],
  }
  it('gives headings unique addresses', () => {
    const h = outline(doc)
    expect(h.map(x => x.id)).toEqual(['why-it-matters', 'why-it-matters-2'])
    expect(h.map(x => x.level)).toEqual([2, 2])
    expect(slugify('Hello, World!')).toBe('hello-world')
  })
  it('numbers only the sources the editor made public, in order of first citation', () => {
    const refs = [{ id: 's1', title: 'A', publisher: null, url: null, date: null }, { id: 's2', title: 'B', publisher: null, url: null, date: null }, { id: 's3', title: 'C', publisher: null, url: null, date: null }]
    const r = numberRefs(doc, refs)
    expect([...r.numbers.entries()]).toEqual([['s2', 1], ['s1', 2]])
    expect(r.other.map(x => x.id)).toEqual(['s3'])
  })
  it('only lets safe addresses through', () => {
    expect(safeHref('https://a.org/x')).toBe('https://a.org/x')
    expect(safeHref('javascript:alert(1)')).toBeNull()
  })
})
