import type { AnalysisResult, ColumnInfo, Row, Table } from '../../../supabase/functions/_shared/data-engine'

import type { ChartConfig, ChartType } from './api'

/**
 * Turns an analysis result (or a table) into a chart model. All the decisions that keep a chart honest live here, not in
 * the renderer: bars and areas always start at zero, a pie is refused for negative values, and anything that could
 * mislead is returned as a warning that the screen shows next to the chart.
 */

export type Series = { name: string; values: (number | null)[] }
export type ChartModel = {
  type: ChartType
  title: string
  xLabel: string
  yLabel: string
  unit: string
  categories: string[]
  series: Series[]
  points: { x: number; y: number }[]
  /** for histograms: the numeric edges of each bin */
  edges?: number[]
  warnings: string[]
  /** true if the y axis is forced to start at zero */
  zeroBased: boolean
  /** set when the data cannot be drawn this way */
  error?: string
}

export const CHART_TYPES: { value: ChartType; label: string; hint: string }[] = [
  { value: 'bar', label: 'Bar', hint: 'Compare values across categories' },
  { value: 'hbar', label: 'Horizontal bar', hint: 'Compare values, with long category names' },
  { value: 'line', label: 'Line', hint: 'Show change over time' },
  { value: 'area', label: 'Area', hint: 'Show change over time as a quantity' },
  { value: 'pie', label: 'Donut', hint: 'Show parts of a whole (few categories, no negatives)' },
  { value: 'scatter', label: 'Scatter', hint: 'Show how two number columns relate' },
  { value: 'hist', label: 'Histogram', hint: 'Show how one number column is distributed' },
  { value: 'table', label: 'Table', hint: 'The numbers themselves' },
]

const numericCols = (cols: ColumnInfo[]) => cols.filter(c => c.type === 'number')

/** Nice axis ticks: round numbers covering [min, max]. */
export function niceScale(min: number, max: number, target = 5): { min: number; max: number; ticks: number[]; step: number } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1, ticks: [0, 1], step: 1 }
  if (min === max) { const pad = Math.abs(min) || 1; min -= pad / 2; max += pad / 2 }
  const raw = (max - min) / target
  const pow = 10 ** Math.floor(Math.log10(raw))
  const frac = raw / pow
  const step = (frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10) * pow
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v / step) * step)
  return { min: lo, max: hi, ticks, step }
}

export function formatNumber(n: number, unit = ''): string {
  const a = Math.abs(n)
  const s = a >= 1e9 ? `${trim(n / 1e9)} bn` : a >= 1e6 ? `${trim(n / 1e6)} m` : a >= 1e4 ? Math.round(n).toLocaleString('en-ZA') : a >= 100 ? String(Math.round(n * 10) / 10) : String(Math.round(n * 100) / 100)
  return unit === '%' ? `${s}%` : unit ? `${unit === 'R' ? 'R' : ''}${s}${unit === 'R' ? '' : ` ${unit}`}` : s
}
const trim = (n: number) => String(Math.round(n * 100) / 100)

/** Pivots long rows (x, series, value) into one series per distinct series value. */
export function pivot(rows: Row[], xCol: string, seriesCol: string, valueCol: string): { categories: string[]; series: Series[] } {
  const cats: string[] = []
  const names: string[] = []
  const cell = new Map<string, number | null>()
  for (const r of rows) {
    const x = String(r[xCol] ?? ''), s = String(r[seriesCol] ?? '')
    if (!cats.includes(x)) cats.push(x)
    if (!names.includes(s)) names.push(s)
    cell.set(`${x}\u0000${s}`, typeof r[valueCol] === 'number' ? (r[valueCol] as number) : null)
  }
  return { categories: cats, series: names.map(n => ({ name: n, values: cats.map(c => cell.get(`${c}\u0000${n}`) ?? null) })) }
}

export function buildChart(result: Pick<AnalysisResult, 'columns' | 'rows' | 'extra'> & { edges?: number[] }, cfg: ChartConfig, source?: Table): ChartModel {
  const { columns: cols, rows } = result
  const base: ChartModel = { type: cfg.type, title: cfg.title ?? '', xLabel: cfg.xLabel ?? '', yLabel: cfg.yLabel ?? '', unit: cfg.unit ?? '', categories: [], series: [], points: [], warnings: [], zeroBased: cfg.type === 'bar' || cfg.type === 'hbar' || cfg.type === 'area' || cfg.type === 'hist' }
  const fail = (error: string): ChartModel => ({ ...base, error })
  if (cfg.type === 'table') return base

  if (cfg.type === 'scatter') {
    const src = source
    const xName = cfg.xCol, yName = cfg.yCol
    if (!src || !xName || !yName) return fail('Choose the two number columns for the scatter plot.')
    for (const n of [xName, yName]) {
      const c = src.columns.find(x => x.name === n)
      if (!c) return fail(`There is no column called "${n}".`)
      if (c.type !== 'number') return fail(`"${n}" holds ${c.type} values. A scatter plot needs number columns.`)
    }
    const pts = src.rows.flatMap(r => (typeof r[xName] === 'number' && typeof r[yName] === 'number' ? [{ x: r[xName] as number, y: r[yName] as number }] : []))
    const dropped = src.rows.length - pts.length
    const warnings = ['Each dot is one row. How the two move together does not show that one causes the other.']
    if (dropped) warnings.push(`${dropped} row${dropped === 1 ? '' : 's'} with a missing value in either column are not shown.`)
    if (pts.length > 3000) warnings.push(`Only the first 3,000 of ${pts.length.toLocaleString('en-ZA')} points are drawn.`)
    if (pts.length < 10) warnings.push(`Only ${pts.length} points: any pattern is unreliable.`)
    return { ...base, xLabel: cfg.xLabel ?? xName, yLabel: cfg.yLabel ?? yName, points: pts.slice(0, 3000), warnings, zeroBased: false }
  }

  if (!rows.length) return fail('There is nothing to draw: the analysis returned no rows.')

  if (cfg.type === 'hist') {
    const edges = result.edges ?? (result.extra?.edges as number[] | undefined) ?? []
    const count = cols.find(c => c.name === 'count')
    if (!edges.length || !count) return fail('A histogram needs a distribution of one number column. Choose “Distribution” as the analysis.')
    return { ...base, categories: rows.map(r => String(r.range)), series: [{ name: 'count', values: rows.map(r => r.count as number) }], edges, xLabel: cfg.xLabel ?? '', yLabel: cfg.yLabel ?? 'Number of rows' }
  }

  // category axis = first non-number column, or the first column
  const xCol = cols.find(c => c.type !== 'number') ?? cols[0]
  let categories: string[]
  let series: Series[]
  const nums = numericCols(cols).filter(c => c.name !== xCol.name)
  if (cfg.seriesCol && cols.some(c => c.name === cfg.seriesCol) && nums.length >= 1) {
    const p = pivot(rows, xCol.name, cfg.seriesCol, nums[0].name)
    categories = p.categories
    series = p.series
  } else {
    if (!nums.length) return fail('This result has no number column to draw. Add a measure such as a count or a sum.')
    categories = rows.map(r => String(r[xCol.name] ?? ''))
    series = nums.slice(0, 8).map(c => ({ name: c.name, values: rows.map(r => (typeof r[c.name] === 'number' ? (r[c.name] as number) : null)) }))
  }

  const warnings: string[] = []
  const all = series.flatMap(s => s.values).filter((v): v is number => v !== null)
  if (cfg.type === 'pie') {
    if (series.length > 1) warnings.push(`A donut shows one measure. It is showing "${series[0].name}".`)
    series = [series[0]]
    if (series[0].values.some(v => v !== null && v < 0)) return fail('A donut cannot show negative values. Use a bar chart.')
    if (categories.length > 8) warnings.push(`${categories.length} slices is too many to read. Consider a bar chart, or filter to the biggest.`)
    if (series[0].values.every(v => !v)) return fail('Every value is zero, so there is nothing to divide up.')
  }
  if ((cfg.type === 'bar' || cfg.type === 'hbar') && categories.length > 40) warnings.push(`${categories.length} bars is too many to read: only the first 40 are drawn.`)
  if (cfg.type === 'line' && categories.length < 3) warnings.push('A line needs at least three points to show a pattern.')
  if (cfg.type === 'line' && cols.find(c => c.name === xCol.name)?.type === 'number' && !categories.every((c, i) => i === 0 || Number(c) > Number(categories[i - 1]))) warnings.push('The values on the horizontal axis are not in order, so the line may zig-zag.')
  if ((cfg.type === 'area' || cfg.type === 'bar' || cfg.type === 'hbar') && all.some(v => v < 0)) warnings.push('Some values are negative. The bars or areas are drawn from zero, so negatives point the other way.')
  if (series.length > 1) {
    const maxes = series.map(s => Math.max(...s.values.filter((v): v is number => v !== null).map(Math.abs), 0)).filter(Boolean)
    if (maxes.length > 1 && Math.max(...maxes) / Math.min(...maxes) > 100) warnings.push('These series are on very different scales (one is over 100 times the other), so the smaller ones look flat. Chart them separately.')
    if (series.length > 6) warnings.push('More than 6 series is hard to read.')
  }
  if (cfg.stacked && cfg.type !== 'bar' && cfg.type !== 'area') warnings.push('Only bar and area charts can be stacked.')
  const miss = series.reduce((a, s) => a + s.values.filter(v => v === null).length, 0)
  if (miss) warnings.push(`${miss} value${miss === 1 ? ' is' : 's are'} missing and left as a gap, not drawn as zero.`)

  return { ...base, categories: categories.slice(0, cfg.type === 'bar' || cfg.type === 'hbar' ? 40 : 400), series: series.map(s => ({ ...s, values: s.values.slice(0, cfg.type === 'bar' || cfg.type === 'hbar' ? 40 : 400) })), warnings, xLabel: cfg.xLabel ?? xCol.name, yLabel: cfg.yLabel ?? (series.length === 1 ? series[0].name : '') }
}

/** The numbers behind a chart, for the "view the underlying data" panel and for a plain-text description. */
export function chartRows(m: ChartModel): { columns: string[]; rows: (string | number | null)[][] } {
  if (m.type === 'scatter') return { columns: [m.xLabel || 'x', m.yLabel || 'y'], rows: m.points.map(p => [p.x, p.y]) }
  return { columns: [m.xLabel || 'category', ...m.series.map(s => s.name)], rows: m.categories.map((c, i) => [c, ...m.series.map(s => s.values[i])]) }
}

/** A sentence for screen readers and for the saved snapshot. It states what is plotted, not what it means. */
export function describeChart(m: ChartModel): string {
  if (m.error) return m.error
  if (m.type === 'scatter') return `Scatter plot of ${m.yLabel} against ${m.xLabel}, ${m.points.length} points.`
  const kind = CHART_TYPES.find(c => c.value === m.type)?.label ?? m.type
  const first = m.series[0]
  return `${kind} chart of ${m.series.map(s => s.name).join(', ') || 'values'} across ${m.categories.length} ${m.xLabel || 'categories'}${first ? ` (from ${m.categories[0]}: ${first.values[0] ?? 'missing'}, to ${m.categories[m.categories.length - 1]}: ${first.values[first.values.length - 1] ?? 'missing'})` : ''}.`
}
