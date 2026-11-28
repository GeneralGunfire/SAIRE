import { describe, expect, it } from 'vitest'

import type { DocNode } from '../notes/doc'

import { fileSafe, toHtml, toMarkdown } from './export'
import { canMove, publishChecklist, type ReviewRow } from './workflow'

const doc: DocNode = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'What happened' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Payments were ' }, { type: 'text', text: 'late', marks: [{ type: 'bold' }] }, { type: 'text', text: ' ' }, { type: 'reference', attrs: { kind: 'source', id: 's1', label: 'Audit' } }, { type: 'text', text: ' and ' }, { type: 'reference', attrs: { kind: 'dataset', id: 'd1', label: 'Ledger' } }, { type: 'text', text: ' ' }, { type: 'reference', attrs: { kind: 'source', id: 's1', label: 'Audit' } }] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one <b>' }] }] }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'see this', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }, { type: 'text', text: ' and ' }, { type: 'text', text: 'that', marks: [{ type: 'link', attrs: { href: 'https://example.org/x' } }] }] },
  ],
}
const describe_ = (r: { label: string }) => `${r.label}, described`

describe('workflow', () => {
  it('only allows sensible moves; review decisions and publishing have their own actions', () => {
    expect(canMove('drafting', 'review')).toBe(true)
    expect(canMove('idea', 'review')).toBe(false)
    expect(canMove('review', 'approved')).toBe(false)
    expect(canMove('approved', 'published')).toBe(false)
    expect(canMove('published', 'revision')).toBe(true)
  })
})

describe('publishChecklist', () => {
  const art = { title: 'T', summary: 'S', body: 'Final text.', status: 'approved' }
  const approved: ReviewRow = { id: 'r', decision: 'approved', reviewer: 'u2', version_id: 'v1', created_by: 'u2', created_at: '2026-01-02T00:00:00Z' }
  const versions = [{ id: 'v1', body: 'Final text.', created_at: '2026-01-02T00:00:00Z' }]
  it('passes a clean approved article', () => {
    const c = publishChecklist(art, [{ status: 'supported', refs: [{}] }], 0, [approved], versions)
    expect(c).toEqual({ ok: true, blockers: [], warnings: [] })
  })
  it('blocks when the text changed after approval', () => {
    const c = publishChecklist({ ...art, body: 'Edited after approval.' }, [{ status: 'supported', refs: [{}] }], 0, [approved], versions)
    expect(c.ok).toBe(false)
    expect(c.blockers.join(' ')).toContain('changed since it was approved')
  })
  it('blocks an unapproved article, and claims that are unsupported or disputed', () => {
    const c = publishChecklist({ ...art, status: 'review' }, [{ status: 'unsupported', refs: [] }, { status: 'disputed', refs: [] }], 0, [], [])
    expect(c.blockers).toEqual(['The article has not been approved by a reviewer.', '2 claims are marked not supported or disputed.'])
  })
  it('warns, but does not block, about unchecked claims, bare "supported", open comments and a missing summary', () => {
    const c = publishChecklist({ ...art, summary: '' }, [{ status: 'unchecked', refs: [] }, { status: 'supported', refs: [] }, { status: 'partly', refs: [{}] }], 2, [approved], versions)
    expect(c.ok).toBe(true)
    expect(c.warnings).toEqual(['1 claim has not been checked.', '1 claim is only partly supported.', '1 claim is marked supported but list no evidence.', '2 comments are still unresolved.', 'It has no summary.'])
  })
  it('says plainly when no claims were listed', () => {
    expect(publishChecklist(art, [], 0, [approved], versions).warnings[0]).toContain('No factual claims')
  })
})

describe('export', () => {
  it('markdown numbers references by first appearance, reuses the number, and lists them', () => {
    const md = toMarkdown({ title: 'Late payments', subtitle: 'A look', summary: 'Short.', doc, describe: describe_ })
    expect(md).toContain('# Late payments')
    expect(md).toContain('## What happened')
    expect(md).toContain('Payments were **late** [1] and [2] [1]')
    expect(md).toContain('1. Audit, described\n2. Ledger, described')
    expect(md).toContain('- one \\<b>')
  })
  it('refuses a javascript: link in both formats and keeps a real one', () => {
    const md = toMarkdown({ title: 'x', doc, describe: describe_ })
    expect(md).not.toContain('javascript:')
    expect(md).toContain('[that](https://example.org/x)')
    const html = toHtml({ title: 'x', doc, describe: describe_ })
    expect(html).not.toContain('javascript:')
    expect(html).toContain('<a href="https://example.org/x"')
  })
  it('html escapes text, links citations to the list and is a whole page', () => {
    const html = toHtml({ title: 'A <b> title', doc, describe: describe_ })
    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).toContain('A &lt;b&gt; title')
    expect(html).toContain('<li><p>one &lt;b&gt;</p></li>')
    expect(html).toContain('<sup><a href="#ref-1">[1]</a></sup>')
    expect(html).toContain('<li id="ref-2">Ledger, described</li>')
  })
  it('makes a safe file name', () => {
    expect(fileSafe('Eskom: R10bn / "spend"?')).toBe('Eskom-R10bn-spend')
    expect(fileSafe('???')).toBe('article')
  })
})

import { diffParagraphs, diffSummary } from './diff'

describe('diffParagraphs', () => {
  it('marks added and removed paragraphs and keeps unchanged ones', () => {
    const d = diffParagraphs('One.\n\nTwo.\n\nThree.', 'One.\n\nTwo changed.\n\nThree.\n\nFour.')
    expect(d).toEqual([
      { kind: 'same', text: 'One.' },
      { kind: 'removed', text: 'Two.' },
      { kind: 'added', text: 'Two changed.' },
      { kind: 'same', text: 'Three.' },
      { kind: 'added', text: 'Four.' },
    ])
    expect(diffSummary(d)).toEqual({ added: 2, removed: 1 })
  })
  it('handles empty sides', () => {
    expect(diffParagraphs('', 'A.')).toEqual([{ kind: 'added', text: 'A.' }])
    expect(diffParagraphs('A.', '')).toEqual([{ kind: 'removed', text: 'A.' }])
    expect(diffParagraphs('A.', 'A.').every(x => x.kind === 'same')).toBe(true)
  })
})
