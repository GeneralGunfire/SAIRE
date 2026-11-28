import { Fragment, type ReactNode } from 'react'

import type { DocNode } from '@/lib/notes/doc'
import { safeHref, type Heading } from '@/lib/reader/outline'

/** Draws a published document. Only the kinds of content an article can hold are drawn; anything else is skipped. */

type Ctx = { ids: Map<DocNode, string>; numbers: Map<string, number> }

async function copySection(id: string) {
  const url = `${window.location.origin}${window.location.pathname}#${id}`
  window.history.replaceState(null, '', `#${id}`)
  try { await navigator.clipboard.writeText(url) } catch { /* the address bar now holds the link */ }
}

function marks(node: DocNode, inner: ReactNode): ReactNode {
  let out = inner
  for (const m of node.marks ?? []) {
    if (m.type === 'bold') out = <strong>{out}</strong>
    else if (m.type === 'italic') out = <em>{out}</em>
    else if (m.type === 'underline') out = <u>{out}</u>
    else if (m.type === 'strike') out = <s>{out}</s>
    else if (m.type === 'code') out = <code>{out}</code>
    else if (m.type === 'highlight') out = <mark>{out}</mark>
    else if (m.type === 'subscript') out = <sub>{out}</sub>
    else if (m.type === 'superscript') out = <sup>{out}</sup>
    else if (m.type === 'link') {
      const href = safeHref(m.attrs?.href)
      if (href) out = <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel='noopener noreferrer nofollow'>{out}</a>
    }
  }
  return out
}

function inline(n: DocNode, c: Ctx, key: number): ReactNode {
  if (n.type === 'text') return <Fragment key={key}>{marks(n, n.text ?? '')}</Fragment>
  if (n.type === 'hardBreak') return <br key={key} />
  if (n.type === 'reference') {
    const num = typeof n.attrs?.id === 'string' ? c.numbers.get(n.attrs.id) : undefined
    return num ? <sup key={key} className='r-ref'><a href={`#ref-${num}`} aria-label={`Source ${num}`}>[{num}]</a></sup> : null
  }
  return <Fragment key={key}>{(n.content ?? []).map((x, i) => inline(x, c, i))}</Fragment>
}
const kids = (n: DocNode, c: Ctx) => (n.content ?? []).map((x, i) => block(x, c, i))

function block(n: DocNode, c: Ctx, key: number): ReactNode {
  switch (n.type) {
    case 'paragraph': return (n.content?.length ? <p key={key}>{n.content.map((x, i) => inline(x, c, i))}</p> : null)
    case 'heading': {
      const id = c.ids.get(n)
      const level = Math.min(4, Math.max(2, Number(n.attrs?.level ?? 2)))
      const Tag = `h${level}` as 'h2'
      return <Tag key={key} id={id}>{id ? <a href={`#${id}`} onClick={e => { e.preventDefault(); void copySection(id) }} title='Copy a link to this section' className='!text-inherit !no-underline hover:!underline'>{(n.content ?? []).map((x, i) => inline(x, c, i))}</a> : (n.content ?? []).map((x, i) => inline(x, c, i))}</Tag>
    }
    case 'bulletList': return <ul key={key}>{kids(n, c)}</ul>
    case 'orderedList': return <ol key={key} start={typeof n.attrs?.start === 'number' ? n.attrs.start : undefined}>{kids(n, c)}</ol>
    case 'listItem': return <li key={key}>{(n.content ?? []).map((x, i) => (x.type === 'paragraph' ? <Fragment key={i}>{x.content?.map((y, j) => inline(y, c, j))}</Fragment> : block(x, c, i)))}</li>
    case 'blockquote': return <blockquote key={key}>{kids(n, c)}</blockquote>
    case 'codeBlock': return <pre key={key}><code>{(n.content ?? []).map(x => x.text ?? '').join('')}</code></pre>
    case 'horizontalRule': return <hr key={key} />
    case 'table': return <div key={key} className='overflow-x-auto'><table><tbody>{kids(n, c)}</tbody></table></div>
    case 'tableRow': return <tr key={key}>{kids(n, c)}</tr>
    case 'tableHeader': return <th key={key} scope='col' colSpan={Number(n.attrs?.colspan ?? 1)}>{(n.content ?? []).map((x, i) => (x.type === 'paragraph' ? <Fragment key={i}>{x.content?.map((y, j) => inline(y, c, j))}</Fragment> : block(x, c, i)))}</th>
    case 'tableCell': return <td key={key} colSpan={Number(n.attrs?.colspan ?? 1)}>{(n.content ?? []).map((x, i) => (x.type === 'paragraph' ? <Fragment key={i}>{x.content?.map((y, j) => inline(y, c, j))}</Fragment> : block(x, c, i)))}</td>
    case 'image': {
      const src = typeof n.attrs?.src === 'string' && /^(https:\/\/|\/)/.test(n.attrs.src) ? n.attrs.src : null
      return src ? <figure key={key}><img src={src} alt={String(n.attrs?.alt ?? '')} loading='lazy' className='rounded-xl' />{n.attrs?.title ? <figcaption className='text-r-muted mt-2 text-sm'>{String(n.attrs.title)}</figcaption> : null}</figure> : null
    }
    default: return n.content ? <Fragment key={key}>{kids(n, c)}</Fragment> : null
  }
}

export function DocView({ doc, headings, numbers, hyphens }: { doc: DocNode; headings: Heading[]; numbers: Map<string, number>; hyphens: boolean }) {
  const ids = new Map(headings.map(h => [h.node, h.id]))
  return <div className={`r-prose${hyphens ? ' r-hyphens' : ''}`}>{(doc.content ?? []).map((n, i) => block(n, { ids, numbers }, i))}</div>
}
