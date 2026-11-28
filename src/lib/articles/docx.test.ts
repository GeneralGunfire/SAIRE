import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'

import { docxToMarkdown } from '../research/perplexity'

import { toDocxBytes } from './docx'

const doc = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Why it <matters>' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Paid ' }, { type: 'text', text: 'late', marks: [{ type: 'bold' }] }, { type: 'text', text: ' & often ' }, { type: 'reference', attrs: { kind: 'source', id: 's1', label: 'Treasury' } }, { type: 'text', text: ' see ' }, { type: 'text', text: 'the report', marks: [{ type: 'link', attrs: { href: 'https://a.org/r?x=1&y=2' } }] }] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'First point' }] }] }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Bad link', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] },
  ],
}

describe('toDocxBytes', () => {
  const bytes = toDocxBytes({ title: 'A title', subtitle: 'Sub', summary: 'Short summary', doc, describe: r => `${r.label}, 2024` })
  const files = unzipSync(bytes)
  const xml = strFromU8(files['word/document.xml'])

  it('is a Word package with every required part', () => {
    expect(Object.keys(files).sort()).toEqual(['[Content_Types].xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/document.xml', 'word/styles.xml'])
  })
  it('keeps headings, bold, bullets and escapes text safely', () => {
    expect(xml).toContain('<w:pStyle w:val="Heading2"/>')
    expect(xml).toContain('Why it &lt;matters&gt;')
    expect(xml).toContain('<w:b/>')
    expect(xml).toContain('First point')
    expect(xml).toContain('&amp; often')
  })
  it('numbers references and lists them at the end', () => {
    expect(xml).toContain('[1]')
    expect(xml).toContain('Treasury, 2024')
  })
  it('links only to web addresses, and escapes them', () => {
    const rels = strFromU8(files['word/_rels/document.xml.rels'])
    expect(rels).toContain('Target="https://a.org/r?x=1&amp;y=2"')
    expect(rels).not.toContain('javascript')
  })
  it('reads back through the importer as the same words', () => {
    const md = docxToMarkdown(bytes)
    expect(md).toContain('A title')
    expect(md).toContain('First point')
    expect(md).toContain('Why it <matters>')
  })
})
