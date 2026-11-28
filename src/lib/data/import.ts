import { convertValue, inferColumn, isMissingToken, type ColType, type Inference, type Row, type Table, type Value } from '../../../supabase/functions/_shared/data-engine'
import { parseCsv } from '../research/csv'

import { readXlsx, XlsxError, type RawSheet } from './xlsx'

export const MAX_IMPORT_BYTES = 50 * 1024 * 1024
export const MAX_ROWS = 200_000

export type Format = 'csv' | 'xlsx' | 'json'
export type RawFile = { format: Format; sheets: RawSheet[]; notes: string[] }

export class ImportError extends Error {}

const ext = (name: string) => name.toLowerCase().split('.').pop() ?? ''

/** Reads a file into raw cell grids. Throws ImportError with a plain explanation if it cannot. */
export async function readDataFile(file: File): Promise<RawFile> {
  if (file.size > MAX_IMPORT_BYTES) throw new ImportError('That file is larger than 50 MB. Split it, or filter it down before importing.')
  if (file.size === 0) throw new ImportError('The file is empty.')
  const e = ext(file.name)
  try {
    if (e === 'xlsx' || e === 'xlsm') return { format: 'xlsx', sheets: readXlsx(new Uint8Array(await file.arrayBuffer())), notes: [] }
    if (e === 'xls') throw new ImportError('Old .xls files are not supported. Open it in Excel, save as .xlsx or CSV, and import that.')
    const text = (await file.text()).replace(/\u0000/g, '')
    if (e === 'json') return readJson(text)
    if (e === 'csv' || e === 'tsv' || e === 'txt' || file.type.startsWith('text/')) {
      const parsed = parseCsv(text, MAX_ROWS + 1)
      if (!parsed.rows.length) throw new ImportError('The file has no rows.')
      const notes = parsed.truncated ? [`Only the first ${MAX_ROWS.toLocaleString('en-ZA')} rows can be imported.`] : []
      return { format: 'csv', sheets: [{ name: file.name, rows: parsed.rows.slice(0, MAX_ROWS + 1), truncated: parsed.truncated }], notes: [`Read as ${parsed.delimiter === '\t' ? 'tab' : parsed.delimiter}-separated text.`, ...notes] }
    }
  } catch (err) {
    if (err instanceof ImportError) throw err
    if (err instanceof XlsxError) throw new ImportError(err.message)
    throw new ImportError(`The file could not be read: ${err instanceof Error ? err.message : 'unknown error'}.`)
  }
  throw new ImportError('This kind of file cannot be imported. Use CSV, XLSX or JSON.')
}

export function readJson(text: string): RawFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (e) {
    throw new ImportError(`This is not valid JSON (${e instanceof Error ? e.message : 'parse error'}).`)
  }
  const notes: string[] = []
  const flat = (v: unknown): unknown => {
    if (v !== null && typeof v === 'object') { notes.length < 1 && notes.push('Some values were nested objects or lists. They were kept as text.'); return JSON.stringify(v) }
    return v
  }
  let rows: unknown[][]
  if (Array.isArray(data) && data.every(r => r && typeof r === 'object' && !Array.isArray(r))) {
    const keys: string[] = []
    for (const r of data as Record<string, unknown>[]) for (const k of Object.keys(r)) if (!keys.includes(k)) keys.push(k)
    rows = [keys, ...(data as Record<string, unknown>[]).map(r => keys.map(k => flat(r[k])))]
  } else if (data && typeof data === 'object' && !Array.isArray(data) && Array.isArray((data as { columns?: unknown }).columns) && Array.isArray((data as { rows?: unknown }).rows)) {
    const d = data as { columns: unknown[]; rows: unknown[] }
    rows = [d.columns.map(String), ...d.rows.map(r => (Array.isArray(r) ? r.map(flat) : d.columns.map(c => flat((r as Record<string, unknown>)?.[String(c)]))))]
  } else if (data && typeof data === 'object' && !Array.isArray(data) && Object.values(data).every(Array.isArray)) {
    const keys = Object.keys(data)
    const n = Math.max(...keys.map(k => (data as Record<string, unknown[]>)[k].length))
    rows = [keys, ...Array.from({ length: n }, (_, i) => keys.map(k => flat((data as Record<string, unknown[]>)[k][i])))]
  } else if (Array.isArray(data) && data.every(r => Array.isArray(r))) {
    rows = (data as unknown[][]).map(r => r.map(flat))
  } else {
    throw new ImportError('This JSON is not a table. Use a list of records like [{"name": "A", "value": 1}], or an object with "columns" and "rows".')
  }
  if (rows.length < 2) throw new ImportError('The JSON has no records.')
  return { format: 'json', sheets: [{ name: 'data', rows: rows.slice(0, MAX_ROWS + 1), truncated: rows.length > MAX_ROWS + 1 }], notes }
}

/* ---------- from raw cells to a preview ---------- */

export type DraftColumn = { index: number; name: string; original: string | null; inference: Inference; type: ColType; emptyColumn: boolean }
export type Issue = { level: 'info' | 'warning'; text: string }
export type Draft = { columns: DraftColumn[]; rows: unknown[][]; issues: Issue[]; emptyRowsRemoved: number; rowCount: number }

const cellText = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())

/**
 * Turns a grid into a draft: column names (made unique, blanks named), a suggested type per column, and a list of
 * everything the researcher should know before confirming. Nothing is converted or dropped here except rows that are
 * completely empty, and those are counted and reported.
 */
export function prepare(grid: unknown[][], opts: { header: boolean } = { header: true }): Draft {
  const issues: Issue[] = []
  const width = Math.max(0, ...grid.map(r => r.length))
  const headerRow = opts.header ? (grid[0] ?? []) : []
  const body = opts.header ? grid.slice(1) : grid
  const names: string[] = []
  const used = new Set<string>()
  const originals: (string | null)[] = []
  for (let i = 0; i < width; i++) {
    const raw = opts.header ? cellText(headerRow[i]) : ''
    originals.push(raw || null)
    let name = raw || `Column ${i + 1}`
    if (used.has(name.toLowerCase())) {
      let n = 2
      while (used.has(`${name} (${n})`.toLowerCase())) n++
      issues.push({ level: 'warning', text: `Two columns were both called "${name}". The second is now "${name} (${n})".` })
      name = `${name} (${n})`
    }
    used.add(name.toLowerCase())
    names.push(name)
  }
  if (opts.header && headerRow.some((h, i) => i < width && !cellText(h)) && width) issues.push({ level: 'info', text: 'Some columns had no heading and were named "Column N".' })

  const rows: unknown[][] = []
  let emptyRows = 0
  let longRows = 0
  for (const r of body) {
    if (r.every(c => isMissingToken(c) && cellText(c) === '' )) { emptyRows++; continue }
    if (r.length > (opts.header ? headerRow.length : width) && opts.header && headerRow.length) longRows++
    rows.push(Array.from({ length: width }, (_, i) => r[i] ?? null))
  }
  if (emptyRows) issues.push({ level: 'info', text: `${emptyRows.toLocaleString('en-ZA')} completely empty row${emptyRows === 1 ? ' was' : 's were'} left out.` })
  if (longRows) issues.push({ level: 'warning', text: `${longRows.toLocaleString('en-ZA')} row${longRows === 1 ? ' has' : 's have'} more cells than the heading row. The extra cells were kept in columns named "Column N".` })

  const columns: DraftColumn[] = names.map((name, i) => {
    const inference = inferColumn(rows.map(r => r[i]))
    const emptyColumn = inference.present === 0
    if (emptyColumn) issues.push({ level: 'warning', text: `"${name}" is empty in every row.` })
    else if (inference.note) issues.push({ level: 'warning', text: `"${name}": ${inference.note}` })
    const pct = rows.length ? inference.missing / rows.length : 0
    if (!emptyColumn && pct >= 0.5) issues.push({ level: 'warning', text: `"${name}" is missing in ${Math.round(pct * 100)}% of rows.` })
    return { index: i, name, original: originals[i], inference, type: inference.type, emptyColumn }
  })
  return { columns, rows, issues, emptyRowsRemoved: emptyRows, rowCount: rows.length }
}

export type Conversion = { column: string; type: ColType; failed: number; examples: string[] }

/**
 * Builds the table using the chosen types. Values that cannot be converted become missing, and every such value is
 * counted and exampled in `conversion`, so the import screen can show it BEFORE the researcher confirms.
 */
export function finalize(draft: Draft, types: Record<number, ColType>, names?: Record<number, string>): { table: Table; conversion: Conversion[] } {
  const conversion: Conversion[] = []
  const cols = draft.columns.filter(c => !(names && names[c.index] === ''))
  const outCols = cols.map(c => ({ name: names?.[c.index]?.trim() || c.name, type: types[c.index] ?? c.type }))
  const failed = new Map<number, { n: number; ex: string[] }>()
  const rows: Row[] = draft.rows.map(r => {
    const row: Row = {}
    cols.forEach((c, k) => {
      const t = outCols[k].type
      const raw = r[c.index]
      let v: Value | undefined = convertValue(typeof raw === 'string' ? raw : raw, t)
      if (v === undefined && typeof raw === 'number' && t === 'date') v = undefined
      if (v === undefined) {
        const f = failed.get(c.index) ?? { n: 0, ex: [] }
        f.n++
        if (f.ex.length < 5) f.ex.push(String(raw).slice(0, 40))
        failed.set(c.index, f)
        v = null
      }
      row[outCols[k].name] = v
    })
    return row
  })
  const seen = new Set<string>()
  for (const c of outCols) {
    if (seen.has(c.name)) throw new ImportError(`Two columns are both named "${c.name}". Rename one.`)
    seen.add(c.name)
  }
  for (const c of cols) {
    const f = failed.get(c.index)
    if (f) conversion.push({ column: names?.[c.index]?.trim() || c.name, type: types[c.index] ?? c.type, failed: f.n, examples: f.ex })
  }
  return { table: { columns: outCols, rows }, conversion }
}

export const serialise = (t: Table) => JSON.stringify({ columns: t.columns, rows: t.rows })
export function deserialise(text: string): Table {
  const d = JSON.parse(text) as Table
  if (!Array.isArray(d.columns) || !Array.isArray(d.rows)) throw new Error('The stored data is not in the expected format.')
  return d
}
