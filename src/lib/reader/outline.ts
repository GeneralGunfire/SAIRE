import type { DocNode } from '@/lib/notes/doc'
import type { PublicRef } from './api'

/** Headings, section addresses and numbered references for a published document. Pure, so it can be tested. */

export type Heading = { id: string; level: 2 | 3 | 4; text: string; node: DocNode }

const textOf = (n: DocNode): string => (n.type === 'text' ? (n.text ?? '') : (n.content ?? []).map(textOf).join(''))
export const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60) || 'section'

/** Every heading in order, each with a unique address. Level 1 headings are shown as level 2, because the title is the page's one h1. */
export function outline(doc: DocNode | null | undefined): Heading[] {
  const out: Heading[] = []
  const used = new Set<string>()
  const walk = (n: DocNode) => {
    if (n.type === 'heading') {
      const text = textOf(n).trim()
      if (text) {
        const base = slugify(text)
        let id = base
        let k = 2
        while (used.has(id)) id = `${base}-${k++}`
        used.add(id)
        const lvl = Number(n.attrs?.level ?? 2)
        out.push({ id, level: Math.min(4, Math.max(2, lvl)) as 2 | 3 | 4, text, node: n })
      }
    }
    n.content?.forEach(walk)
  }
  if (doc) walk(doc)
  return out
}

/** The numbers readers see for sources, in the order each is first cited. Only sources on the public list are numbered. */
export function numberRefs(doc: DocNode | null | undefined, refs: PublicRef[]): { numbers: Map<string, number>; cited: PublicRef[]; other: PublicRef[] } {
  const byId = new Map(refs.map(r => [r.id, r]))
  const numbers = new Map<string, number>()
  const walk = (n: DocNode) => {
    if (n.type === 'reference' && typeof n.attrs?.id === 'string' && byId.has(n.attrs.id) && !numbers.has(n.attrs.id)) numbers.set(n.attrs.id, numbers.size + 1)
    n.content?.forEach(walk)
  }
  if (doc) walk(doc)
  const cited = [...numbers.keys()].map(id => byId.get(id)!)
  return { numbers, cited, other: refs.filter(r => !numbers.has(r.id)) }
}

const SAFE_URL = /^(https?:|mailto:)/i
export const safeHref = (u: unknown): string | null => (typeof u === 'string' && SAFE_URL.test(u.trim()) ? u.trim() : null)
