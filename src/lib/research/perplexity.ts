import { strFromU8, unzipSync } from 'fflate'

/**
 * Reads a research export from Perplexity (Markdown or Word) into what SAIRE needs: the question, the answer text,
 * and the list of pages it cited. Perplexity writes an AI-generated synthesis, so the result is always treated as a lead
 * to check, never as a primary source.
 */

export type Citation = { n: number; url: string; title: string | null }
export type PerplexityExport = { title: string; question: string | null; body: string; citations: Citation[]; words: number; notes: string[] }

export class PerplexityError extends Error {}

const HEAD = /^\s{0,3}(?:#{1,6}\s*)?(?:\*\*|__)?\s*(citations?|sources?|references?|footnotes?)\s*:?\s*(?:\*\*|__)?\s*:?\s*$/i
const URL_RE = /https?:\/\/[^\s)\]>"']+/i

const clean = (u: string) => u.replace(/[.,;:]+$/, '')

/** One line of a citation list, in any of the shapes Perplexity uses. */
function citationLine(line: string): Citation | null {
  const t = line.trim().replace(/^[-*•]\s+/, '')
  // [1] https://… | [1]: https://… | 1. https://… | 1) https://…
  let m = /^\[?(\d{1,3})\]?[.):]?\s+(?:\[([^\]]*)\]\()?(https?:\/\/[^\s)]+)\)?\s*(.*)$/.exec(t)
  if (m) return { n: Number(m[1]), url: clean(m[3]), title: (m[2] || m[4] || '').trim() || null }
  // [1] Some title – https://…
  m = /^\[?(\d{1,3})\]?[.):]?\s+(.+?)[\s\-–—:]+(https?:\/\/\S+)$/.exec(t)
  if (m) return { n: Number(m[1]), url: clean(m[3]), title: m[2].trim() || null }
  // [1](https://…)
  m = /^\[(\d{1,3})\]\((https?:\/\/[^)\s]+)\)\s*(.*)$/.exec(t)
  if (m) return { n: Number(m[1]), url: clean(m[2]), title: m[3].trim() || null }
  return null
}

/** Splits an export into its answer and its citation list. */
export function parsePerplexity(text: string, filename = ''): PerplexityExport {
  const src = text.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim()
  if (src.length < 40) throw new PerplexityError('That file has almost no text. Export the full thread from Perplexity and try again.')
  const lines = src.split('\n')
  const notes: string[] = []

  // the citation list: the last heading called Citations / Sources / References, then everything after it
  let headAt = -1
  for (let i = lines.length - 1; i >= 0; i--) if (HEAD.test(lines[i])) { headAt = i; break }
  const citations: Citation[] = []
  let bodyLines = lines
  if (headAt >= 0) {
    for (const l of lines.slice(headAt + 1)) { const c = citationLine(l); if (c) citations.push(c) }
    if (citations.length) bodyLines = lines.slice(0, headAt)
    else headAt = -1
  }
  if (headAt < 0) {
    // no heading: a run of citation lines at the very end
    let i = lines.length - 1
    while (i >= 0 && (lines[i].trim() === '' || citationLine(lines[i]))) i--
    const tail = lines.slice(i + 1).map(citationLine).filter((c): c is Citation => !!c)
    if (tail.length >= 2) { citations.push(...tail); bodyLines = lines.slice(0, i + 1) }
  }
  // inline markdown links [1](https://…) also count as citations
  let body = bodyLines.join('\n').trim()
  for (const m of body.matchAll(/\[(\d{1,3})\]\((https?:\/\/[^)\s]+)\)/g)) if (!citations.some(c => c.n === Number(m[1]))) citations.push({ n: Number(m[1]), url: clean(m[2]), title: null })
  body = body.replace(/\[(\d{1,3})\]\(https?:\/\/[^)\s]+\)/g, '[$1]') // keep the marker, drop the link, so the text reads cleanly

  // de-duplicate by number, keep order
  const seen = new Set<number>()
  const unique = citations.filter(c => (seen.has(c.n) ? false : (seen.add(c.n), true))).sort((a, b) => a.n - b.n)
  if (!unique.length) notes.push('No list of cited pages was found in this file. The text is kept, but nothing could be linked to a source.')

  // question and title: first heading, otherwise the first line
  const first = body.split('\n').find(l => l.trim()) ?? ''
  const heading = /^#{1,3}\s+(.+)$/.exec(first.trim())
  const question = heading ? heading[1].replace(/[*_`]/g, '').trim() : null
  const fromName = filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
  const title = (question ?? (fromName || first.replace(/[#*_`]/g, '').trim() || 'Perplexity research')).slice(0, 200)
  if (heading) body = body.split('\n').slice(body.split('\n').indexOf(first) + 1).join('\n').trim() || body

  const used = new Set([...body.matchAll(/\[(\d{1,3})\]/g)].map(m => Number(m[1])))
  const unused = unique.filter(c => !used.has(c.n)).length
  if (unused && used.size) notes.push(`${unused} cited page${unused === 1 ? ' is' : 's are'} listed but not referred to in the text.`)
  if (used.size && unique.length && [...used].some(n => !unique.some(c => c.n === n))) notes.push('The text refers to numbered citations that are missing from the list.')

  return { title, question, body, citations: unique, words: body.split(/\s+/).filter(Boolean).length, notes }
}

/* ---------- Word (.docx) ---------- */

const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

/** Turns a .docx into Markdown-like text: headings, list bullets, links and paragraphs are kept. */
export function docxToMarkdown(bytes: Uint8Array): string {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes, { filter: f => /^word\/(document\.xml|_rels\/document\.xml\.rels)$/.test(f.name) })
  } catch {
    throw new PerplexityError('That file is not a valid Word document.')
  }
  const docXml = files['word/document.xml']
  if (!docXml) throw new PerplexityError('That Word file has no text in it.')
  const rels = new Map<string, string>()
  const relXml = files['word/_rels/document.xml.rels']
  if (relXml) for (const m of strFromU8(relXml).matchAll(/<Relationship\b[^>]*>/g)) { const id = /Id="([^"]+)"/.exec(m[0]); const tg = /Target="([^"]+)"/.exec(m[0]); if (id && tg && /hyperlink/i.test(m[0])) rels.set(id[1], decode(tg[1])) }

  const xml = strFromU8(docXml)
  const out: string[] = []
  for (const pm of xml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)) {
    const p = pm[0]
    const style = /<w:pStyle w:val="([^"]+)"/.exec(p)?.[1] ?? ''
    const level = /^Heading(\d)$/i.exec(style)?.[1] ?? (/^Title$/i.test(style) ? '1' : null)
    const list = /<w:numPr>/.test(p) || /^ListParagraph$/i.test(style)
    let text = ''
    const tokens = p.matchAll(/<w:hyperlink\b([^>]*)>([\s\S]*?)<\/w:hyperlink>|<w:r\b[\s\S]*?<\/w:r>/g)
    for (const t of tokens) {
      const runs = t[2] ?? t[0]
      let rt = ''
      for (const r of runs.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g)) rt += r[1] !== undefined ? decode(r[1]) : r[0] === '<w:tab/>' ? '\t' : '\n'
      const bold = /<w:b\/>|<w:b w:val="(?:1|true)"\/>/.test(runs)
      const rid = t[1] ? /r:id="([^"]+)"/.exec(t[1])?.[1] : undefined
      if (rid && rels.has(rid) && rt.trim()) rt = `[${rt}](${rels.get(rid)})`
      else if (bold && rt.trim() && !level) rt = `**${rt.trim()}** `
      text += rt
    }
    text = text.replace(/ {2,}/g, ' ').replace(/\s+\n/g, '\n').trimEnd()
    if (!text.trim()) { out.push(''); continue }
    out.push(level ? `${'#'.repeat(Math.min(6, Number(level)))} ${text.trim()}` : list ? `- ${text.trim()}` : text.trim())
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Reads a File (.md, .markdown, .txt or .docx) as a Perplexity export. */
export async function readPerplexityFile(file: File): Promise<PerplexityExport> {
  if (file.size > 10 * 1024 * 1024) throw new PerplexityError('That file is over 10 MB. A single Perplexity export is much smaller than that.')
  const name = file.name.toLowerCase()
  let text: string
  if (name.endsWith('.docx')) text = docxToMarkdown(new Uint8Array(await file.arrayBuffer()))
  else if (/\.(md|markdown|txt)$/.test(name) || file.type.startsWith('text/')) text = await file.text()
  else throw new PerplexityError('Use a Markdown (.md) or Word (.docx) export.')
  return parsePerplexity(text, file.name)
}

export const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }
export const SOURCE_URL_RE = URL_RE
