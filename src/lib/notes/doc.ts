/**
 * Helpers for the rich-text document used by notes and articles. The editor stores its document as JSON; a plain-text
 * copy is kept beside it for searching, for Claude, and for anything that cannot show formatting.
 */

export type RefKind = 'source' | 'dataset' | 'analysis' | 'finding' | 'question' | 'note'
export type Ref = { kind: RefKind; id: string; label: string }

export type DocNode = {
  type: string
  attrs?: Record<string, unknown>
  content?: DocNode[]
  text?: string
  marks?: { type: string; attrs?: Record<string, unknown> }[]
}

export const emptyDoc = (): DocNode => ({ type: 'doc', content: [{ type: 'paragraph' }] })

/** Plain text in, a document of paragraphs out (blank lines separate paragraphs; single line breaks are kept). */
export function textToDoc(text: string): DocNode {
  const paras = text.replace(/\r\n/g, '\n').split(/\n{2,}/).map(p => p.trim()).filter(Boolean)
  if (!paras.length) return emptyDoc()
  return {
    type: 'doc',
    content: paras.map(p => {
      const parts = p.split('\n')
      const content: DocNode[] = []
      parts.forEach((line, i) => {
        if (i > 0) content.push({ type: 'hardBreak' })
        if (line) content.push({ type: 'text', text: line })
      })
      return { type: 'paragraph', content }
    }),
  }
}

const isRef = (n: DocNode) => n.type === 'reference' && typeof n.attrs?.id === 'string' && typeof n.attrs?.kind === 'string'

function inline(n: DocNode): string {
  if (n.type === 'text') return n.text ?? ''
  if (n.type === 'hardBreak') return '\n'
  if (isRef(n)) return `[${String(n.attrs?.label ?? 'reference')}]`
  return (n.content ?? []).map(inline).join('')
}

function block(n: DocNode, prefix = ''): string[] {
  switch (n.type) {
    case 'bulletList': return (n.content ?? []).flatMap(li => block(li, '- '))
    case 'orderedList': return (n.content ?? []).flatMap((li, i) => block(li, `${i + 1}. `))
    case 'listItem': {
      const parts = (n.content ?? []).flatMap(c => block(c))
      return parts.length ? [prefix + parts[0], ...parts.slice(1).map(p => '  ' + p)] : []
    }
    case 'blockquote': return (n.content ?? []).flatMap(c => block(c)).map(l => `> ${l}`)
    case 'heading': return [`${'#'.repeat(Math.min(6, Number(n.attrs?.level ?? 2)))} ${inline(n)}`]
    case 'horizontalRule': return ['---']
    case 'codeBlock': return [inline(n)]
    case 'paragraph': return [inline(n)]
    default: return n.content ? n.content.flatMap(c => block(c)) : [inline(n)]
  }
}

/** The text of a document, with lists, headings and quotes marked in plain characters, and references as [Label]. */
export function docToText(doc: DocNode | null | undefined): string {
  if (!doc) return ''
  const lines = (doc.content ?? []).flatMap(n => [block(n).join('\n')])
  return lines.join('\n\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Every reference (source, dataset, analysis, finding...) the document cites, once each, in order. */
export function docRefs(doc: DocNode | null | undefined): Ref[] {
  const out: Ref[] = []
  const walk = (n: DocNode) => {
    if (isRef(n) && !out.some(r => r.kind === n.attrs!.kind && r.id === n.attrs!.id)) out.push({ kind: n.attrs!.kind as RefKind, id: String(n.attrs!.id), label: String(n.attrs!.label ?? '') })
    n.content?.forEach(walk)
  }
  if (doc) walk(doc)
  return out
}

export const wordCount = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0)

/** True when the document holds nothing a reader would see. */
export const isEmptyDoc = (doc: DocNode | null | undefined) => !doc || (docToText(doc) === '' && docRefs(doc).length === 0)

export const REF_KINDS: { kind: RefKind; label: string; path: (id: string) => string }[] = [
  { kind: 'source', label: 'Source', path: id => `/team/repository/${id}` },
  { kind: 'dataset', label: 'Dataset', path: id => `/team/data/${id}` },
  { kind: 'analysis', label: 'Analysis', path: id => `/team/data/analyses/${id}` },
  { kind: 'finding', label: 'Finding', path: () => '/team/investigations' },
  { kind: 'question', label: 'Question', path: () => '/team/investigations' },
  { kind: 'note', label: 'Note', path: id => `/team/analysis/${id}` },
]
export const refKindLabel = (k: string) => REF_KINDS.find(r => r.kind === k)?.label ?? k
