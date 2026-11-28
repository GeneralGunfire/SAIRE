import type { DocNode, Ref } from '../notes/doc'

/**
 * Turns an article into Markdown or HTML for use elsewhere. References become numbered citations in the order they first
 * appear, with a References list at the end that the caller fills in with whatever it knows about each one.
 */

export type ExportInput = {
  title: string
  subtitle?: string | null
  summary?: string | null
  doc: DocNode | null
  /** a line describing a reference: title, publisher, date and web address where known */
  describe: (r: Ref) => string
  status?: string
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const safeHref = (h: unknown) => (typeof h === 'string' && /^https?:\/\//i.test(h) ? h : null)

function numbering() {
  const order: Ref[] = []
  return {
    order,
    n(r: Ref) {
      let i = order.findIndex(x => x.kind === r.kind && x.id === r.id)
      if (i < 0) { order.push(r); i = order.length - 1 }
      return i + 1
    },
  }
}

function mdInline(n: DocNode, num: ReturnType<typeof numbering>): string {
  if (n.type === 'hardBreak') return '  \n'
  if (n.type === 'reference' && typeof n.attrs?.id === 'string') return `[${num.n({ kind: n.attrs.kind as Ref['kind'], id: n.attrs.id, label: String(n.attrs.label ?? '') })}]`
  if (n.type !== 'text') return (n.content ?? []).map(c => mdInline(c, num)).join('')
  let t = (n.text ?? '').replace(/([\\*_`<])/g, '\\$1')
  for (const m of n.marks ?? []) {
    if (m.type === 'bold') t = `**${t}**`
    else if (m.type === 'italic') t = `*${t}*`
    else if (m.type === 'code') t = `\`${n.text}\``
    else if (m.type === 'link' && safeHref(m.attrs?.href)) t = `[${t}](${m.attrs!.href})`
  }
  return t
}

function mdBlock(n: DocNode, num: ReturnType<typeof numbering>, prefix = ''): string[] {
  switch (n.type) {
    case 'heading': return [`${'#'.repeat(Math.min(6, Number(n.attrs?.level ?? 2)))} ${mdInline(n, num)}`]
    case 'paragraph': return [mdInline(n, num)]
    case 'bulletList': return (n.content ?? []).flatMap(li => mdBlock(li, num, '- '))
    case 'orderedList': return (n.content ?? []).flatMap((li, i) => mdBlock(li, num, `${i + 1}. `))
    case 'listItem': { const p = (n.content ?? []).flatMap(c => mdBlock(c, num)); return p.length ? [prefix + p[0], ...p.slice(1).map(x => '   ' + x)] : [] }
    case 'blockquote': return (n.content ?? []).flatMap(c => mdBlock(c, num)).map(l => `> ${l}`)
    case 'horizontalRule': return ['---']
    case 'codeBlock': return ['```', (n.content ?? []).map(c => c.text ?? '').join(''), '```']
    default: return (n.content ?? []).flatMap(c => mdBlock(c, num))
  }
}

export function toMarkdown(i: ExportInput): string {
  const num = numbering()
  const body = (i.doc?.content ?? []).map(b => mdBlock(b, num).join('\n')).join('\n\n')
  const refs = num.order.length ? `\n\n## References\n\n${num.order.map((r, k) => `${k + 1}. ${i.describe(r)}`).join('\n')}` : ''
  return `# ${i.title || 'Untitled'}\n${i.subtitle ? `\n*${i.subtitle}*\n` : ''}${i.summary ? `\n> ${i.summary.replace(/\n+/g, ' ')}\n` : ''}\n${body}${refs}\n`
}

function htmlInline(n: DocNode, num: ReturnType<typeof numbering>): string {
  if (n.type === 'hardBreak') return '<br>'
  if (n.type === 'reference' && typeof n.attrs?.id === 'string') { const k = num.n({ kind: n.attrs.kind as Ref['kind'], id: n.attrs.id, label: String(n.attrs.label ?? '') }); return `<sup><a href="#ref-${k}">[${k}]</a></sup>` }
  if (n.type !== 'text') return (n.content ?? []).map(c => htmlInline(c, num)).join('')
  let t = esc(n.text ?? '')
  for (const m of n.marks ?? []) {
    if (m.type === 'bold') t = `<strong>${t}</strong>`
    else if (m.type === 'italic') t = `<em>${t}</em>`
    else if (m.type === 'underline') t = `<u>${t}</u>`
    else if (m.type === 'highlight') t = `<mark>${t}</mark>`
    else if (m.type === 'code') t = `<code>${t}</code>`
    else if (m.type === 'link') { const h = safeHref(m.attrs?.href); if (h) t = `<a href="${esc(h)}" rel="noopener noreferrer">${t}</a>` }
  }
  return t
}

function htmlBlock(n: DocNode, num: ReturnType<typeof numbering>): string {
  const kids = () => (n.content ?? []).map(c => htmlBlock(c, num)).join('')
  switch (n.type) {
    case 'heading': { const l = Math.min(6, Math.max(2, Number(n.attrs?.level ?? 2))); return `<h${l}>${htmlInline(n, num)}</h${l}>` }
    case 'paragraph': return `<p>${htmlInline(n, num)}</p>`
    case 'bulletList': return `<ul>${kids()}</ul>`
    case 'orderedList': return `<ol>${kids()}</ol>`
    case 'listItem': return `<li>${kids()}</li>`
    case 'blockquote': return `<blockquote>${kids()}</blockquote>`
    case 'horizontalRule': return '<hr>'
    case 'codeBlock': return `<pre><code>${esc((n.content ?? []).map(c => c.text ?? '').join(''))}</code></pre>`
    default: return kids()
  }
}

/** A complete, self-contained HTML page (also what "Print or save as PDF" shows). */
export function toHtml(i: ExportInput): string {
  const num = numbering()
  const body = (i.doc?.content ?? []).map(b => htmlBlock(b, num)).join('\n')
  const refs = num.order.length ? `<h2>References</h2><ol>${num.order.map((r, k) => `<li id="ref-${k + 1}">${esc(i.describe(r))}</li>`).join('')}</ol>` : ''
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(i.title || 'Untitled')}</title><style>body{font-family:Inter,system-ui,sans-serif;max-width:42rem;margin:3rem auto;padding:0 1rem;line-height:1.7;color:#1d1c1a}h1{font-size:2rem;letter-spacing:-.02em;line-height:1.2;margin-bottom:.25rem}.sub{color:#5b5850;font-size:1.1rem;margin-top:0}.sum{border-left:3px solid #d9d4c8;padding-left:1rem;color:#5b5850}blockquote{border-left:3px solid #d9d4c8;margin-left:0;padding-left:1rem;color:#5b5850}mark{background:#dbeafe}pre{background:#f1eee6;padding:.75rem;overflow:auto}code{background:#f1eee6;padding:.1rem .3rem}ol li{margin:.3rem 0}</style></head><body><h1>${esc(i.title || 'Untitled')}</h1>${i.subtitle ? `<p class="sub">${esc(i.subtitle)}</p>` : ''}${i.summary ? `<p class="sum">${esc(i.summary)}</p>` : ''}${body}${refs}</body></html>`
}

export const fileSafe = (s: string) => (s.normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'article')
