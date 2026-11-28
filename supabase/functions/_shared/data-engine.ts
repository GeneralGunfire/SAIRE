// SAIRE data engine: pure, framework-free table operations.
//
// It runs in the browser (Data & Statistics) AND inside the saire-assistant edge function, where it is the tool Claude
// calls for every number it quotes. One implementation means the figures on screen and the figures Claude cites can
// never disagree, and a model never has to do arithmetic in its head.
//
// Values in a Table are JSON-safe: number | string | boolean | null. Dates are ISO strings (YYYY-MM-DD or full ISO).
// null means missing. Nothing here mutates its inputs.

export type ColType = 'number' | 'text' | 'date' | 'boolean'
export type Value = number | string | boolean | null
export type Row = Record<string, Value>
export type ColumnInfo = { name: string; type: ColType; note?: string }
export type Table = { columns: ColumnInfo[]; rows: Row[] }

/* =========================================================================================
   Parsing and type inference
   ========================================================================================= */

// Only tokens that clearly mean "no value". Words like "None" or "Unknown" can be real category labels, so they are kept.
const MISSING = new Set(['', 'na', 'n/a', 'null', 'nan', '-', '--', '#n/a', '#na', 'n.a.'])
export const isMissingToken = (v: unknown): boolean => v === null || v === undefined || (typeof v === 'string' && MISSING.has(v.trim().toLowerCase())) || (typeof v === 'number' && Number.isNaN(v))

/** Parses numbers as people write them: 1,234.56  1 234,56  R 1 234  12%  (123)  -4.5  1e3. Returns null if it is not a number. */
export function parseNumber(input: unknown): number | null {
  if (typeof input === 'number') return Number.isFinite(input) ? input : null
  if (typeof input !== 'string') return null
  let s = input.trim()
  if (!s) return null
  let neg = false
  if (/^\(.*\)$/.test(s)) {
    neg = true
    s = s.slice(1, -1).trim()
  }
  s = s.replace(/^[A-Za-z$€£¥]{0,3}\s*(?=[-+\d.])/u, '').replace(/\s*%$/, '').replace(/[ \s]/g, '')
  if (!/^[-+]?(\d[\d.,]*|[.,]\d+)(e[-+]?\d+)?$/i.test(s)) return null
  const lastDot = s.lastIndexOf('.')
  const lastComma = s.lastIndexOf(',')
  if (lastDot >= 0 && lastComma >= 0) {
    // both present: the later one is the decimal separator
    s = lastDot > lastComma ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.')
  } else if (lastComma >= 0) {
    const after = s.length - lastComma - 1
    const groups = s.split(',')
    // "1,234" or "12,345,678" are thousands; "12,5" is a decimal comma
    s = groups.length > 2 || (after === 3 && groups[0].replace(/^[-+]/, '').length <= 3 && groups[0].replace(/^[-+]/, '') !== '0') ? s.replace(/,/g, '') : s.replace(',', '.')
  } else if (lastDot >= 0 && (s.match(/\./g) ?? []).length > 1) {
    s = s.replace(/\./g, '') // "1.234.567"
  }
  const n = Number(s)
  if (!Number.isFinite(n)) return null
  return neg ? -n : n
}

const MONTHS: Record<string, number> = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 }
const pad = (n: number) => String(n).padStart(2, '0')
const validYmd = (y: number, m: number, d: number) => {
  if (y < 1000 || y > 2999 || m < 1 || m > 12 || d < 1) return false
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/**
 * Parses dates to ISO (YYYY-MM-DD, or YYYY-MM-DDTHH:MM:SS when a time is present).
 * Day-first is assumed for dd/mm/yyyy (the South African convention). Returns null if it is not clearly a date.
 */
export function parseDate(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const s = input.trim()
  if (!s) return null
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/)
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
    if (!validYmd(y, mo, d)) return null
    return `${y}-${pad(mo)}-${pad(d)}${m[4] ? `T${pad(Number(m[4]))}:${m[5]}:${m[6] ?? '00'}` : ''}`
  }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/)
  if (m) {
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
    return validYmd(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null
  }
  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/)
  if (m && MONTHS[m[2].toLowerCase()]) return validYmd(Number(m[3]), MONTHS[m[2].toLowerCase()], Number(m[1])) ? `${m[3]}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(Number(m[1]))}` : null
  m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/)
  if (m && MONTHS[m[1].toLowerCase()]) return validYmd(Number(m[3]), MONTHS[m[1].toLowerCase()], Number(m[2])) ? `${m[3]}-${pad(MONTHS[m[1].toLowerCase()])}-${pad(Number(m[2]))}` : null
  m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{4})$/) // "March 2023" -> first of the month
  if (m && MONTHS[m[1].toLowerCase()]) return `${m[2]}-${pad(MONTHS[m[1].toLowerCase()])}-01`
  m = s.match(/^(\d{4})-(\d{2})$/) // "2023-03"
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return `${m[1]}-${m[2]}-01`
  return null
}

export function parseBoolean(input: unknown): boolean | null {
  if (typeof input === 'boolean') return input
  if (typeof input !== 'string') return null
  const s = input.trim().toLowerCase()
  if (['true', 'yes', 'y', 't'].includes(s)) return true
  if (['false', 'no', 'n', 'f'].includes(s)) return false
  return null
}

export type TypeCheck = { type: ColType; parsed: number; failed: number; examples: string[] }

/** How many non-missing values parse as each type, so an import can show what would be lost before it happens. */
export function checkTypes(values: unknown[]): Record<ColType, TypeCheck> {
  const present = values.filter(v => !isMissingToken(v))
  const run = (type: ColType, f: (v: unknown) => unknown): TypeCheck => {
    let ok = 0
    const bad: string[] = []
    for (const v of present) {
      if (f(v) !== null) ok++
      else if (bad.length < 5) bad.push(String(v).slice(0, 60))
    }
    return { type, parsed: ok, failed: present.length - ok, examples: bad }
  }
  return { number: run('number', parseNumber), date: run('date', parseDate), boolean: run('boolean', parseBoolean), text: { type: 'text', parsed: present.length, failed: 0, examples: [] } }
}

export type Inference = { type: ColType; present: number; missing: number; checks: Record<ColType, TypeCheck>; note?: string }

/**
 * Suggests a type. A type is only chosen automatically when EVERY non-missing value parses as it; otherwise the
 * column stays text and the note says how close it was, so no value is ever quietly dropped.
 */
export function inferColumn(values: unknown[]): Inference {
  const checks = checkTypes(values)
  const present = checks.text.parsed
  const missing = values.length - present
  if (present === 0) return { type: 'text', present, missing, checks, note: 'Every value is missing.' }
  // numbers that look like plain integers 1900 to 2100 are left as numbers: the researcher can cast to date
  for (const t of ['boolean', 'number', 'date'] as ColType[]) {
    if (checks[t].failed === 0 && checks[t].parsed === present) return { type: t, present, missing, checks }
  }
  for (const t of ['number', 'date', 'boolean'] as ColType[]) {
    if (checks[t].parsed / present >= 0.9) {
      return { type: 'text', present, missing, checks, note: `${Math.round((checks[t].parsed / present) * 100)}% of values look like ${t === 'number' ? 'numbers' : t === 'date' ? 'dates' : 'yes/no values'}, but ${checks[t].failed} do not (for example ${checks[t].examples.slice(0, 3).map(e => `"${e}"`).join(', ')}). Kept as text. Change the type if you want to convert them.` }
    }
  }
  return { type: 'text', present, missing, checks }
}

/** Converts one raw value to a type. Returns undefined when it cannot be converted (so callers can count failures). */
export function convertValue(v: unknown, to: ColType): Value | undefined {
  if (isMissingToken(v)) return null
  if (to === 'number') return parseNumber(v) ?? undefined
  if (to === 'date') return typeof v === 'string' ? (parseDate(v) ?? undefined) : undefined
  if (to === 'boolean') return parseBoolean(v) ?? undefined
  return typeof v === 'string' ? v : String(v)
}

/* =========================================================================================
   Profiling
   ========================================================================================= */

export type ColumnProfile = {
  name: string
  type: ColType
  count: number
  missing: number
  missingPct: number
  distinct: number
  empty: boolean
  min?: number | string
  max?: number | string
  mean?: number
  median?: number
  stdev?: number
  sum?: number
  top?: { value: string; count: number }[]
  /** how many values are the same: a hint that a text column is categorical */
  categorical: boolean
}

const sortNum = (a: number, b: number) => a - b

export function median(nums: number[]): number | null {
  if (!nums.length) return null
  const s = [...nums].sort(sortNum)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
export const mean = (nums: number[]) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null)
export function stdev(nums: number[]): number | null {
  if (nums.length < 2) return null
  const m = mean(nums)!
  return Math.sqrt(nums.reduce((a, b) => a + (b - m) ** 2, 0) / (nums.length - 1))
}

export function profileColumn(rows: Row[], col: ColumnInfo): ColumnProfile {
  const vals = rows.map(r => r[col.name]).filter(v => v !== null && v !== undefined) as Exclude<Value, null>[]
  const distinctSet = new Set(vals.map(v => String(v)))
  const p: ColumnProfile = {
    name: col.name, type: col.type, count: vals.length, missing: rows.length - vals.length,
    missingPct: rows.length ? (rows.length - vals.length) / rows.length : 0, distinct: distinctSet.size, empty: vals.length === 0,
    categorical: vals.length > 0 && distinctSet.size <= Math.max(20, vals.length * 0.05),
  }
  if (col.type === 'number') {
    const nums = vals as number[]
    if (nums.length) {
      p.min = Math.min(...nums)
      p.max = Math.max(...nums)
      p.mean = mean(nums)!
      p.median = median(nums)!
      p.sum = nums.reduce((a, b) => a + b, 0)
      const sd = stdev(nums)
      if (sd !== null) p.stdev = sd
    }
  } else if (col.type === 'date' && vals.length) {
    const s = (vals as string[]).slice().sort()
    p.min = s[0]
    p.max = s[s.length - 1]
  }
  if (col.type !== 'number' || p.categorical) {
    const counts = new Map<string, number>()
    for (const v of vals) counts.set(String(v), (counts.get(String(v)) ?? 0) + 1)
    p.top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8).map(([value, count]) => ({ value, count }))
  }
  return p
}
export const profileTable = (t: Table): ColumnProfile[] => t.columns.map(c => profileColumn(t.rows, c))

/* =========================================================================================
   Filtering
   ========================================================================================= */

export type FilterOp = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'startswith' | 'in' | 'between' | 'empty' | 'notempty'
export type Filter = { column: string; op: FilterOp; value?: Value | Value[]; value2?: Value }

export const FILTER_OPS: Record<ColType, FilterOp[]> = {
  number: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'between', 'empty', 'notempty'],
  date: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'between', 'empty', 'notempty'],
  text: ['eq', 'neq', 'contains', 'startswith', 'in', 'empty', 'notempty'],
  boolean: ['eq', 'neq', 'empty', 'notempty'],
}

const cmp = (a: Value, b: Value) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true }))

function coerceFor(type: ColType, v: Value | undefined): Value {
  if (v === undefined || v === null) return null
  if (type === 'number') return typeof v === 'number' ? v : parseNumber(v)
  if (type === 'date') return typeof v === 'string' ? (parseDate(v) ?? v) : null
  if (type === 'boolean') return typeof v === 'boolean' ? v : parseBoolean(v)
  return String(v)
}

export function rowMatches(row: Row, f: Filter, type: ColType): boolean {
  const v = row[f.column] ?? null
  if (f.op === 'empty') return v === null
  if (f.op === 'notempty') return v !== null
  if (v === null) return false
  const a = coerceFor(type, f.value as Value)
  switch (f.op) {
    case 'eq': return type === 'text' ? String(v).toLowerCase() === String(a).toLowerCase() : cmp(v, a as Value) === 0
    case 'neq': return type === 'text' ? String(v).toLowerCase() !== String(a).toLowerCase() : cmp(v, a as Value) !== 0
    case 'gt': return a !== null && cmp(v, a) > 0
    case 'gte': return a !== null && cmp(v, a) >= 0
    case 'lt': return a !== null && cmp(v, a) < 0
    case 'lte': return a !== null && cmp(v, a) <= 0
    case 'between': { const b = coerceFor(type, f.value2); return a !== null && b !== null && cmp(v, a) >= 0 && cmp(v, b) <= 0 }
    case 'contains': return String(v).toLowerCase().includes(String(f.value ?? '').toLowerCase())
    case 'startswith': return String(v).toLowerCase().startsWith(String(f.value ?? '').toLowerCase())
    case 'in': return (Array.isArray(f.value) ? f.value : [f.value]).some(x => String(x).toLowerCase() === String(v).toLowerCase())
  }
  return true
}

export function applyFilters(t: Table, filters: Filter[] | undefined): Row[] {
  if (!filters?.length) return t.rows
  const types = new Map(t.columns.map(c => [c.name, c.type]))
  const live = filters.filter(f => types.has(f.column))
  return t.rows.filter(r => live.every(f => rowMatches(r, f, types.get(f.column)!)))
}

/* =========================================================================================
   Calculated columns: a small, safe expression language (no eval)
   ========================================================================================= */

type Tok = { t: 'num'; v: number } | { t: 'str'; v: string } | { t: 'col'; v: string } | { t: 'id'; v: string } | { t: 'op'; v: string }

function tokenise(src: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (/\s/.test(c)) { i++; continue }
    if (c === '[') {
      const j = src.indexOf(']', i)
      if (j < 0) throw new Error('A column name is missing its closing ].')
      out.push({ t: 'col', v: src.slice(i + 1, j) })
      i = j + 1
    } else if (c === '"' || c === "'") {
      const j = src.indexOf(c, i + 1)
      if (j < 0) throw new Error('A piece of text is missing its closing quote.')
      out.push({ t: 'str', v: src.slice(i + 1, j) })
      i = j + 1
    } else if (/[0-9.]/.test(c)) {
      const m = src.slice(i).match(/^\d*\.?\d+(?:e[-+]?\d+)?/i)
      if (!m) throw new Error(`Unexpected "${c}".`)
      out.push({ t: 'num', v: Number(m[0]) })
      i += m[0].length
    } else if (/[A-Za-z_]/.test(c)) {
      const m = src.slice(i).match(/^[A-Za-z_]\w*/)!
      out.push({ t: 'id', v: m[0].toLowerCase() })
      i += m[0].length
    } else if ('+-*/%(),<>=!'.includes(c)) {
      const two = src.slice(i, i + 2)
      if (['<=', '>=', '==', '!=', '<>'].includes(two)) { out.push({ t: 'op', v: two }); i += 2 } else { out.push({ t: 'op', v: c }); i++ }
    } else throw new Error(`Unexpected "${c}".`)
  }
  return out
}

type Node =
  | { k: 'num'; v: number } | { k: 'str'; v: string } | { k: 'col'; v: string }
  | { k: 'bin'; op: string; a: Node; b: Node } | { k: 'neg'; a: Node } | { k: 'call'; fn: string; args: Node[] }

function parseExpr(src: string): Node {
  const toks = tokenise(src)
  let p = 0
  const peek = () => toks[p]
  const eat = (v?: string) => { const t = toks[p]; if (v && !(t && t.t === 'op' && t.v === v)) throw new Error(`Expected "${v}".`); p++; return t }
  const isOp = (...vs: string[]) => { const t = peek(); return !!t && t.t === 'op' && vs.includes(t.v) }

  function cmpExpr(): Node {
    let a = addExpr()
    while (isOp('<', '>', '<=', '>=', '==', '!=', '<>')) { const op = (eat() as { v: string }).v; a = { k: 'bin', op, a, b: addExpr() } }
    return a
  }
  function addExpr(): Node {
    let a = mulExpr()
    while (isOp('+', '-')) { const op = (eat() as { v: string }).v; a = { k: 'bin', op, a, b: mulExpr() } }
    return a
  }
  function mulExpr(): Node {
    let a = unary()
    while (isOp('*', '/', '%')) { const op = (eat() as { v: string }).v; a = { k: 'bin', op, a, b: unary() } }
    return a
  }
  function unary(): Node {
    if (isOp('-')) { eat(); return { k: 'neg', a: unary() } }
    if (isOp('+')) { eat(); return unary() }
    return primary()
  }
  function primary(): Node {
    const t = peek()
    if (!t) throw new Error('The formula ends too early.')
    p++
    if (t.t === 'num') return { k: 'num', v: t.v }
    if (t.t === 'str') return { k: 'str', v: t.v }
    if (t.t === 'col') return { k: 'col', v: t.v }
    if (t.t === 'id') {
      if (!isOp('(')) throw new Error(`"${t.v}" is not a column. Put column names in square brackets, like [${t.v}].`)
      eat('(')
      const args: Node[] = []
      if (!isOp(')')) { args.push(cmpExpr()); while (isOp(',')) { eat(','); args.push(cmpExpr()) } }
      eat(')')
      return { k: 'call', fn: t.v, args }
    }
    if (t.t === 'op' && t.v === '(') { const e = cmpExpr(); eat(')'); return e }
    throw new Error(`Unexpected "${(t as { v: unknown }).v}".`)
  }
  const tree = cmpExpr()
  if (p < toks.length) throw new Error(`Unexpected "${(toks[p] as { v: unknown }).v}".`)
  return tree
}

const FUNCS: Record<string, (...a: Value[]) => Value> = {
  round: (x, d = 0) => (typeof x === 'number' ? Math.round(x * 10 ** Number(d)) / 10 ** Number(d) : null),
  abs: x => (typeof x === 'number' ? Math.abs(x) : null),
  sqrt: x => (typeof x === 'number' && x >= 0 ? Math.sqrt(x) : null),
  log: x => (typeof x === 'number' && x > 0 ? Math.log(x) : null),
  min: (...a) => { const n = a.filter((v): v is number => typeof v === 'number'); return n.length ? Math.min(...n) : null },
  max: (...a) => { const n = a.filter((v): v is number => typeof v === 'number'); return n.length ? Math.max(...n) : null },
  upper: x => (x === null ? null : String(x).toUpperCase()),
  lower: x => (x === null ? null : String(x).toLowerCase()),
  trim: x => (x === null ? null : String(x).trim()),
  length: x => (x === null ? null : String(x).length),
  year: x => (typeof x === 'string' && /^\d{4}/.test(x) ? Number(x.slice(0, 4)) : null),
  month: x => (typeof x === 'string' && /^\d{4}-\d{2}/.test(x) ? Number(x.slice(5, 7)) : null),
  concat: (...a) => (a.some(v => v === null) ? null : a.map(String).join('')),
  if: (c, a, b) => (c ? a : b),
  isblank: x => x === null,
}

function evalNode(n: Node, row: Row): Value {
  switch (n.k) {
    case 'num': case 'str': return n.v
    case 'col': { if (!(n.v in row)) throw new Error(`There is no column called "${n.v}".`); return row[n.v] }
    case 'neg': { const v = evalNode(n.a, row); return typeof v === 'number' ? -v : null }
    case 'call': {
      const f = FUNCS[n.fn]
      if (!f) throw new Error(`Unknown function "${n.fn}". Available: ${Object.keys(FUNCS).join(', ')}.`)
      return f(...n.args.map(a => evalNode(a, row)))
    }
    case 'bin': {
      const a = evalNode(n.a, row)
      const b = evalNode(n.b, row)
      if (['<', '>', '<=', '>=', '==', '!=', '<>'].includes(n.op)) {
        if (a === null || b === null) return null
        const c = cmp(a, b)
        return n.op === '<' ? c < 0 : n.op === '>' ? c > 0 : n.op === '<=' ? c <= 0 : n.op === '>=' ? c >= 0 : n.op === '==' ? c === 0 : c !== 0
      }
      if (n.op === '+' && (typeof a === 'string' || typeof b === 'string')) return a === null || b === null ? null : `${a}${b}`
      if (typeof a !== 'number' || typeof b !== 'number') return null // missing or non-numeric: the result is missing, never a guess
      if (n.op === '+') return a + b
      if (n.op === '-') return a - b
      if (n.op === '*') return a * b
      if (n.op === '/') return b === 0 ? null : a / b
      if (n.op === '%') return b === 0 ? null : a % b
    }
  }
  return null
}

/** Checks a formula against a column list without running it over the data. Returns an error message, or null if valid. */
export function checkFormula(expr: string, columns: string[]): string | null {
  try {
    const tree = parseExpr(expr)
    const probe: Row = Object.fromEntries(columns.map(c => [c, null]))
    evalNode(tree, probe)
    return null
  } catch (e) {
    return e instanceof Error ? e.message : 'The formula is not valid.'
  }
}

/* =========================================================================================
   Transformation steps (the working copy; the original import is never touched)
   ========================================================================================= */

export type AggFn = 'count' | 'sum' | 'avg' | 'median' | 'min' | 'max' | 'distinct' | 'pct'
export type Measure = { col?: string; fn: AggFn; as?: string }
export type Step =
  | { op: 'filter'; filters: Filter[] }
  | { op: 'dedupe'; columns?: string[] }
  | { op: 'fill'; column: string; method: 'value' | 'mean' | 'median' | 'mode' | 'zero' | 'drop'; value?: Value }
  | { op: 'cast'; column: string; to: ColType }
  | { op: 'rename'; from: string; to: string }
  | { op: 'sort'; column: string; dir: 'asc' | 'desc' }
  | { op: 'calc'; name: string; expr: string }
  | { op: 'drop'; columns: string[] }
  | { op: 'trim'; columns?: string[] }
  | { op: 'aggregate'; groupBy: string[]; measures: Measure[] }

export type StepResult = { rowsBefore: number; rowsAfter: number; changed: number; note: string; error?: string }

export function describeStep(s: Step): string {
  switch (s.op) {
    case 'filter': return `Keep rows where ${s.filters.map(f => `${f.column} ${f.op}${f.value !== undefined ? ` ${Array.isArray(f.value) ? f.value.join(' | ') : String(f.value)}` : ''}${f.value2 !== undefined ? ` and ${f.value2}` : ''}`).join(' and ')}`
    case 'dedupe': return `Remove duplicate rows${s.columns?.length ? ` (same ${s.columns.join(', ')})` : ' (identical in every column)'}`
    case 'fill': return s.method === 'drop' ? `Remove rows where ${s.column} is missing` : `Fill missing ${s.column} with ${s.method === 'value' ? String(s.value) : s.method === 'zero' ? '0' : `the ${s.method}`}`
    case 'cast': return `Change ${s.column} to ${s.to}`
    case 'rename': return `Rename ${s.from} to ${s.to}`
    case 'sort': return `Sort by ${s.column}, ${s.dir === 'asc' ? 'lowest first' : 'highest first'}`
    case 'calc': return `Add column ${s.name} = ${s.expr}`
    case 'drop': return `Remove column${s.columns.length === 1 ? '' : 's'} ${s.columns.join(', ')}`
    case 'trim': return `Trim spaces in ${s.columns?.length ? s.columns.join(', ') : 'every text column'}`
    case 'aggregate': return `Group by ${s.groupBy.join(', ') || 'everything'} and calculate ${s.measures.map(m => `${m.fn}${m.col ? ` of ${m.col}` : ''}`).join(', ')}`
  }
}

/** Runs one step. Throws an Error with a plain message if the step cannot be applied to this table. */
export function applyStep(t: Table, s: Step): { table: Table; result: StepResult } {
  const has = (c: string) => t.columns.some(x => x.name === c)
  const need = (...cs: string[]) => { for (const c of cs) if (!has(c)) throw new Error(`There is no column called "${c}".`) }
  const typeOf = (c: string) => t.columns.find(x => x.name === c)!.type
  const before = t.rows.length
  const done = (table: Table, changed: number, note: string): { table: Table; result: StepResult } => ({ table, result: { rowsBefore: before, rowsAfter: table.rows.length, changed, note } })

  switch (s.op) {
    case 'filter': {
      need(...s.filters.map(f => f.column))
      const rows = applyFilters(t, s.filters)
      return done({ columns: t.columns, rows }, before - rows.length, `${before - rows.length} row${before - rows.length === 1 ? '' : 's'} removed, ${rows.length} kept.`)
    }
    case 'dedupe': {
      if (s.columns?.length) need(...s.columns)
      const keys = s.columns?.length ? s.columns : t.columns.map(c => c.name)
      const seen = new Set<string>()
      const rows = t.rows.filter(r => { const k = JSON.stringify(keys.map(c => r[c])); if (seen.has(k)) return false; seen.add(k); return true })
      return done({ columns: t.columns, rows }, before - rows.length, `${before - rows.length} duplicate row${before - rows.length === 1 ? '' : 's'} removed (the first of each was kept).`)
    }
    case 'fill': {
      need(s.column)
      if (s.method === 'drop') {
        const rows = t.rows.filter(r => r[s.column] !== null && r[s.column] !== undefined)
        return done({ columns: t.columns, rows }, before - rows.length, `${before - rows.length} row${before - rows.length === 1 ? '' : 's'} with no ${s.column} removed.`)
      }
      const type = typeOf(s.column)
      const present = t.rows.map(r => r[s.column]).filter(v => v !== null && v !== undefined)
      let fill: Value
      if (s.method === 'zero') { if (type !== 'number') throw new Error('Only number columns can be filled with zero.'); fill = 0 }
      else if (s.method === 'value') {
        const c = convertValue(s.value, type)
        if (c === undefined || c === null) throw new Error(`"${String(s.value)}" is not a valid ${type} value.`)
        fill = c
      } else if (s.method === 'mean' || s.method === 'median') {
        if (type !== 'number') throw new Error(`The ${s.method} only exists for number columns.`)
        if (!present.length) throw new Error('Every value is missing, so there is nothing to take the average of.')
        fill = s.method === 'mean' ? mean(present as number[])! : median(present as number[])!
      } else {
        if (!present.length) throw new Error('Every value is missing.')
        const counts = new Map<string, { v: Value; n: number }>()
        for (const v of present) { const k = String(v); const e = counts.get(k) ?? { v, n: 0 }; e.n++; counts.set(k, e) }
        fill = [...counts.values()].sort((a, b) => b.n - a.n)[0].v
      }
      let changed = 0
      const rows = t.rows.map(r => (r[s.column] === null || r[s.column] === undefined ? (changed++, { ...r, [s.column]: fill }) : r))
      return done({ columns: t.columns, rows }, changed, `${changed} missing value${changed === 1 ? '' : 's'} filled with ${String(fill)}.`)
    }
    case 'cast': {
      need(s.column)
      let changed = 0
      const failed: string[] = []
      const rows = t.rows.map(r => {
        const v = r[s.column]
        if (v === null || v === undefined) return r
        const c = convertValue(typeof v === 'number' && s.to === 'text' ? String(v) : v, s.to)
        if (c === undefined) { if (failed.length < 5) failed.push(String(v).slice(0, 40)); changed++; return { ...r, [s.column]: null } }
        return c === v ? r : { ...r, [s.column]: c }
      })
      const lost = rows.filter((r, i) => r[s.column] === null && t.rows[i][s.column] !== null).length
      return done({ columns: t.columns.map(c => (c.name === s.column ? { ...c, type: s.to } : c)), rows }, lost, lost ? `${lost} value${lost === 1 ? '' : 's'} could not be read as ${s.to} and became missing (for example ${failed.map(f => `"${f}"`).join(', ')}).` : `Every value converted to ${s.to}.`)
    }
    case 'rename': {
      need(s.from)
      const to = s.to.trim()
      if (!to) throw new Error('The new name cannot be empty.')
      if (to !== s.from && has(to)) throw new Error(`A column called "${to}" already exists.`)
      const rows = t.rows.map(r => { const { [s.from]: v, ...rest } = r; return { ...rest, [to]: v } as Row })
      return done({ columns: t.columns.map(c => (c.name === s.from ? { ...c, name: to } : c)), rows }, 0, `Renamed ${s.from} to ${to}.`)
    }
    case 'sort': {
      need(s.column)
      const rows = [...t.rows].sort((a, b) => {
        const x = a[s.column], y = b[s.column]
        if (x === null && y === null) return 0
        if (x === null) return 1 // missing always last
        if (y === null) return -1
        return (s.dir === 'asc' ? 1 : -1) * cmp(x, y)
      })
      return done({ columns: t.columns, rows }, 0, `Sorted by ${s.column}; missing values are last.`)
    }
    case 'calc': {
      const name = s.name.trim()
      if (!name) throw new Error('Give the new column a name.')
      if (has(name)) throw new Error(`A column called "${name}" already exists.`)
      const err = checkFormula(s.expr, t.columns.map(c => c.name))
      if (err) throw new Error(err)
      const tree = parseExpr(s.expr)
      let nulls = 0
      let type: ColType = 'number'
      const seen = new Set<string>()
      const rows = t.rows.map(r => {
        const v = evalNode(tree, r)
        if (v === null) nulls++
        else seen.add(typeof v)
        return { ...r, [name]: v }
      })
      if (seen.has('string') && !seen.has('number')) type = 'text'
      else if (seen.has('boolean') && seen.size === 1) type = 'boolean'
      return done({ columns: [...t.columns, { name, type }], rows }, rows.length, `Added "${name}". ${nulls} row${nulls === 1 ? '' : 's'} have no result (a missing input, or a division by zero).`)
    }
    case 'drop': {
      need(...s.columns)
      const gone = new Set(s.columns)
      const rows = t.rows.map(r => Object.fromEntries(Object.entries(r).filter(([k]) => !gone.has(k))) as Row)
      return done({ columns: t.columns.filter(c => !gone.has(c.name)), rows }, 0, `Removed ${s.columns.length} column${s.columns.length === 1 ? '' : 's'} from the working copy. The original import still has them.`)
    }
    case 'trim': {
      const cols = (s.columns?.length ? s.columns : t.columns.filter(c => c.type === 'text').map(c => c.name))
      need(...cols)
      let changed = 0
      const rows = t.rows.map(r => {
        let next = r
        for (const c of cols) {
          const v = r[c]
          if (typeof v === 'string' && v !== v.trim().replace(/\s+/g, ' ')) { if (next === r) next = { ...r }; next[c] = v.trim().replace(/\s+/g, ' ') || null; changed++ }
        }
        return next
      })
      return done({ columns: t.columns, rows }, changed, `${changed} value${changed === 1 ? '' : 's'} tidied.`)
    }
    case 'aggregate': {
      const res = aggregate(t, { groupBy: s.groupBy, measures: s.measures })
      return done({ columns: res.columns, rows: res.rows }, res.rows.length, `${before} rows summarised into ${res.rows.length} group${res.rows.length === 1 ? '' : 's'}.`)
    }
  }
}

/** Applies steps in order. A step that cannot run stops the pipeline there and reports why; nothing before it is lost. */
export function applySteps(base: Table, steps: Step[]): { table: Table; results: StepResult[]; failedAt: number | null } {
  let table = base
  const results: StepResult[] = []
  for (let i = 0; i < steps.length; i++) {
    try {
      const r = applyStep(table, steps[i])
      table = r.table
      results.push(r.result)
    } catch (e) {
      results.push({ rowsBefore: table.rows.length, rowsAfter: table.rows.length, changed: 0, note: '', error: e instanceof Error ? e.message : 'This step could not be applied.' })
      return { table, results, failedAt: i }
    }
  }
  return { table, results, failedAt: null }
}

/* =========================================================================================
   Aggregation and analysis
   ========================================================================================= */

export type DateBucket = 'year' | 'quarter' | 'month' | 'day'
export type GroupBy = { col: string; bucket?: DateBucket }
export type AggregateSpec = { groupBy: (string | GroupBy)[]; measures: Measure[]; filters?: Filter[]; sort?: { by: string; dir: 'asc' | 'desc' }; limit?: number }
export type Result = { columns: ColumnInfo[]; rows: Row[]; notes: string[]; warnings: string[] }

export function bucketDate(v: string, b: DateBucket): string {
  const y = v.slice(0, 4), m = v.slice(5, 7)
  if (b === 'year') return y
  if (b === 'quarter') return `${y} Q${Math.ceil(Number(m) / 3)}`
  if (b === 'month') return `${y}-${m}`
  return v.slice(0, 10)
}

export function runMeasure(rows: Row[], m: Measure, colType?: ColType, totalForPct?: number): Value {
  if (m.fn === 'count') return m.col ? rows.filter(r => r[m.col!] !== null && r[m.col!] !== undefined).length : rows.length
  const vals = rows.map(r => r[m.col!]).filter(v => v !== null && v !== undefined)
  if (m.fn === 'distinct') return new Set(vals.map(String)).size
  if (m.fn === 'min' || m.fn === 'max') {
    if (!vals.length) return null
    return vals.reduce((a, b) => ((m.fn === 'min' ? cmp(b as Value, a as Value) < 0 : cmp(b as Value, a as Value) > 0) ? b : a)) as Value
  }
  if (colType !== 'number') return null
  const nums = vals as number[]
  if (!nums.length) return null
  if (m.fn === 'sum') return nums.reduce((a, b) => a + b, 0)
  if (m.fn === 'avg') return mean(nums)
  if (m.fn === 'median') return median(nums)
  if (m.fn === 'pct') return totalForPct ? (nums.reduce((a, b) => a + b, 0) / totalForPct) * 100 : null
  return null
}

/** Which aggregate functions make sense for a column type. Used so the app never offers an average of text. */
export function aggFnsFor(type: ColType | undefined): AggFn[] {
  if (type === 'number') return ['sum', 'avg', 'median', 'min', 'max', 'count', 'distinct', 'pct']
  if (type === 'date') return ['min', 'max', 'count', 'distinct']
  if (type === undefined) return ['count']
  return ['count', 'distinct', 'min', 'max']
}

export const measureName = (m: Measure) => m.as?.trim() || (m.fn === 'count' && !m.col ? 'count' : `${m.fn}${m.col ? `_${m.col}` : ''}`)

export function aggregate(t: Table, spec: AggregateSpec): Result {
  const notes: string[] = []
  const warnings: string[] = []
  const types = new Map(t.columns.map(c => [c.name, c.type]))
  for (const g of spec.groupBy) { const n = typeof g === 'string' ? g : g.col; if (!types.has(n)) throw new Error(`There is no column called "${n}".`) }
  for (const m of spec.measures) {
    if (m.col && !types.has(m.col)) throw new Error(`There is no column called "${m.col}".`)
    if (m.fn !== 'count' && !m.col) throw new Error(`"${m.fn}" needs a column.`)
    if (m.col && !aggFnsFor(types.get(m.col)).includes(m.fn)) throw new Error(`"${m.fn}" cannot be calculated for "${m.col}", which holds ${types.get(m.col)} values.`)
  }
  const rows = applyFilters(t, spec.filters)
  if (spec.filters?.length) notes.push(`Filtered to ${rows.length} of ${t.rows.length} rows.`)
  const groups = spec.groupBy.map(g => (typeof g === 'string' ? { col: g, bucket: undefined } : g))
  const key = (r: Row) => groups.map(g => { const v = r[g.col]; return v === null || v === undefined ? '' : g.bucket && typeof v === 'string' ? bucketDate(v, g.bucket) : String(v) })
  const buckets = new Map<string, { label: Value[]; rows: Row[] }>()
  let missingGroup = 0
  for (const r of rows) {
    const k = key(r)
    if (groups.length && k.some(x => x === '')) { missingGroup++; continue }
    const id = JSON.stringify(k)
    const b = buckets.get(id) ?? { label: groups.map((g, i) => (types.get(g.col) === 'number' && !g.bucket ? Number(k[i]) : k[i])), rows: [] }
    b.rows.push(r)
    buckets.set(id, b)
  }
  if (missingGroup) warnings.push(`${missingGroup} row${missingGroup === 1 ? '' : 's'} had no value in a grouping column and ${missingGroup === 1 ? 'is' : 'are'} not in any group.`)
  const totals = new Map<string, number>()
  for (const m of spec.measures.filter(m => m.fn === 'pct' && m.col)) totals.set(m.col!, rows.reduce((a, r) => a + (typeof r[m.col!] === 'number' ? (r[m.col!] as number) : 0), 0))
  const outCols: ColumnInfo[] = [
    ...groups.map(g => ({ name: g.bucket ? `${g.col} (${g.bucket})` : g.col, type: (g.bucket ? 'text' : types.get(g.col)!) as ColType })),
    ...spec.measures.map(m => ({ name: measureName(m), type: (m.fn === 'min' || m.fn === 'max' ? (types.get(m.col!) ?? 'number') : 'number') as ColType })),
  ]
  let out: Row[] = [...buckets.values()].map(b => {
    const row: Row = {}
    groups.forEach((_g, i) => { row[outCols[i].name] = b.label[i] })
    for (const m of spec.measures) row[measureName(m)] = runMeasure(b.rows, m, m.col ? types.get(m.col) : undefined, m.col ? totals.get(m.col) : undefined)
    return row
  })
  if (!groups.length) out = [{ ...Object.fromEntries(spec.measures.map(m => [measureName(m), runMeasure(rows, m, m.col ? types.get(m.col) : undefined, m.col ? totals.get(m.col) : undefined)])) }]
  const sortBy = spec.sort?.by ?? (groups.length ? outCols[0].name : undefined)
  if (sortBy && out.length > 1) {
    const dir = spec.sort?.dir ?? 'asc'
    out.sort((a, b) => { const x = a[sortBy], y = b[sortBy]; if (x === null) return 1; if (y === null) return -1; return (dir === 'asc' ? 1 : -1) * cmp(x as Value, y as Value) })
  }
  if (spec.limit && out.length > spec.limit) { notes.push(`Showing the first ${spec.limit} of ${out.length} groups.`); out = out.slice(0, spec.limit) }
  const smallest = Math.min(...[...buckets.values()].map(b => b.rows.length))
  if (groups.length && buckets.size > 1 && smallest < 5) warnings.push(`Some groups have fewer than 5 rows (the smallest has ${smallest}), so their figures are unreliable.`)
  for (const m of spec.measures.filter(m => m.col && m.fn !== 'count' && m.fn !== 'distinct')) {
    const miss = rows.filter(r => r[m.col!] === null || r[m.col!] === undefined).length
    if (miss) notes.push(`${miss} row${miss === 1 ? '' : 's'} with no ${m.col} ${miss === 1 ? 'was' : 'were'} left out of the ${m.fn}.`)
  }
  return { columns: outCols, rows: out, notes, warnings }
}

export function frequency(t: Table, col: string, opts: { limit?: number; filters?: Filter[]; includeMissing?: boolean } = {}): Result {
  if (!t.columns.some(c => c.name === col)) throw new Error(`There is no column called "${col}".`)
  const rows = applyFilters(t, opts.filters)
  const counts = new Map<string, number>()
  let missing = 0
  for (const r of rows) { const v = r[col]; if (v === null || v === undefined) missing++; else counts.set(String(v), (counts.get(String(v)) ?? 0) + 1) }
  const total = rows.length - (opts.includeMissing ? 0 : missing)
  let list = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const notes: string[] = []
  const warnings: string[] = []
  if (opts.limit && list.length > opts.limit) { notes.push(`Showing the ${opts.limit} most common of ${list.length} different values.`); list = list.slice(0, opts.limit) }
  const outRows: Row[] = list.map(([value, count]) => ({ value, count, percent: total ? (count / total) * 100 : null }))
  if (opts.includeMissing && missing) outRows.push({ value: '(missing)', count: missing, percent: total ? (missing / total) * 100 : null })
  else if (missing) notes.push(`${missing} row${missing === 1 ? ' has' : 's have'} no ${col} and ${missing === 1 ? 'is' : 'are'} not counted. Percentages are of the ${total} rows that do.`)
  return { columns: [{ name: 'value', type: 'text' }, { name: 'count', type: 'number' }, { name: 'percent', type: 'number' }], rows: outRows, notes, warnings }
}

export function histogram(t: Table, col: string, opts: { bins?: number; filters?: Filter[] } = {}): Result & { edges: number[] } {
  const c = t.columns.find(x => x.name === col)
  if (!c) throw new Error(`There is no column called "${col}".`)
  if (c.type !== 'number') throw new Error(`A distribution needs a number column, and "${col}" holds ${c.type} values. Use a frequency count for it instead.`)
  const rows = applyFilters(t, opts.filters)
  const nums = rows.map(r => r[col]).filter((v): v is number => typeof v === 'number')
  const notes: string[] = []
  if (rows.length - nums.length) notes.push(`${rows.length - nums.length} row${rows.length - nums.length === 1 ? '' : 's'} with no ${col} not shown.`)
  if (!nums.length) return { columns: [], rows: [], notes: [...notes, 'There are no values to show.'], warnings: [], edges: [] }
  const min = Math.min(...nums), max = Math.max(...nums)
  const n = Math.max(1, Math.min(opts.bins ?? Math.ceil(Math.log2(nums.length) + 1), 60))
  const width = (max - min) / n || 1
  const edges = Array.from({ length: n + 1 }, (_, i) => min + i * width)
  const counts = new Array(n).fill(0)
  for (const v of nums) counts[Math.min(n - 1, Math.floor((v - min) / width))]++
  const outRows = counts.map((count, i) => ({ from: edges[i], to: edges[i + 1], range: `${fmt(edges[i])} to ${fmt(edges[i + 1])}`, count }))
  const warnings = nums.length < 30 ? [`Only ${nums.length} values: the shape of this distribution is not reliable.`] : []
  return { columns: [{ name: 'range', type: 'text' }, { name: 'count', type: 'number' }], rows: outRows, notes, warnings, edges }
}

const fmt = (n: number) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString('en-ZA') : String(Math.round(n * 100) / 100))

export function crosstab(t: Table, rowCol: string, colCol: string, measure: Measure = { fn: 'count' }, filters?: Filter[]): Result {
  const types = new Map(t.columns.map(c => [c.name, c.type]))
  for (const c of [rowCol, colCol]) if (!types.has(c)) throw new Error(`There is no column called "${c}".`)
  if (measure.col && !aggFnsFor(types.get(measure.col)).includes(measure.fn)) throw new Error(`"${measure.fn}" cannot be calculated for "${measure.col}".`)
  const rows = applyFilters(t, filters)
  const rKeys = new Set<string>(), cKeys = new Set<string>()
  const cell = new Map<string, Row[]>()
  let skipped = 0
  for (const r of rows) {
    const a = r[rowCol], b = r[colCol]
    if (a === null || a === undefined || b === null || b === undefined) { skipped++; continue }
    rKeys.add(String(a)); cKeys.add(String(b))
    const k = JSON.stringify([String(a), String(b)])
    cell.set(k, [...(cell.get(k) ?? []), r])
  }
  const cols = [...cKeys].sort((x, y) => x.localeCompare(y, undefined, { numeric: true }))
  const out: Row[] = [...rKeys].sort((x, y) => x.localeCompare(y, undefined, { numeric: true })).map(a => {
    const row: Row = { [rowCol]: a }
    for (const b of cols) row[b] = runMeasure(cell.get(JSON.stringify([a, b])) ?? [], measure, measure.col ? types.get(measure.col) : undefined)
    return row
  })
  const notes = skipped ? [`${skipped} row${skipped === 1 ? '' : 's'} missing ${rowCol} or ${colCol} left out.`] : []
  const warnings = cols.length * out.length > 400 ? ['This table is very large. Consider filtering first.'] : []
  return { columns: [{ name: rowCol, type: types.get(rowCol)! }, ...cols.map(c => ({ name: c, type: 'number' as ColType }))], rows: out, notes, warnings }
}

/* ---------- trends and comparisons ---------- */

export type TrendSpec = { dateCol: string; valueCol?: string; fn?: AggFn; bucket?: DateBucket; filters?: Filter[] }

export function linearFit(xs: number[], ys: number[]): { slope: number; intercept: number; r2: number } | null {
  const n = xs.length
  if (n < 3) return null
  const mx = mean(xs)!, my = mean(ys)!
  let sxx = 0, sxy = 0, syy = 0
  for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); syy += (ys[i] - my) ** 2 }
  if (sxx === 0) return null
  const slope = sxy / sxx
  return { slope, intercept: my - slope * mx, r2: syy === 0 ? 1 : (sxy * sxy) / (sxx * syy) }
}

export function trend(t: Table, spec: TrendSpec): Result & { fit: { slope: number; r2: number } | null; change: { first: number; last: number; abs: number; pct: number | null } | null } {
  const dc = t.columns.find(c => c.name === spec.dateCol)
  if (!dc) throw new Error(`There is no column called "${spec.dateCol}".`)
  if (dc.type !== 'date') throw new Error(`A trend needs a date column, and "${spec.dateCol}" holds ${dc.type} values. Change its type to date first.`)
  const bucket = spec.bucket ?? 'month'
  const measure: Measure = spec.valueCol ? { col: spec.valueCol, fn: spec.fn ?? 'sum' } : { fn: 'count' }
  const res = aggregate(t, { groupBy: [{ col: spec.dateCol, bucket }], measures: [measure], filters: spec.filters })
  const vcol = measureName(measure)
  const series = res.rows.map(r => ({ label: String(r[`${spec.dateCol} (${bucket})`]), value: r[vcol] as number | null })).filter((p): p is { label: string; value: number } => typeof p.value === 'number')
  const warnings = [...res.warnings]
  const notes = [...res.notes]
  if (series.length < 4) warnings.push(`Only ${series.length} period${series.length === 1 ? '' : 's'} of data: too few to call a trend.`)
  const fit = series.length >= 4 ? linearFit(series.map((_, i) => i), series.map(p => p.value)) : null
  if (fit && fit.r2 < 0.3) warnings.push('The values do not follow a steady direction (the straight-line fit is weak), so the slope should not be read as a trend.')
  const change = series.length >= 2 ? { first: series[0].value, last: series[series.length - 1].value, abs: series[series.length - 1].value - series[0].value, pct: series[0].value !== 0 ? ((series[series.length - 1].value - series[0].value) / Math.abs(series[0].value)) * 100 : null } : null
  // periods with no rows at all are absent from the series, not zero
  notes.push('Periods with no records are not shown (they are missing, not zero).')
  return { columns: [{ name: 'period', type: 'text' }, { name: vcol, type: 'number' }], rows: series.map(p => ({ period: p.label, [vcol]: p.value })), notes, warnings, fit: fit ? { slope: fit.slope, r2: fit.r2 } : null, change }
}

export type CompareSpec = { groupCol: string; a: string; b: string; valueCol?: string; fn?: AggFn; filters?: Filter[]; bucket?: DateBucket }

/** Compares one measure between two groups (or two periods, if groupCol is a date and bucket is set). It reports the difference only: never a cause. */
export function compare(t: Table, spec: CompareSpec): Result & { difference: { a: number | null; b: number | null; abs: number | null; pct: number | null; nA: number; nB: number } } {
  const types = new Map(t.columns.map(c => [c.name, c.type]))
  if (!types.has(spec.groupCol)) throw new Error(`There is no column called "${spec.groupCol}".`)
  const measure: Measure = spec.valueCol ? { col: spec.valueCol, fn: spec.fn ?? 'avg' } : { fn: 'count' }
  const res = aggregate(t, { groupBy: [spec.bucket ? { col: spec.groupCol, bucket: spec.bucket } : spec.groupCol], measures: [measure, { fn: 'count', as: 'rows' }], filters: spec.filters })
  const gname = spec.bucket ? `${spec.groupCol} (${spec.bucket})` : spec.groupCol
  const vname = measureName(measure)
  const find = (g: string) => res.rows.find(r => String(r[gname]).toLowerCase() === g.toLowerCase())
  const ra = find(spec.a), rb = find(spec.b)
  const warnings = [...res.warnings]
  if (!ra) warnings.push(`There are no rows for "${spec.a}".`)
  if (!rb) warnings.push(`There are no rows for "${spec.b}".`)
  const a = ra ? (ra[vname] as number | null) : null
  const b = rb ? (rb[vname] as number | null) : null
  const nA = ra ? (ra.rows as number) : 0, nB = rb ? (rb.rows as number) : 0
  if ((ra && nA < 5) || (rb && nB < 5)) warnings.push('At least one of the two groups has fewer than 5 rows, so the difference may be down to chance.')
  const abs = typeof a === 'number' && typeof b === 'number' ? b - a : null
  const pct = abs !== null && a !== 0 && typeof a === 'number' ? (abs / Math.abs(a)) * 100 : null
  warnings.push('This shows how the two differ. It does not show why: other factors may explain the gap.')
  return {
    columns: [{ name: gname, type: 'text' }, { name: vname, type: 'number' }, { name: 'rows', type: 'number' }],
    rows: [ra, rb].filter((r): r is Row => !!r).map(r => ({ [gname]: r[gname], [vname]: r[vname], rows: r.rows })),
    notes: res.notes, warnings, difference: { a, b, abs, pct, nA, nB },
  }
}

export function correlation(t: Table, xCol: string, yCol: string, filters?: Filter[]): { r: number | null; n: number; notes: string[]; warnings: string[] } {
  for (const c of [xCol, yCol]) { const col = t.columns.find(x => x.name === c); if (!col) throw new Error(`There is no column called "${c}".`); if (col.type !== 'number') throw new Error(`"${c}" holds ${col.type} values, so a correlation cannot be calculated.`) }
  const pairs = applyFilters(t, filters).map(r => [r[xCol], r[yCol]]).filter((p): p is [number, number] => typeof p[0] === 'number' && typeof p[1] === 'number')
  const warnings = ['A correlation measures how two columns move together. It does not show that one causes the other.']
  if (pairs.length < 10) warnings.push(`Only ${pairs.length} complete pairs: the correlation is not reliable.`)
  if (pairs.length < 3) return { r: null, n: pairs.length, notes: [], warnings }
  const xs = pairs.map(p => p[0]), ys = pairs.map(p => p[1])
  const mx = mean(xs)!, my = mean(ys)!
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < pairs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2 }
  const r = sxx === 0 || syy === 0 ? null : sxy / Math.sqrt(sxx * syy)
  return { r, n: pairs.length, notes: [`Based on ${pairs.length} rows that have both values.`], warnings }
}

/* =========================================================================================
   One entry point, used by Claude's calculate tool and by saved analyses
   ========================================================================================= */

export type AnalysisSpec =
  | { kind: 'summary'; column?: string; filters?: Filter[] }
  | ({ kind: 'aggregate' } & AggregateSpec)
  | { kind: 'frequency'; column: string; limit?: number; includeMissing?: boolean; filters?: Filter[] }
  | { kind: 'distribution'; column: string; bins?: number; filters?: Filter[] }
  | { kind: 'crosstab'; rowColumn: string; columnColumn: string; measure?: Measure; filters?: Filter[] }
  | ({ kind: 'trend' } & TrendSpec)
  | ({ kind: 'compare' } & CompareSpec)
  | { kind: 'correlation'; x: string; y: string; filters?: Filter[] }

export type AnalysisResult = Result & { extra?: Record<string, unknown> }

export function analyse(t: Table, spec: AnalysisSpec): AnalysisResult {
  switch (spec.kind) {
    case 'summary': {
      const sub: Table = { columns: t.columns, rows: applyFilters(t, spec.filters) }
      const profs = profileTable(sub).filter(p => !spec.column || p.name === spec.column)
      if (spec.column && !profs.length) throw new Error(`There is no column called "${spec.column}".`)
      const num = (v: number | undefined) => (v === undefined ? null : Math.round(v * 10000) / 10000)
      return {
        columns: ['column', 'type', 'rows with a value', 'missing', 'distinct', 'min', 'max', 'mean', 'median', 'sum'].map(n => ({ name: n, type: (n === 'column' || n === 'type' ? 'text' : 'number') as ColType })),
        rows: profs.map(p => ({ column: p.name, type: p.type, 'rows with a value': p.count, missing: p.missing, distinct: p.distinct, min: (p.min as Value) ?? null, max: (p.max as Value) ?? null, mean: num(p.mean), median: num(p.median), sum: num(p.sum) })),
        notes: [`${sub.rows.length} rows${spec.filters?.length ? ` (after filtering from ${t.rows.length})` : ''}.`], warnings: [],
      }
    }
    case 'aggregate': return aggregate(t, spec)
    case 'frequency': return frequency(t, spec.column, spec)
    case 'distribution': { const h = histogram(t, spec.column, spec); return { columns: h.columns, rows: h.rows, notes: h.notes, warnings: h.warnings, extra: { edges: h.edges } } }
    case 'crosstab': return crosstab(t, spec.rowColumn, spec.columnColumn, spec.measure, spec.filters)
    case 'trend': { const r = trend(t, spec); return { columns: r.columns, rows: r.rows, notes: r.notes, warnings: r.warnings, extra: { fit: r.fit, change: r.change } } }
    case 'compare': { const r = compare(t, spec); return { columns: r.columns, rows: r.rows, notes: r.notes, warnings: r.warnings, extra: { difference: r.difference } } }
    case 'correlation': { const r = correlation(t, spec.x, spec.y, spec.filters); return { columns: [{ name: 'r', type: 'number' }, { name: 'rows', type: 'number' }], rows: [{ r: r.r === null ? null : Math.round(r.r * 10000) / 10000, rows: r.n }], notes: r.notes, warnings: r.warnings } }
  }
}

/** Compact text of a result, for giving to Claude. Capped so a huge result cannot flood the context. */
export function resultToText(r: AnalysisResult, maxRows = 60): string {
  const head = r.columns.map(c => c.name).join(' | ')
  const lines = r.rows.slice(0, maxRows).map(row => r.columns.map(c => (row[c.name] === null || row[c.name] === undefined ? '' : typeof row[c.name] === 'number' ? String(Math.round((row[c.name] as number) * 10000) / 10000) : String(row[c.name]))).join(' | '))
  return [head, ...lines, r.rows.length > maxRows ? `… (${r.rows.length - maxRows} more rows)` : '', ...(r.extra ? [`extra: ${JSON.stringify(r.extra)}`] : []), ...r.notes.map(n => `note: ${n}`), ...r.warnings.map(w => `warning: ${w}`)].filter(Boolean).join('\n')
}

/** Which analyses make sense for a column of this kind: the app only offers these. */
export function suggestOperations(p: ColumnProfile): string[] {
  const ops: string[] = ['count of rows with a value', 'missing values']
  if (p.type === 'number') ops.push('sum', 'average', 'median', 'minimum and maximum', 'distribution (histogram)', 'group by a category')
  if (p.type === 'date') ops.push('earliest and latest', 'trend over time', 'compare two periods')
  if (p.type === 'text' || p.type === 'boolean') ops.push('frequency of each value', p.categorical ? 'use as a grouping column' : 'distinct values')
  return ops
}
