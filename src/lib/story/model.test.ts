import { describe, expect, it } from 'vitest'

import { alignToPage, applyTheme, defaultDesign, fingerprint, htmlToText, LAYOUTS, newText, pageFromLayout, pageNumberLabel, pageSize, SIZES, sanitizeHtml, snapBox, storyToText, themeOf, type SizeKey } from './model'

describe('sanitizeHtml', () => {
  it('keeps simple formatting and drops everything else', () => {
    expect(sanitizeHtml('<b>bold</b> <i>it</i> <u>u</u><br><script>alert(1)</script>x')).toBe('<b>bold</b> <i>it</i> <u>u</u><br>x')
    expect(sanitizeHtml('<img src=x onerror=alert(1)>hi')).toBe('hi')
  })
  it('removes event handlers and unsafe styles, keeps allowed ones', () => {
    const out = sanitizeHtml('<span style="color:#f00;position:fixed;font-size:20px" onclick="x()">t</span>')
    expect(out).toBe('<span style="color:#f00;font-size:20px">t</span>')
  })
  it('only allows http(s) links, and opens them safely', () => {
    expect(sanitizeHtml('<a href="javascript:alert(1)">x</a>')).toBe('<a>x</a>')
    expect(sanitizeHtml('<a href="https://example.org/a">x</a>')).toBe('<a href="https://example.org/a" target="_blank" rel="noopener noreferrer">x</a>')
  })
  it('removes comments', () => expect(sanitizeHtml('a<!-- <b> -->b')).toBe('ab'))
})

describe('text', () => {
  it('htmlToText keeps breaks and bullets', () => {
    expect(htmlToText('<ul><li>One</li><li>Two &amp; more</li></ul>')).toBe('- One\n- Two & more')
    expect(htmlToText('a<br>b')).toBe('a\nb')
  })
  it('storyToText lists pages in order with their words, captions and alt text', () => {
    const d = defaultDesign()
    const p1 = pageFromLayout('text-image', d)
    p1.els[0] = { ...p1.els[0], type: 'text', html: 'Heading one' } as never
    const p2 = pageFromLayout('full-image', d)
    const img = p2.els.find(e => e.type === 'image')!
    if (img.type === 'image') img.alt = 'A busy street'
    const t = storyToText([p1, p2])
    expect(t).toContain('Page 1')
    expect(t.indexOf('Heading one')).toBeLessThan(t.indexOf('Page 2'))
    expect(t).toContain('[Image: A busy street]')
    expect(t).toContain('---')
  })
  it('fingerprint changes when only the layout changes', () => {
    const d = defaultDesign()
    const a = [pageFromLayout('title', d)]
    const b = JSON.parse(JSON.stringify(a))
    b[0].els[0].x += 10
    expect(fingerprint({ body: 'x', pages: a, design: d })).not.toBe(fingerprint({ body: 'x', pages: b, design: d }))
  })
})

describe('page numbers', () => {
  const d = defaultDesign()
  it('can be hidden, skip the first page, and be formatted', () => {
    expect(pageNumberLabel(d, 0, 5)).toBe('')
    expect(pageNumberLabel(d, 1, 5)).toBe('2')
    expect(pageNumberLabel({ ...d, numbers: { ...d.numbers, format: 'page-n' } }, 1, 5)).toBe('Page 2')
    expect(pageNumberLabel({ ...d, numbers: { ...d.numbers, format: 'n-of-m', skipFirst: false } }, 0, 5)).toBe('1 / 5')
    expect(pageNumberLabel({ ...d, numbers: { ...d.numbers, show: false } }, 2, 5)).toBe('')
    expect(pageNumberLabel(d, 2, 5, true)).toBe('')
  })
  it('honours a start number', () => {
    expect(pageNumberLabel({ ...d, numbers: { ...d.numbers, start: 10, skipFirst: false } }, 0, 3)).toBe('10')
  })
})

describe('layouts', () => {
  it.each(Object.keys(SIZES) as SizeKey[])('every layout fits inside a %s page', size => {
    const d = { ...defaultDesign(), size }
    const { w, h } = pageSize(d)
    for (const l of LAYOUTS) {
      const p = pageFromLayout(l.key, d)
      for (const e of p.els) {
        expect(e.x, `${l.key}.${e.name}`).toBeGreaterThanOrEqual(0)
        expect(e.y, `${l.key}.${e.name}`).toBeGreaterThanOrEqual(0)
        expect(e.x + e.w, `${l.key}.${e.name}`).toBeLessThanOrEqual(w + 1)
        expect(e.y + e.h, `${l.key}.${e.name}`).toBeLessThanOrEqual(h + 1)
      }
    }
  })
})

describe('editing helpers', () => {
  it('snaps to the page centre and to another box, within a small distance only', () => {
    const r = snapBox({ x: 635, y: 100, w: 10, h: 10 }, [], 1280, 720)
    expect(r.x).toBe(635)
    const s = snapBox({ x: 632, y: 100, w: 16, h: 10 }, [], 1280, 720)
    expect(s.x + 8).toBe(640)
    expect(s.guides.x).toBe(640)
    expect(snapBox({ x: 300, y: 300, w: 10, h: 10 }, [], 1280, 720).guides).toEqual({ x: null, y: null })
    const o = snapBox({ x: 203, y: 300, w: 50, h: 50 }, [{ x: 200, y: 0, w: 100, h: 100 }], 1280, 720)
    expect(o.x).toBe(200)
  })
  it('aligns to the page', () => {
    const e = newText(defaultDesign(), 'body')
    expect(alignToPage({ ...e, w: 200 }, 'center', 1000, 500).x).toBe(400)
    expect(alignToPage({ ...e, h: 100 }, 'bottom', 1000, 500).y).toBe(400)
  })
  it('recolours a story from one theme to another', () => {
    const d = defaultDesign()
    const pages = [pageFromLayout('stat', d)]
    const out = applyTheme(pages, themeOf('paper'), themeOf('ink'))
    expect(out[0].bg.color).toBe(themeOf('ink').bg)
    const stat = out[0].els.find(e => e.type === 'text')!
    if (stat.type === 'text') expect(stat.ts.color).toBe(themeOf('ink').accent)
  })
})
