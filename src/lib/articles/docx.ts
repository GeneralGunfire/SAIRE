import { strToU8, zipSync } from 'fflate'

import type { DocNode, Ref } from '../notes/doc'

import type { ExportInput } from './export'

/**
 * Builds a Word (.docx) file from an article, in the browser. Headings, paragraphs, bold, italic, underline, strike,
 * links, lists, quotes and code are kept; references become numbered citations with a References list at the end.
 * A .docx is a zip of small XML files, so no outside library is needed beyond the zip writer.
 */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const safeHref = (h: unknown) => (typeof h === 'string' && /^https?:\/\//i.test(h) ? h : null)

type Ctx = { order: Ref[]; links: string[] }
const refNo = (c: Ctx, r: Ref) => { let i = c.order.findIndex(x => x.kind === r.kind && x.id === r.id); if (i < 0) { c.order.push(r); i = c.order.length - 1 } return i + 1 }

const run = (text: string, p: { b?: boolean; i?: boolean; u?: boolean; s?: boolean; code?: boolean; sup?: boolean; link?: boolean }) => {
  const rpr = `${p.link ? '<w:rStyle w:val="Hyperlink"/>' : ''}${p.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>' : ''}${p.b ? '<w:b/>' : ''}${p.i ? '<w:i/>' : ''}${p.s ? '<w:strike/>' : ''}${p.u ? '<w:u w:val="single"/>' : ''}${p.sup ? '<w:vertAlign w:val="superscript"/>' : ''}`
  return `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`
}

function inline(n: DocNode, c: Ctx): string {
  if (n.type === 'hardBreak') return '<w:r><w:br/></w:r>'
  if (n.type === 'reference' && typeof n.attrs?.id === 'string') return run(`[${refNo(c, { kind: n.attrs.kind as Ref['kind'], id: n.attrs.id, label: String(n.attrs.label ?? '') })}]`, { sup: true })
  if (n.type !== 'text') return (n.content ?? []).map(x => inline(x, c)).join('')
  const m = n.marks ?? []
  const href = safeHref(m.find(x => x.type === 'link')?.attrs?.href)
  const r = run(n.text ?? '', { b: m.some(x => x.type === 'bold'), i: m.some(x => x.type === 'italic'), u: m.some(x => x.type === 'underline'), s: m.some(x => x.type === 'strike'), code: m.some(x => x.type === 'code'), link: !!href })
  if (!href) return r
  c.links.push(href)
  return `<w:hyperlink r:id="rIdL${c.links.length}">${r}</w:hyperlink>`
}

const para = (style: string | null, body: string, extra = '') => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${extra}</w:pPr>${body}</w:p>`

function block(n: DocNode, c: Ctx, o: { bullet?: string; depth?: number; quote?: boolean } = {}): string[] {
  const depth = o.depth ?? 0
  switch (n.type) {
    case 'heading': return [para(`Heading${Math.min(3, Math.max(1, Number(n.attrs?.level ?? 2)))}`, inline(n, c))]
    case 'paragraph': {
      const body = inline(n, c)
      if (o.bullet) return [para('ListParagraph', run(`${o.bullet}\t`, {}) + body, `<w:ind w:left="${720 + depth * 360}" w:hanging="360"/>`)]
      return [para(o.quote ? 'Quote' : null, body)]
    }
    case 'bulletList': return (n.content ?? []).flatMap(li => block(li, c, { bullet: '•', depth }))
    case 'orderedList': return (n.content ?? []).flatMap((li, i) => block(li, c, { bullet: `${i + 1}.`, depth }))
    case 'listItem': return (n.content ?? []).flatMap((x, k) => (x.type === 'bulletList' || x.type === 'orderedList' ? block(x, c, { depth: depth + 1 }) : block(x, c, k === 0 ? o : { ...o, bullet: undefined })))
    case 'blockquote': return (n.content ?? []).flatMap(x => block(x, c, { quote: true }))
    case 'horizontalRule': return [para(null, '', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr>')]
    case 'codeBlock': return (n.content ?? []).map(x => x.text ?? '').join('').split('\n').map(l => para('Code', run(l, { code: true })))
    default: return (n.content ?? []).flatMap(x => block(x, c, o))
  }
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="en-ZA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="52"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:rPr><w:color w:val="555555"/><w:sz w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="300" w:after="100"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="567"/></w:pPr><w:rPr><w:i/><w:color w:val="444444"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60"/><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="20"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="1D4ED8"/><w:u w:val="single"/></w:rPr></w:style>
</w:styles>`

export function toDocxBytes(i: ExportInput): Uint8Array {
  const c: Ctx = { order: [], links: [] }
  const body: string[] = [para('Title', run(i.title || 'Untitled', {}))]
  if (i.subtitle) body.push(para('Subtitle', run(i.subtitle, {})))
  if (i.summary) body.push(para('Quote', run(i.summary.replace(/\s*\n+\s*/g, ' '), {})))
  for (const b of i.doc?.content ?? []) body.push(...block(b, c))
  if (c.order.length) {
    body.push(para('Heading2', run('References', {})))
    c.order.forEach((r, k) => body.push(para(null, run(`[${k + 1}] ${i.describe(r)}`, {}))))
  }
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${ns}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${c.links.map((h, k) => `<Relationship Id="rIdL${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(h)}" TargetMode="External"/>`).join('')}</Relationships>`
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml': strToU8(doc),
    'word/styles.xml': strToU8(STYLES),
    'word/_rels/document.xml.rels': strToU8(rels),
  })
}
