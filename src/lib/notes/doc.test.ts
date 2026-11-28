import { describe, expect, it } from 'vitest'

import { docRefs, docToText, emptyDoc, isEmptyDoc, textToDoc, wordCount, type DocNode } from './doc'

const doc: DocNode = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Findings' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Payments were late ' }, { type: 'reference', attrs: { kind: 'source', id: 'a1', label: 'Audit report' } }, { type: 'text', text: '.' }] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }, { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'two' }] }] }] },
    { type: 'orderedList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'first' }] }] }] },
    { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'quoted' }] }] },
    { type: 'paragraph', content: [{ type: 'reference', attrs: { kind: 'source', id: 'a1', label: 'Audit report' } }, { type: 'reference', attrs: { kind: 'dataset', id: 'd1', label: 'Payments' } }] },
  ],
}

describe('docToText', () => {
  it('keeps structure in plain characters and writes references as [Label]', () => {
    expect(docToText(doc)).toBe('## Findings\n\nPayments were late [Audit report].\n\n- one\n- two\n\n1. first\n\n> quoted\n\n[Audit report][Payments]')
  })
  it('handles nothing', () => {
    expect(docToText(null)).toBe('')
    expect(docToText(emptyDoc())).toBe('')
  })
})

describe('docRefs', () => {
  it('lists each reference once, in order, with its kind', () => {
    expect(docRefs(doc)).toEqual([{ kind: 'source', id: 'a1', label: 'Audit report' }, { kind: 'dataset', id: 'd1', label: 'Payments' }])
  })
  it('ignores a reference node with no id', () => {
    expect(docRefs({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'reference', attrs: { kind: 'source' } }] }] })).toEqual([])
  })
})

describe('textToDoc', () => {
  it('turns plain text into paragraphs and keeps single line breaks', () => {
    const d = textToDoc('One\nlines\n\nTwo')
    expect(d.content).toHaveLength(2)
    expect(docToText(d)).toBe('One\nlines\n\nTwo')
  })
  it('round-trips an old plain note', () => {
    const old = 'Checked the ledger.\n\nNothing matches the invoice.'
    expect(docToText(textToDoc(old))).toBe(old)
  })
  it('gives an empty document for empty text', () => {
    expect(isEmptyDoc(textToDoc('  \n '))).toBe(true)
  })
})

describe('isEmptyDoc / wordCount', () => {
  it('a document with only a reference is not empty', () => {
    expect(isEmptyDoc({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'reference', attrs: { kind: 'source', id: 'x', label: 'X' } }] }] })).toBe(false)
  })
  it('counts words', () => {
    expect(wordCount('  a bb  ccc ')).toBe(3)
    expect(wordCount('')).toBe(0)
  })
})
