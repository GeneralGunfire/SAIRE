import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'

import { docxToMarkdown, hostOf, parsePerplexity, PerplexityError } from './perplexity'

const MD = `# How late are municipal payments in South Africa?

Municipalities paid suppliers late in most provinces [1]. The Auditor-General reports the problem is worst in Free State [2][3].

- Payment terms are 30 days under the MFMA [1]

Citations:
[1] https://www.treasury.gov.za/mfma-payments
[2] https://www.agsa.co.za/reports/mfma-2023.pdf
[3] https://example.org/news/free-state
`

describe('parsePerplexity', () => {
  it('finds the question, the answer and the cited pages', () => {
    const r = parsePerplexity(MD, 'export.md')
    expect(r.question).toBe('How late are municipal payments in South Africa?')
    expect(r.title).toBe('How late are municipal payments in South Africa?')
    expect(r.citations.map(c => c.n)).toEqual([1, 2, 3])
    expect(r.citations[1].url).toBe('https://www.agsa.co.za/reports/mfma-2023.pdf')
    expect(r.body).toContain('Municipalities paid suppliers late')
    expect(r.body).not.toContain('Citations:')
    expect(r.body).not.toContain('https://www.treasury')
    expect(r.notes).toEqual([])
  })
  it('reads the other shapes of citation list', () => {
    const a = parsePerplexity('# Q\n\nAnswer text that is long enough to count as an export [1].\n\n## Sources\n1. [Treasury page](https://t.gov.za/x)\n2. https://b.org/y.', 'x.md')
    expect(a.citations).toEqual([{ n: 1, url: 'https://t.gov.za/x', title: 'Treasury page' }, { n: 2, url: 'https://b.org/y', title: null }])
    const b = parsePerplexity('Answer text that is long enough to count as an export [1][2]\n\n[1]: https://a.org/1\n[2]: https://a.org/2', 'x.md')
    expect(b.citations).toHaveLength(2)
    expect(b.body).not.toContain('a.org')
  })
  it('turns inline citation links into plain markers and still records them', () => {
    const r = parsePerplexity('# Q\n\nThe figure is 12% [1](https://a.org/report) according to the report, and it has risen.', 'x.md')
    expect(r.body).toContain('12% [1] according')
    expect(r.citations).toEqual([{ n: 1, url: 'https://a.org/report', title: null }])
  })
  it('says so when there is no citation list, and flags mismatches', () => {
    expect(parsePerplexity('# Q\n\nA long enough answer with no list of pages at the end of it at all.', 'x.md').notes[0]).toContain('No list of cited pages')
    const r = parsePerplexity('# Q\n\nSee [4] for this and [1] for that, in a long enough answer.\n\nSources:\n[1] https://a.org/1\n[2] https://a.org/2', 'x.md')
    expect(r.notes.join(' ')).toContain('missing from the list')
    expect(r.notes.join(' ')).toContain('not referred to')
  })
  it('refuses nearly empty files and takes a title from the file name when there is no heading', () => {
    expect(() => parsePerplexity('hi', 'a.md')).toThrow(PerplexityError)
    expect(parsePerplexity('Just an answer that has no heading, but is long enough to be kept as text.', 'water_supply-notes.md').title).toBe('water supply notes')
  })
  it('hostOf shortens addresses', () => expect(hostOf('https://www.agsa.co.za/x/y')).toBe('agsa.co.za'))
})

const docx = (body: string, rels = '') => zipSync({
  'word/document.xml': strToU8(`<?xml version="1.0"?><w:document xmlns:w="w" xmlns:r="r"><w:body>${body}</w:body></w:document>`),
  'word/_rels/document.xml.rels': strToU8(`<?xml version="1.0"?><Relationships>${rels}</Relationships>`),
})

describe('docxToMarkdown', () => {
  it('keeps headings, bullets, bold, hyperlinks and paragraphs', () => {
    const bytes = docx(
      '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Why late?</w:t></w:r></w:p>' +
      '<w:p><w:r><w:t xml:space="preserve">Paid late </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>often</w:t></w:r><w:r><w:t> [1] &amp; more</w:t></w:r></w:p>' +
      '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:t>First point</w:t></w:r></w:p>' +
      '<w:p><w:hyperlink r:id="rId5"><w:r><w:t>Treasury</w:t></w:r></w:hyperlink></w:p>',
      '<Relationship Id="rId5" Type="http://x/hyperlink" Target="https://treasury.gov.za/a" TargetMode="External"/>',
    )
    const md = docxToMarkdown(bytes)
    expect(md).toContain('# Why late?')
    expect(md).toContain('Paid late **often** [1] & more')
    expect(md).toContain('- First point')
    expect(md).toContain('[Treasury](https://treasury.gov.za/a)')
  })
  it('rejects something that is not a Word file', () => {
    expect(() => docxToMarkdown(new Uint8Array([1, 2, 3]))).toThrow(PerplexityError)
    expect(() => docxToMarkdown(zipSync({ 'other.txt': strToU8('x') }))).toThrow('no text')
  })
  it('a Word export parses like a Markdown one', () => {
    const bytes = docx(
      '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>The question?</w:t></w:r></w:p><w:p><w:r><w:t>An answer long enough to count as an export, citing [1].</w:t></w:r></w:p><w:p><w:r><w:t>Citations:</w:t></w:r></w:p><w:p><w:r><w:t>[1] https://a.org/x</w:t></w:r></w:p>',
    )
    const r = parsePerplexity(docxToMarkdown(bytes), 'a.docx')
    expect(r.question).toBe('The question?')
    expect(r.citations).toEqual([{ n: 1, url: 'https://a.org/x', title: null }])
  })
})
