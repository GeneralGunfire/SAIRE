import { unzipSync } from 'fflate'

/**
 * A small .xlsx reader. It understands what investigative datasets actually contain: shared and inline strings,
 * numbers, booleans, dates (via the cell's number format), and several sheets. It does not run formulas (it reads the
 * value Excel stored) and ignores charts, macros and styles other than date formats.
 *
 * It is written against the file format rather than a general library so it carries no known file-parsing
 * vulnerabilities, and it refuses oversized or malformed files with a plain message.
 */

export type RawSheet = { name: string; rows: unknown[][]; truncated: boolean }
export class XlsxError extends Error {}

const MAX_UNZIPPED = 250 * 1024 * 1024
const MAX_ROWS = 200_000
const MAX_COLS = 500

const ENT: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" }
const unescapeXml = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&(?:amp|lt|gt|quot|apos);/g, m => ENT[m])
const text = (u8: Uint8Array | undefined) => (u8 ? new TextDecoder('utf-8').decode(u8) : '')

/** "AB12" -> zero-based column index 27 */
export function colIndex(ref: string): number {
  const m = ref.match(/^([A-Z]+)/i)
  if (!m) return -1
  let n = 0
  for (const ch of m[1].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

const BUILTIN_DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58])
const isDateFormat = (code: string) => /[ymdhs]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) && !/^(general|0|#)/i.test(code)

/** Excel serial -> ISO. Excel wrongly treats 1900 as a leap year, which the 25569/1899-12-30 epoch already accounts for. */
export function serialToIso(serial: number, date1904 = false): string | null {
  if (!Number.isFinite(serial)) return null
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)
  const ms = Math.round(serial * 86400000)
  const d = new Date(epoch + ms)
  if (Number.isNaN(d.getTime())) return null
  const iso = d.toISOString()
  return Math.abs(serial % 1) < 1e-9 ? iso.slice(0, 10) : iso.slice(0, 19)
}

function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\b${name}="([^"]*)"`))
  return m ? unescapeXml(m[1]) : undefined
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = []
  for (const si of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
    let s = ''
    for (const t of si[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) s += unescapeXml(t[1])
    out.push(s)
  }
  return out
}

function parseStyles(xml: string): { dateXf: Set<number> } {
  const custom = new Map<number, string>()
  for (const m of xml.matchAll(/<numFmt\b[^>]*>/g)) {
    const id = Number(attr(m[0], 'numFmtId'))
    const code = attr(m[0], 'formatCode')
    if (!Number.isNaN(id) && code !== undefined) custom.set(id, code)
  }
  const dateXf = new Set<number>()
  const block = xml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)
  if (block) {
    let i = 0
    for (const m of block[1].matchAll(/<xf\b[^>]*?\/?>/g)) {
      const id = Number(attr(m[0], 'numFmtId') ?? 0)
      if (BUILTIN_DATE_IDS.has(id) || (custom.has(id) && isDateFormat(custom.get(id)!))) dateXf.add(i)
      i++
    }
  }
  return { dateXf }
}

function parseSheet(xml: string, shared: string[], dateXf: Set<number>, date1904: boolean): { rows: unknown[][]; truncated: boolean } {
  const rows: unknown[][] = []
  let truncated = false
  for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rIdx = Number(attr(rm[1], 'r')) - 1
    if (!Number.isFinite(rIdx) || rIdx < 0) continue
    if (rIdx >= MAX_ROWS) { truncated = true; break }
    const cells: unknown[] = []
    if (rm[2]) {
      for (const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attr(cm[1], 'r') ?? ''
        const ci = colIndex(ref)
        if (ci < 0 || ci >= MAX_COLS) continue
        const t = attr(cm[1], 't')
        const s = attr(cm[1], 's')
        const body = cm[2] ?? ''
        const v = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1]
        let val: unknown = null
        if (t === 's') val = v !== undefined ? (shared[Number(v)] ?? null) : null
        else if (t === 'inlineStr') val = [...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(x => unescapeXml(x[1])).join('')
        else if (t === 'str') val = v !== undefined ? unescapeXml(v) : null
        else if (t === 'b') val = v === '1'
        else if (t === 'e') val = null // an Excel error such as #DIV/0! is a missing value, not text
        else if (t === 'd') val = v ? unescapeXml(v) : null
        else if (v !== undefined && v !== '') {
          const n = Number(v)
          val = Number.isFinite(n) ? (s !== undefined && dateXf.has(Number(s)) ? serialToIso(n, date1904) : n) : unescapeXml(v)
        }
        cells[ci] = val
      }
    }
    rows[rIdx] = cells
  }
  // fill the gaps left by skipped rows, so row numbers line up
  for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = []
  return { rows, truncated }
}

export function readXlsx(bytes: Uint8Array): RawSheet[] {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes, { filter: f => (f.originalSize <= MAX_UNZIPPED && /^(xl\/(workbook|sharedStrings|styles)\.xml|xl\/_rels\/workbook\.xml\.rels|xl\/worksheets\/[^/]+\.xml)$/.test(f.name)) })
  } catch {
    throw new XlsxError('This file could not be opened as an Excel workbook. It may be damaged, or it may not be an .xlsx file (older .xls files are not supported: save it as .xlsx or CSV).')
  }
  const wb = text(files['xl/workbook.xml'])
  if (!wb) throw new XlsxError('This does not look like an Excel workbook (xl/workbook.xml is missing).')
  const rels = text(files['xl/_rels/workbook.xml.rels'])
  const target = new Map<string, string>()
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], 'Id'), t = attr(m[0], 'Target')
    if (id && t) target.set(id, t.startsWith('/') ? t.slice(1) : `xl/${t.replace(/^\.?\//, '')}`)
  }
  const shared = parseSharedStrings(text(files['xl/sharedStrings.xml']))
  const { dateXf } = parseStyles(text(files['xl/styles.xml']))
  const date1904 = /<workbookPr\b[^>]*date1904="(1|true)"/.test(wb)
  const sheets: RawSheet[] = []
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const name = attr(m[0], 'name') ?? `Sheet ${sheets.length + 1}`
    const rid = m[0].match(/r:id="([^"]*)"/)?.[1]
    const path = rid ? target.get(rid) : undefined
    const xml = path ? text(files[path]) : ''
    if (!xml) { sheets.push({ name, rows: [], truncated: false }); continue }
    const parsed = parseSheet(xml, shared, dateXf, date1904)
    sheets.push({ name, ...parsed })
  }
  if (!sheets.length) throw new XlsxError('The workbook has no sheets.')
  return sheets
}
