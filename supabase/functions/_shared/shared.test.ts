import { describe, expect, it } from 'vitest'

import { buildContext, checkQuotes, extractJson, parseCitations, perSourceBudget, systemPrompt } from './prompt'
import { SUGGESTABLE_KINDS, type ContextBundle, type SourceCtx } from './types'
import { extractPageMeta, isBlockedHost, parsePublicUrl } from './web'

const src = (id: string, over: Partial<SourceCtx> = {}): SourceCtx => ({
  id,
  title: `Source ${id}`,
  source_type: 'report',
  publisher: 'Auditor-General',
  author: null,
  url: null,
  published_at: '2024-05-01',
  verification_status: 'unreviewed',
  verification_notes: null,
  limitations: null,
  notes: null,
  description: null,
  text: null,
  ...over,
})

const bundle = (over: Partial<ContextBundle> = {}): ContextBundle => ({ questions: [], sources: [], findings: [], notes: [], ...over })

describe('buildContext', () => {
  it('numbers sources and maps each marker back to its id', () => {
    const c = buildContext(bundle({ sources: [src('a', { text: 'Alpha text.' }), src('b')] }))
    expect(c.markers.get('S1')).toMatchObject({ kind: 'source', id: 'a' })
    expect(c.markers.get('S2')).toMatchObject({ kind: 'source', id: 'b' })
    expect(c.text).toContain('[S1] Source a')
    expect(c.text).toContain('Alpha text.')
  })

  it('tells Claude when a source has no text, and does not include any', () => {
    const c = buildContext(bundle({ sources: [src('a')] }))
    expect(c.text).toContain('TEXT: none available')
    expect(c.used[0].hasText).toBe(false)
  })

  it('truncates long text, says so, and reports it as truncated', () => {
    const long = 'word '.repeat(40_000) // 200k characters
    const c = buildContext(bundle({ sources: [src('a', { text: long }), src('b', { text: long }), src('c', { text: long }), src('d', { text: long }), src('e', { text: long })] }))
    expect(c.used.every(u => u.truncated)).toBe(true)
    expect(c.text).toContain('the rest is NOT available to you')
    expect(c.fullText.get('S1')!.length).toBe(long.trim().length) // the full text is kept for checking quotations
  })

  it('shows the source status as the standing of the source, not of its claims', () => {
    const c = buildContext(bundle({ sources: [src('a', { verification_status: 'questionable' })] }))
    expect(c.text).toContain('standing of the SOURCE')
    expect(c.text).toContain('questionable')
  })

  it('flags AI-suggested, unreviewed findings', () => {
    const c = buildContext(
      bundle({
        sources: [src('a')],
        findings: [{ id: 'f1', title: 'Payments were late', kind: 'hypothesis', confidence: null, description: null, support: null, origin: 'ai_suggested', reviewed: false, questionId: null, sources: [{ id: 'a', excerpt: null }] }],
      }),
    )
    expect(c.text).toContain('AI-suggested, NOT yet reviewed')
    expect(c.text).toContain('relies on: [S1]')
  })

  it('marks research questions that have no linked sources', () => {
    const c = buildContext(bundle({ questions: [{ id: 'q1', question: 'Who approved it?', status: 'unanswered', notes: null, sourceIds: [], findingCount: 0 }] }))
    expect(c.text).toContain('NO linked sources')
  })
})

describe('perSourceBudget', () => {
  it('shrinks as sources grow but never below the floor', () => {
    expect(perSourceBudget(1)).toBeGreaterThan(perSourceBudget(20))
    expect(perSourceBudget(500)).toBe(3000)
  })
})

describe('parseCitations', () => {
  const c = buildContext(bundle({ sources: [src('a'), src('b')], questions: [{ id: 'q1', question: 'Q', status: 'unanswered', notes: null, sourceIds: [], findingCount: 0 }] }))

  it('resolves known markers, including grouped ones, once each', () => {
    const out = parseCitations('A [S1] and B [S1][S2, Q1].', c.markers)
    expect(out.map(x => x.marker)).toEqual(['S1', 'S2', 'Q1'])
    expect(out[0].id).toBe('a')
  })

  it('surfaces an invented marker as unknown instead of resolving it', () => {
    const out = parseCitations('This is claimed [S9].', c.markers)
    expect(out).toEqual([{ marker: 'S9', kind: 'source', id: null, label: 'Unknown reference' }])
  })
})

describe('checkQuotes', () => {
  const text = new Map([['S1', 'The department paid R4.2 million to the contractor in March 2023, “without a competitive tender”.']])

  it('passes an exact quotation, ignoring case, spacing and curly quotes', () => {
    const r = checkQuotes('It says "paid R4.2 million   to the CONTRACTOR in March 2023" [S1].', text)
    expect(r).toEqual([{ marker: 'S1', quote: 'paid R4.2 million   to the CONTRACTOR in March 2023', found: true }])
  })

  it('flags a quotation that is not in the source', () => {
    const r = checkQuotes('It says "the minister personally approved the payment in secret" [S1].', text)
    expect(r[0].found).toBe(false)
  })

  it('flags a quotation attributed to a source with no text', () => {
    expect(checkQuotes('"a long enough quotation to be checked" [S2]', text)[0].found).toBe(false)
  })

  it('ignores short phrases', () => {
    expect(checkQuotes('The "so-called" thing [S1]', text)).toEqual([])
  })
})

describe('extractJson', () => {
  it('reads fenced JSON', () => expect(extractJson('Here:\n```json\n{"items":[1]}\n```')).toEqual({ items: [1] }))
  it('reads JSON surrounded by prose', () => expect(extractJson('Sure. {"a": 2} Hope that helps')).toEqual({ a: 2 }))
  it('returns null on garbage', () => expect(extractJson('no json here')).toBeNull())
})

describe('systemPrompt', () => {
  it('says external search is unavailable when it is off', () => {
    const p = systemPrompt({ externalSearch: false, scope: 'investigation' })
    expect(p).toContain('do NOT have web search')
    expect(p).not.toContain('may use web search')
  })
  it('requires citations and forbids invention', () => {
    const p = systemPrompt({ externalSearch: false, scope: 'sources' })
    expect(p).toContain('Never invent a marker')
    expect(p).toContain('copy the words exactly')
  })
})

describe('suggestable finding kinds', () => {
  it('never lets Claude propose a verified fact', () => {
    expect(SUGGESTABLE_KINDS).not.toContain('verified_fact')
  })
})

describe('URL safety', () => {
  it('blocks loopback, private, link-local and internal hosts', () => {
    for (const h of ['localhost', '127.0.0.1', '10.0.0.5', '192.168.1.1', '172.16.0.1', '172.31.255.255', '169.254.169.254', '0.0.0.0', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', 'intranet', 'db.internal', 'printer.local', 'x.localhost']) {
      expect(isBlockedHost(h), h).toBe(true)
    }
  })
  it('allows ordinary public hosts', () => {
    for (const h of ['example.com', 'www.gov.za', '8.8.8.8', '172.32.0.1', '2606:4700::1111']) expect(isBlockedHost(h), h).toBe(false)
  })
  it('rejects bad schemes, credentials and private targets', () => {
    expect(parsePublicUrl('ftp://example.com').ok).toBe(false)
    expect(parsePublicUrl('https://user:pw@example.com').ok).toBe(false)
    expect(parsePublicUrl('http://169.254.169.254/latest/meta-data').ok).toBe(false)
    expect(parsePublicUrl('not a url').ok).toBe(false)
    expect(parsePublicUrl(' https://example.com/report ').ok).toBe(true)
  })
})

describe('extractPageMeta', () => {
  const html = `<html><head><title>Fallback &amp; title</title>
    <meta property="og:title" content="Audit finds late payments">
    <meta property="og:site_name" content="Daily Example">
    <meta name="author" content="A. Reporter">
    <meta property="article:published_time" content="2024-03-12T08:00:00Z">
    <meta property="og:description" content="Payments were late &amp; incomplete.">
    <script>var x = "ignore me";</script></head>
    <body><nav>Menu</nav><article><h1>Audit finds late payments</h1><p>The department paid late.</p><p>Second paragraph.</p></article></body></html>`
  const m = extractPageMeta(html, new URL('https://www.example.com/a'))

  it('reads title, publisher, author, date and description', () => {
    expect(m.title).toBe('Audit finds late payments')
    expect(m.publisher).toBe('Daily Example')
    expect(m.author).toBe('A. Reporter')
    expect(m.publishedAt).toBe('2024-03-12')
    expect(m.description).toBe('Payments were late & incomplete.')
  })
  it('extracts readable text without scripts or navigation', () => {
    expect(m.text).toContain('The department paid late.')
    expect(m.text).not.toContain('ignore me')
    expect(m.text).not.toContain('Menu')
  })
  it('falls back to the hostname for the publisher and the <title> for the title', () => {
    const bare = extractPageMeta('<title>Only a title</title><p>x</p>', new URL('https://www.gov.za/x'))
    expect(bare.title).toBe('Only a title')
    expect(bare.publisher).toBe('gov.za')
  })
})
