import { analyse, profileTable, resultToText, type AnalysisResult, type AnalysisSpec, type ColumnProfile, type Row, type Table } from './data-engine.ts'

/**
 * What Claude is given when it works on a dataset, and the one tool it can use to calculate.
 * Claude never does arithmetic itself: every figure it states must come from this tool or from the profile below.
 */

export const KINDS = ['summary', 'aggregate', 'frequency', 'distribution', 'crosstab', 'trend', 'compare', 'correlation'] as const

export const CALCULATE_TOOL = {
  name: 'calculate',
  description:
    'Run a real calculation on the dataset and get the exact result. Use it for EVERY number you want to state that is not already in the column profile: counts, sums, averages, medians, percentages, group totals, frequencies, trends and comparisons. Never estimate or compute in your head. The dataset is the working copy the researcher is looking at (its transformation steps are already applied). Missing values are excluded from calculations and reported in the result notes. Fields by kind: ' +
    'summary {column?, filters?}; ' +
    'aggregate {groupBy: [columnName or {col, bucket: year|quarter|month|day}], measures: [{col?, fn: count|sum|avg|median|min|max|distinct|pct, as?}], filters?, sort?: {by, dir}, limit?}; ' +
    'frequency {column, limit?, includeMissing?, filters?}; distribution {column, bins?, filters?}; ' +
    'crosstab {rowColumn, columnColumn, measure?: {col?, fn}, filters?}; ' +
    'trend {dateCol, valueCol?, fn?, bucket?: year|quarter|month|day, filters?}; ' +
    'compare {groupCol, a, b, valueCol?, fn?, bucket?, filters?}; correlation {x, y, filters?}. ' +
    'filters is a list of {column, op: eq|neq|gt|gte|lt|lte|contains|startswith|in|between|empty|notempty, value?, value2?}.',
  input_schema: {
    type: 'object',
    properties: { kind: { type: 'string', enum: [...KINDS] } },
    required: ['kind'],
    additionalProperties: true,
  },
} as const

export type Calculation = { id: string; spec: AnalysisSpec; columns: { name: string; type: string }[]; rows: Row[]; notes: string[]; warnings: string[]; extra?: Record<string, unknown> }

export type ToolOutcome = { ok: true; text: string; calc: Omit<Calculation, 'id'> } | { ok: false; text: string }

/** Runs one tool call. Any problem becomes a plain message the model can read and correct, never an exception. */
export function runCalculate(working: Table, input: unknown): ToolOutcome {
  if (!input || typeof input !== 'object' || !(KINDS as readonly string[]).includes(String((input as { kind?: unknown }).kind))) {
    return { ok: false, text: `Unknown or missing "kind". Use one of: ${KINDS.join(', ')}.` }
  }
  try {
    const spec = input as AnalysisSpec
    const r: AnalysisResult = analyse(working, spec)
    return { ok: true, text: resultToText(r), calc: { spec, columns: r.columns, rows: r.rows.slice(0, 200), notes: r.notes, warnings: r.warnings, extra: r.extra } }
  } catch (e) {
    return { ok: false, text: e instanceof Error ? e.message : 'The calculation could not be run.' }
  }
}

/* ---------- context and prompt ---------- */

const fmt = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'number' ? String(Math.round(v * 10000) / 10000) : String(v))

export function profileText(profiles: ColumnProfile[], rowCount: number): string {
  return [
    `Rows: ${rowCount}. Columns: ${profiles.length}.`,
    ...profiles.map(p => {
      const bits = [`${p.type}`, `${p.count} with a value`, `${p.missing} missing (${Math.round(p.missingPct * 1000) / 10}%)`, `${p.distinct} distinct`]
      if (p.type === 'number' && p.count) bits.push(`min ${fmt(p.min)}`, `max ${fmt(p.max)}`, `mean ${fmt(p.mean)}`, `median ${fmt(p.median)}`, `sum ${fmt(p.sum)}`)
      if (p.type === 'date' && p.count) bits.push(`from ${fmt(p.min)} to ${fmt(p.max)}`)
      if (p.top?.length) bits.push(`most common: ${p.top.slice(0, 5).map(t => `${t.value} (${t.count})`).join('; ')}`)
      return `- ${p.name}: ${bits.join(', ')}`
    }),
  ].join('\n')
}

export type DatasetMeta = {
  title: string
  description: string | null
  source_name: string | null
  source_url: string | null
  coverage_start: string | null
  coverage_end: string | null
  notes: string | null
  stepsDescribed: string[]
  derivedFrom?: string | null
}

export function dataContext(meta: DatasetMeta, working: Table, sampleRows = 8): string {
  const profiles = profileTable(working)
  return [
    '=== DATASET ===',
    `Title: ${meta.title}`,
    meta.description ? `Description: ${meta.description}` : '',
    meta.source_name ? `Source: ${meta.source_name}${meta.source_url ? ` (${meta.source_url})` : ''}` : 'Source: not recorded',
    meta.coverage_start || meta.coverage_end ? `Coverage: ${meta.coverage_start ?? '?'} to ${meta.coverage_end ?? '?'} (as recorded by the researcher)` : 'Coverage: not recorded',
    meta.derivedFrom ? `Derived from: ${meta.derivedFrom}` : '',
    meta.stepsDescribed.length ? `Transformations applied to the original import (the researcher can see and undo these):\n${meta.stepsDescribed.map((s, i) => `  ${i + 1}. ${s}`).join('\n')}` : 'No transformations: this is the data as imported.',
    meta.notes ? `Researcher notes: ${meta.notes}` : '',
    '',
    '=== COLUMN PROFILE (exact, computed from the data) ===',
    profileText(profiles, working.rows.length),
    '',
    `=== FIRST ${Math.min(sampleRows, working.rows.length)} ROWS (a sample, not the whole dataset) ===`,
    working.columns.map(c => c.name).join(' | '),
    ...working.rows.slice(0, sampleRows).map(r => working.columns.map(c => fmt(r[c.name])).join(' | ')),
  ].filter(l => l !== '').join('\n')
}

export function dataSystemPrompt(): string {
  return [
    'You are the data analysis assistant inside SAIRE, the South African Institute for Research & Examination. You help investigative researchers understand a dataset and its limits.',
    '',
    'RULES (they matter more than sounding fluent):',
    '1. NEVER calculate in your head. Every figure you state (counts, totals, averages, percentages, differences, rates, trends) must either appear in the column profile below or come from the `calculate` tool. If you need a number, call the tool. If a call fails, read the error, fix the call, and try again.',
    '2. After each figure, cite the calculation that produced it with its id in square brackets, such as [C2]. Figures taken straight from the profile need no citation. Do not cite an id you were not given.',
    '3. Say only what the data shows. Keep these apart, and label them: (a) a descriptive observation, (b) a statistical relationship, (c) a hypothesis, (d) an interpretation, (e) a causal claim. You may not make a causal claim from this data alone: say what else would be needed.',
    '4. State limitations every time they apply: missing values (the profile and results report them), small groups or samples, rows left out, columns whose meaning you cannot know, the period covered, how the data was collected if not recorded, and that a correlation is not a cause.',
    '5. If the data cannot answer the question, say so plainly and say what data would. Do not fill gaps from outside knowledge presented as if it came from this dataset.',
    '6. You cannot change the dataset. Suggest cleaning or transformation steps in words and let the researcher apply them. Never claim to have changed anything.',
    '7. Recommend a chart type only when it suits the data (bars for categories, lines for time, scatter for two numbers, no pie for many slices or negatives), and say what the chart would and would not show.',
    '8. Plain British English. Short paragraphs. Do not flatter. If the evidence is thin, say it is thin.',
  ].join('\n')
}

/* ---------- catching figures that did not come from a calculation ---------- */

const NUM = /(?<![\w.])-?\d{1,3}(?:[ , ]\d{3})+(?:\.\d+)?%?|(?<![\w.])-?\d+(?:\.\d+)?%?/g

const normalise = (s: string) => s.replace(/[ , %]/g, '').replace(/^\+/, '')

/** Every number that appears in a block of text, in the forms a model might write it. */
export function numbersIn(text: string): Set<string> {
  const out = new Set<string>()
  for (const m of text.matchAll(NUM)) {
    const raw = normalise(m[0])
    const n = Number(raw)
    if (!Number.isFinite(n)) continue
    out.add(String(n))
    out.add(String(Math.round(n * 100) / 100))
    out.add(String(Math.round(n * 10) / 10))
    out.add(String(Math.round(n)))
  }
  return out
}

/**
 * Figures in the answer that appear in neither the profile nor any calculation result. They might still be right
 * (a model may add two traced numbers it should have calculated), so the app shows them as "check this", not "wrong".
 * Small whole numbers, years and list markers are ignored: they are rarely statistics.
 */
export function untracedFigures(answer: string, traced: string[]): string[] {
  const known = new Set<string>()
  for (const t of traced) for (const n of numbersIn(t)) known.add(n)
  const found: string[] = []
  const body = answer.replace(/\[C\d+\]/g, ' ').replace(/^\s*\d+[.)]\s/gm, ' ')
  for (const m of body.matchAll(NUM)) {
    const raw = normalise(m[0])
    const n = Number(raw)
    if (!Number.isFinite(n)) continue
    if (Number.isInteger(n) && Math.abs(n) <= 10) continue
    if (Number.isInteger(n) && n >= 1900 && n <= 2100 && !m[0].includes('%')) continue
    const variants = [String(n), String(Math.round(n * 100) / 100), String(Math.round(n * 10) / 10), String(Math.round(n))]
    if (!variants.some(v => known.has(v)) && !found.includes(m[0].trim())) found.push(m[0].trim())
  }
  return found.slice(0, 12)
}
