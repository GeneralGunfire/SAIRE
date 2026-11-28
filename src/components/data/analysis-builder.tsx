import { useMemo, useRef, useState, type ReactNode } from 'react'

import { Download } from 'lucide-react'

import { btn, btnSm, Field, input, Notice, Select, textarea } from '@/components/research/ui'
import { listInvestigations } from '@/lib/research/investigations'
import { useAsync } from '@/lib/use-async'
import { buildChart, CHART_TYPES, chartRows, describeChart } from '@/lib/data/charts'
import type { Analysis, AnalysisConfig, ChartConfig, ChartType } from '@/lib/data/api'
import { cn } from '@/lib/utils'
import { analyse, aggFnsFor, applyFilters, FILTER_OPS, measureName, type AggFn, type AnalysisResult, type AnalysisSpec, type ColType, type DateBucket, type Filter, type FilterOp, type Measure, type Table, type Value } from '../../../supabase/functions/_shared/data-engine'

import { ChartView, exportChart } from './chart-view'
import { DataTable, showValue } from './data-table'

type Kind = AnalysisSpec['kind']

const KIND_LABEL: Record<Kind, { label: string; hint: string }> = {
  summary: { label: 'Summary of columns', hint: 'Counts, missing values, smallest, largest, average' },
  aggregate: { label: 'Group and total', hint: 'Count, add up or average values for each group' },
  frequency: { label: 'How often each value appears', hint: 'For one column of categories' },
  distribution: { label: 'Distribution of a number', hint: 'How the values spread out' },
  crosstab: { label: 'Cross-tabulation', hint: 'One column against another' },
  trend: { label: 'Change over time', hint: 'Needs a date column' },
  compare: { label: 'Compare two groups', hint: 'Two values of one column, side by side' },
  correlation: { label: 'Relationship between two numbers', hint: 'Needs two number columns' },
}
const FN_LABEL: Record<AggFn, string> = { count: 'count of rows', sum: 'sum', avg: 'average', median: 'median', min: 'smallest', max: 'largest', distinct: 'number of distinct values', pct: 'share of the total (%)' }
const OP_LABEL: Record<FilterOp, string> = { eq: 'is', neq: 'is not', gt: 'is more than', gte: 'is at least', lt: 'is less than', lte: 'is at most', contains: 'contains', startswith: 'starts with', in: 'is one of', between: 'is between', empty: 'is missing', notempty: 'has a value' }
const BUCKETS: { value: DateBucket; label: string }[] = [{ value: 'year', label: 'Year' }, { value: 'quarter', label: 'Quarter' }, { value: 'month', label: 'Month' }, { value: 'day', label: 'Day' }]

export function availableKinds(t: Table): Kind[] {
  const n = (ty: ColType) => t.columns.filter(c => c.type === ty).length
  const out: Kind[] = ['summary', 'aggregate', 'frequency']
  if (n('number')) out.push('distribution')
  if (t.columns.length >= 2) out.push('crosstab')
  if (n('date')) out.push('trend')
  if (t.columns.some(c => c.type === 'text' || c.type === 'boolean')) out.push('compare')
  if (n('number') >= 2) out.push('correlation')
  return out
}

function defaultSpec(kind: Kind, t: Table): AnalysisSpec {
  const first = (ty: ColType) => t.columns.find(c => c.type === ty)?.name ?? ''
  const cat = t.columns.find(c => c.type === 'text' || c.type === 'boolean')?.name ?? t.columns[0]?.name ?? ''
  const num = first('number')
  switch (kind) {
    case 'summary': return { kind }
    case 'aggregate': return { kind, groupBy: cat ? [cat] : [], measures: num ? [{ col: num, fn: 'sum' }] : [{ fn: 'count' }] }
    case 'frequency': return { kind, column: cat, limit: 20 }
    case 'distribution': return { kind, column: num, bins: 10 }
    case 'crosstab': return { kind, rowColumn: t.columns[0]?.name ?? '', columnColumn: t.columns[1]?.name ?? '', measure: { fn: 'count' } }
    case 'trend': return { kind, dateCol: first('date'), valueCol: num || undefined, fn: num ? 'sum' : 'count', bucket: 'month' }
    case 'compare': return { kind, groupCol: cat, a: '', b: '', valueCol: num || undefined, fn: num ? 'sum' : 'count' }
    case 'correlation': { const ns = t.columns.filter(c => c.type === 'number'); return { kind, x: ns[0]?.name ?? '', y: ns[1]?.name ?? '' } }
  }
}

function defaultChart(spec: AnalysisSpec): ChartConfig {
  switch (spec.kind) {
    case 'trend': return { type: 'line' }
    case 'distribution': return { type: 'hist' }
    case 'correlation': return { type: 'scatter', xCol: spec.x, yCol: spec.y }
    case 'summary': case 'crosstab': return { type: 'table' }
    default: return { type: 'bar' }
  }
}

function chartTypesFor(kind: Kind): ChartType[] {
  switch (kind) {
    case 'trend': return ['line', 'area', 'bar', 'table']
    case 'distribution': return ['hist', 'table']
    case 'correlation': return ['scatter', 'table']
    case 'summary': return ['table']
    case 'crosstab': return ['bar', 'hbar', 'line', 'area', 'table']
    default: return ['bar', 'hbar', 'pie', 'line', 'table']
  }
}

/* ---------- filters ---------- */

function FilterEditor({ table, value, onChange }: { table: Table; value: Filter[]; onChange: (f: Filter[]) => void }) {
  const names = table.columns.map(c => c.name)
  const upd = (i: number, f: Filter) => onChange(value.map((x, k) => (k === i ? f : x)))
  const parse = (raw: string, type: ColType): Value => (type === 'number' ? Number(raw.replace(/[ ,]/g, '')) : type === 'boolean' ? raw.toLowerCase() === 'true' : raw)
  return (
    <div className='space-y-2'>
      {value.map((f, i) => {
        const type = table.columns.find(c => c.name === f.column)?.type ?? 'text'
        const needs = !(f.op === 'empty' || f.op === 'notempty')
        const shown = (v: Value | Value[] | undefined) => (Array.isArray(v) ? v.join(', ') : v === undefined ? '' : String(v))
        return (
          <div key={i} className='flex flex-wrap items-center gap-2'>
            <Select aria-label='Filter column' className='w-40' value={f.column} onChange={v => { const t = table.columns.find(c => c.name === v)?.type ?? 'text'; upd(i, { column: v, op: FILTER_OPS[t][0] }) }} options={names.map(n => ({ value: n, label: n }))} />
            <Select aria-label='Filter condition' className='w-40' value={f.op} onChange={v => v && upd(i, { column: f.column, op: v })} options={FILTER_OPS[type].map(o => ({ value: o, label: OP_LABEL[o] }))} />
            {needs && <input aria-label='Filter value' className={cn(input, 'w-40')} value={shown(f.value)} onChange={e => upd(i, { ...f, value: f.op === 'in' ? e.target.value.split(',').map(s => parse(s.trim(), type)) : parse(e.target.value, type) })} />}
            {f.op === 'between' && <input aria-label='Filter upper value' className={cn(input, 'w-36')} value={shown(f.value2)} onChange={e => upd(i, { ...f, value2: parse(e.target.value, type) })} />}
            <button type='button' className={btnSm} onClick={() => onChange(value.filter((_, k) => k !== i))}>Remove</button>
          </div>
        )
      })}
      <button type='button' className={btnSm} onClick={() => onChange([...value, { column: names[0], op: FILTER_OPS[table.columns[0]?.type ?? 'text'][0] }])}>Only use some rows…</button>
    </div>
  )
}

const uniqueValues = (t: Table, col: string) => [...new Set(t.rows.map(r => r[col]).filter((v): v is string | boolean => v !== null && v !== undefined).map(String))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).slice(0, 300)

/* ---------- per-kind controls ---------- */

function Controls({ spec, onChange, table }: { spec: AnalysisSpec; onChange: (s: AnalysisSpec) => void; table: Table }) {
  const names = table.columns.map(c => c.name)
  const type = (n?: string) => table.columns.find(c => c.name === n)?.type
  const opts = (cols: string[]) => cols.map(n => ({ value: n, label: n }))
  const nums = table.columns.filter(c => c.type === 'number').map(c => c.name)
  const dates = table.columns.filter(c => c.type === 'date').map(c => c.name)
  const row = (children: ReactNode) => <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'>{children}</div>

  switch (spec.kind) {
    case 'summary':
      return row(<Field label='Column'><Select aria-label='Column' value={spec.column ?? ''} placeholder='All columns' onChange={v => onChange({ ...spec, column: v || undefined })} options={opts(names)} /></Field>)
    case 'frequency':
      return row(<>
        <Field label='Column'><Select aria-label='Column' value={spec.column} onChange={v => onChange({ ...spec, column: v })} options={opts(names)} /></Field>
        <Field label='Show the top'><input aria-label='How many values' type='number' min={1} max={200} className={input} value={spec.limit ?? 20} onChange={e => onChange({ ...spec, limit: Math.max(1, Number(e.target.value) || 20) })} /></Field>
        <label className='flex items-center gap-2 self-end pb-2 text-sm'><input type='checkbox' className='accent-[#2a2926]' checked={!!spec.includeMissing} onChange={e => onChange({ ...spec, includeMissing: e.target.checked })} /> Count missing values too</label>
      </>)
    case 'distribution':
      return row(<>
        <Field label='Number column'><Select aria-label='Number column' value={spec.column} onChange={v => onChange({ ...spec, column: v })} options={opts(nums)} /></Field>
        <Field label='Number of bands'><input aria-label='Number of bands' type='number' min={2} max={50} className={input} value={spec.bins ?? 10} onChange={e => onChange({ ...spec, bins: Math.min(50, Math.max(2, Number(e.target.value) || 10)) })} /></Field>
      </>)
    case 'correlation':
      return row(<>
        <Field label='First number column'><Select aria-label='First number column' value={spec.x} onChange={v => onChange({ ...spec, x: v })} options={opts(nums)} /></Field>
        <Field label='Second number column'><Select aria-label='Second number column' value={spec.y} onChange={v => onChange({ ...spec, y: v })} options={opts(nums)} /></Field>
      </>)
    case 'crosstab': {
      const m = spec.measure ?? { fn: 'count' as AggFn }
      return row(<>
        <Field label='Down the side'><Select aria-label='Rows' value={spec.rowColumn} onChange={v => onChange({ ...spec, rowColumn: v })} options={opts(names)} /></Field>
        <Field label='Across the top'><Select aria-label='Columns' value={spec.columnColumn} onChange={v => onChange({ ...spec, columnColumn: v })} options={opts(names.filter(n => n !== spec.rowColumn))} /></Field>
        <MeasureEditor table={table} value={m} onChange={measure => onChange({ ...spec, measure })} />
      </>)
    }
    case 'trend': {
      const fn = spec.fn ?? 'count'
      return row(<>
        <Field label='Date column'><Select aria-label='Date column' value={spec.dateCol} onChange={v => onChange({ ...spec, dateCol: v })} options={opts(dates)} /></Field>
        <Field label='Group by'><Select aria-label='Period' value={spec.bucket ?? 'month'} onChange={v => v && onChange({ ...spec, bucket: v })} options={BUCKETS} /></Field>
        <MeasureEditor table={table} value={{ col: spec.valueCol, fn }} onChange={m => onChange({ ...spec, valueCol: m.col, fn: m.fn })} />
      </>)
    }
    case 'compare': {
      const cats = table.columns.filter(c => c.type === 'text' || c.type === 'boolean').map(c => c.name)
      const vals = spec.groupCol ? uniqueValues(table, spec.groupCol) : []
      return row(<>
        <Field label='Column that splits the rows'><Select aria-label='Grouping column' value={spec.groupCol} onChange={v => onChange({ ...spec, groupCol: v, a: '', b: '' })} options={opts(cats)} /></Field>
        <Field label='First group'><Select aria-label='First group' value={spec.a} placeholder='Choose…' onChange={v => onChange({ ...spec, a: v })} options={vals.map(v => ({ value: v, label: v }))} /></Field>
        <Field label='Second group'><Select aria-label='Second group' value={spec.b} placeholder='Choose…' onChange={v => onChange({ ...spec, b: v })} options={vals.filter(v => v !== spec.a).map(v => ({ value: v, label: v }))} /></Field>
        <MeasureEditor table={table} value={{ col: spec.valueCol, fn: spec.fn ?? 'count' }} onChange={m => onChange({ ...spec, valueCol: m.col, fn: m.fn })} />
      </>)
    }
    case 'aggregate': {
      const groupNames = spec.groupBy.map(g => (typeof g === 'string' ? g : g.col))
      const toggle = (n: string, on: boolean) => onChange({ ...spec, groupBy: on ? [...spec.groupBy, type(n) === 'date' ? { col: n, bucket: 'month' as DateBucket } : n] : spec.groupBy.filter(g => (typeof g === 'string' ? g : g.col) !== n) })
      return (
        <div className='space-y-4'>
          <Field label='Group by' hint='One row for each group. Choose none to total everything.'>
            <div className='flex flex-wrap gap-x-5 gap-y-1.5'>
              {names.map(n => (
                <span key={n} className='flex items-center gap-1.5 text-sm'>
                  <label className='flex items-center gap-1.5'><input type='checkbox' className='accent-[#2a2926]' checked={groupNames.includes(n)} onChange={e => toggle(n, e.target.checked)} /> {n}</label>
                  {type(n) === 'date' && groupNames.includes(n) && (
                    <Select aria-label={`Period for ${n}`} className='h-7 w-28 text-xs' value={(spec.groupBy.find(g => typeof g !== 'string' && g.col === n) as { bucket?: DateBucket } | undefined)?.bucket ?? 'month'} onChange={v => v && onChange({ ...spec, groupBy: spec.groupBy.map(g => (typeof g !== 'string' && g.col === n ? { col: n, bucket: v } : g)) })} options={BUCKETS} />
                  )}
                </span>
              ))}
            </div>
          </Field>
          <div className='space-y-2'>
            <p className='text-sm font-medium'>Calculate</p>
            {spec.measures.map((m, i) => (
              <div key={i} className='flex flex-wrap items-end gap-3'>
                <MeasureEditor table={table} value={m} onChange={nm => onChange({ ...spec, measures: spec.measures.map((x, k) => (k === i ? nm : x)) })} />
                {spec.measures.length > 1 && <button type='button' className={btnSm} onClick={() => onChange({ ...spec, measures: spec.measures.filter((_, k) => k !== i) })}>Remove</button>}
              </div>
            ))}
            {spec.measures.length < 4 && <button type='button' className={btnSm} onClick={() => onChange({ ...spec, measures: [...spec.measures, { fn: 'count' }] })}>Add another calculation</button>}
          </div>
          <Field label='Order'>
            <Select aria-label='Order' className='w-64' value={spec.sort ? `${spec.sort.dir}` : ''} placeholder='By group' onChange={v => onChange({ ...spec, sort: v ? { by: measureName(spec.measures[0]), dir: v as 'asc' | 'desc' } : undefined })} options={[{ value: 'desc', label: 'Biggest first' }, { value: 'asc', label: 'Smallest first' }]} />
          </Field>
        </div>
      )
    }
  }
}

function MeasureEditor({ table, value, onChange }: { table: Table; value: Measure; onChange: (m: Measure) => void }) {
  const t = table.columns.find(c => c.name === value.col)?.type
  const fns = aggFnsFor(value.col ? t : undefined)
  return (
    <>
      <Field label='Column to calculate on'>
        <Select aria-label='Column to calculate on' value={value.col ?? ''} placeholder='(count the rows)' onChange={v => { const nt = table.columns.find(c => c.name === v)?.type; const ok = v ? aggFnsFor(nt).includes(value.fn) : value.fn === 'count' || value.fn === 'pct'; onChange({ ...value, col: v || undefined, fn: ok ? value.fn : v && nt === 'number' ? 'sum' : 'count' }) }} options={table.columns.map(c => ({ value: c.name, label: c.name }))} />
      </Field>
      <Field label='Calculation'><Select aria-label='Calculation' value={value.fn} onChange={v => v && onChange({ ...value, fn: v })} options={fns.map(f => ({ value: f, label: FN_LABEL[f] }))} /></Field>
    </>
  )
}

/* ---------- the builder ---------- */

export type BuilderResult = { config: AnalysisConfig; result: AnalysisResult; chart: ReturnType<typeof buildChart> }

export function AnalysisBuilder({ table, initial, saved, onSave, extraActions }: {
  table: Table
  initial?: AnalysisConfig
  saved?: Pick<Analysis, 'title' | 'interpretation' | 'investigation_id' | 'notes'>
  onSave: (out: BuilderResult & { title: string; interpretation: string; investigation_id: string | null; notes: string }) => Promise<unknown>
  extraActions?: ReactNode
}) {
  const kinds = useMemo(() => availableKinds(table), [table])
  const [spec, setSpec] = useState<AnalysisSpec>(() => initial?.spec ?? defaultSpec('summary', table))
  const [filters, setFilters] = useState<Filter[]>(initial?.filters ?? [])
  const [chartCfg, setChartCfg] = useState<ChartConfig>(() => initial?.chart ?? defaultChart(initial?.spec ?? defaultSpec('summary', table)))
  const [mode, setMode] = useState<'table' | 'chart'>(initial?.mode ?? 'table')
  const [title, setTitle] = useState(saved?.title ?? '')
  const [interp, setInterp] = useState(saved?.interpretation ?? '')
  const [notes, setNotes] = useState(saved?.notes ?? '')
  const [inv, setInv] = useState(saved?.investigation_id ?? '')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [showData, setShowData] = useState(false)
  const svg = useRef<SVGSVGElement>(null)
  const invs = useAsync(() => listInvestigations({ sort: 'title' }), [])

  const fullSpec = useMemo(() => (filters.length && spec.kind !== 'aggregate' ? { ...spec, filters } : spec.kind === 'aggregate' ? { ...spec, filters: filters.length ? filters : undefined } : spec) as AnalysisSpec, [spec, filters])
  const run = useMemo(() => {
    try { return { result: analyse(table, fullSpec), error: null as string | null } } catch (e) { return { result: null, error: e instanceof Error ? e.message : 'The analysis could not be run.' } }
  }, [table, fullSpec])
  const rowsUsed = useMemo(() => (filters.length ? applyFilters(table, filters).length : table.rows.length), [table, filters])

  const cfg: AnalysisConfig = { mode, spec: fullSpec, chart: { ...chartCfg }, filters: filters.length ? filters : undefined }
  const chart = useMemo(() => (run.result ? buildChart(run.result, chartCfg, { columns: table.columns, rows: applyFilters(table, filters) }) : null), [run.result, chartCfg, table, filters])
  const built = run.result && chart ? { config: cfg, result: run.result, chart } : null

  const switchKind = (k: Kind) => {
    const s = defaultSpec(k, table)
    setSpec(s); setChartCfg(defaultChart(s)); setMode(k === 'summary' ? 'table' : 'chart')
  }
  const changeSpec = (s: AnalysisSpec) => {
    setSpec(s)
    if (s.kind === 'correlation') setChartCfg(c => ({ ...c, xCol: s.x, yCol: s.y }))
  }
  const allowed = chartTypesFor(spec.kind)

  const save = async () => {
    if (!built) return
    setSaving(true); setMsg(null)
    try {
      await onSave({ ...built, title, interpretation: interp, notes, investigation_id: inv || null })
      setMsg({ tone: 'ok', text: 'Saved.' })
    } catch (e) {
      setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'It could not be saved.' })
    } finally { setSaving(false) }
  }

  const res = run.result
  return (
    <div className='space-y-6'>
      <section className='space-y-4'>
        <Field label='What do you want to find out?'>
          <Select aria-label='Kind of analysis' value={spec.kind} onChange={v => v && switchKind(v)} options={kinds.map(k => ({ value: k, label: `${KIND_LABEL[k].label} — ${KIND_LABEL[k].hint}` }))} />
        </Field>
        <Controls spec={spec} onChange={changeSpec} table={table} />
        <FilterEditor table={table} value={filters} onChange={setFilters} />
        {filters.length > 0 && <p className='text-muted-foreground text-xs'>Using {rowsUsed.toLocaleString('en-ZA')} of {table.rows.length.toLocaleString('en-ZA')} rows.</p>}
      </section>

      {run.error && <Notice>{run.error}</Notice>}
      {res && (
        <section className='space-y-4' aria-label='Result'>
          {(res.warnings.length > 0 || res.notes.length > 0) && (
            <ul className='space-y-1 text-sm'>
              {res.warnings.map((w, i) => <li key={`w${i}`} className='text-blue-800'>⚠ {w}</li>)}
              {res.notes.map((n, i) => <li key={`n${i}`} className='text-muted-foreground'>{n}</li>)}
            </ul>
          )}

          <div className='flex flex-wrap items-center gap-2' role='group' aria-label='How to show the result'>
            <button type='button' aria-pressed={mode === 'table'} onClick={() => setMode('table')} className={cn(btnSm, mode === 'table' && 'bg-primary text-primary-foreground hover:bg-primary')}>Table</button>
            <button type='button' aria-pressed={mode === 'chart'} onClick={() => { setMode('chart'); if (chartCfg.type === 'table') setChartCfg(defaultChart(spec).type === 'table' ? { ...chartCfg, type: allowed.find(t => t !== 'table') ?? 'bar' } : defaultChart(spec)) }} className={cn(btnSm, mode === 'chart' && 'bg-primary text-primary-foreground hover:bg-primary')}>Chart</button>
          </div>

          {mode === 'chart' && chart && (
            <div className='space-y-3'>
              <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
                <Field label='Chart type'><Select aria-label='Chart type' value={allowed.includes(chartCfg.type) ? chartCfg.type : allowed[0]} onChange={v => v && setChartCfg(c => ({ ...c, type: v }))} options={CHART_TYPES.filter(c => allowed.includes(c.value) && c.value !== 'table').map(c => ({ value: c.value, label: c.label }))} /></Field>
                <Field label='Chart title'><input aria-label='Chart title' className={input} value={chartCfg.title ?? ''} onChange={e => setChartCfg(c => ({ ...c, title: e.target.value }))} /></Field>
                <Field label='Horizontal axis label'><input aria-label='Horizontal axis label' className={input} value={chartCfg.xLabel ?? ''} onChange={e => setChartCfg(c => ({ ...c, xLabel: e.target.value }))} /></Field>
                <Field label='Vertical axis label'><input aria-label='Vertical axis label' className={input} value={chartCfg.yLabel ?? ''} onChange={e => setChartCfg(c => ({ ...c, yLabel: e.target.value }))} /></Field>
                <Field label='Unit'><Select aria-label='Unit' value={chartCfg.unit ?? ''} placeholder='None' onChange={v => setChartCfg(c => ({ ...c, unit: v }))} options={[{ value: 'R', label: 'Rand (R)' }, { value: '%', label: 'Percent (%)' }]} /></Field>
                {res.columns.filter(c => c.type !== 'number').length >= 2 && spec.kind === 'aggregate' && (
                  <Field label='Split into series by'><Select aria-label='Series column' value={chartCfg.seriesCol ?? ''} placeholder='No split' onChange={v => setChartCfg(c => ({ ...c, seriesCol: v || undefined }))} options={res.columns.filter(c => c.type !== 'number').slice(1).map(c => ({ value: c.name, label: c.name }))} /></Field>
                )}
                {(chartCfg.type === 'bar' || chartCfg.type === 'area') && <label className='flex items-center gap-2 self-end pb-2 text-sm'><input type='checkbox' className='accent-[#2a2926]' checked={!!chartCfg.stacked} onChange={e => setChartCfg(c => ({ ...c, stacked: e.target.checked }))} /> Stack the series</label>}
              </div>
              {chart.error ? <Notice>{chart.error}</Notice> : (
                <>
                  {chart.warnings.length > 0 && <ul className='space-y-1 text-sm text-blue-800'>{chart.warnings.map((w, i) => <li key={i}>⚠ {w}</li>)}</ul>}
                  <div className='rounded-xl border bg-white p-4'>
                    <ChartView ref={svg} model={chart} stacked={chartCfg.stacked} />
                    <p className='text-muted-foreground mt-2 text-xs'>{describeChart(chart)}</p>
                  </div>
                  <div className='flex flex-wrap gap-2'>
                    <button type='button' className={btnSm} onClick={() => svg.current && void exportChart(svg.current, chart.title || 'chart', 'png')}><Download className='size-3.5' aria-hidden='true' /> PNG</button>
                    <button type='button' className={btnSm} onClick={() => svg.current && void exportChart(svg.current, chart.title || 'chart', 'svg')}><Download className='size-3.5' aria-hidden='true' /> SVG</button>
                    <button type='button' className={btnSm} onClick={() => setShowData(s => !s)}>{showData ? 'Hide' : 'Show'} the numbers behind it</button>
                  </div>
                  {showData && <ChartNumbers chart={chart} />}
                </>
              )}
            </div>
          )}

          {mode === 'table' && <ResultTable result={res} />}
        </section>
      )}

      {built && (
        <section className='space-y-4 border-t pt-6' aria-label='Save this analysis'>
          <h3 className='text-sm font-semibold'>Save this analysis</h3>
          <div className='grid gap-4 sm:grid-cols-2'>
            <Field label='Title' htmlFor='an-title'><input id='an-title' className={input} value={title} onChange={e => setTitle(e.target.value)} placeholder='For example: Spending by province, 2019–2023' /></Field>
            <Field label='Investigation' hint='Optional. Link it to the work it supports.' htmlFor='an-inv'>
              <Select id='an-inv' value={inv} onChange={setInv} placeholder='None' options={(invs.data ?? []).map(i => ({ value: i.id, label: i.title.slice(0, 70) }))} />
            </Field>
            <Field label='What this shows' hint='Your own reading, in your words. Say what it does not show.' className='sm:col-span-2' htmlFor='an-int'><textarea id='an-int' rows={3} className={textarea} value={interp} onChange={e => setInterp(e.target.value)} /></Field>
            <Field label='Method notes' hint='Anything a reader needs to reproduce or trust this.' className='sm:col-span-2' htmlFor='an-notes'><textarea id='an-notes' rows={2} className={textarea} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
          </div>
          <div className='flex flex-wrap items-center gap-3'>
            <button type='button' className={btn} disabled={saving || !title.trim()} onClick={save}>{saving ? 'Saving…' : saved ? 'Save changes' : 'Save analysis'}</button>
            {extraActions}
            {msg && <span className={cn('text-sm', msg.tone === 'error' && 'text-destructive')} role={msg.tone === 'error' ? 'alert' : 'status'}>{msg.text}</span>}
          </div>
          <p className='text-muted-foreground text-xs'>Saving keeps these settings and a copy of the result as it is now. If the dataset changes later, you will be told the saved result is out of date.</p>
        </section>
      )}
    </div>
  )
}

export function ResultTable({ result }: { result: Pick<AnalysisResult, 'columns' | 'rows'> }) {
  if (result.rows.length > 60) return <DataTable columns={result.columns} rows={result.rows} height={420} caption='Result' />
  return (
    <div className='overflow-x-auto rounded-lg border bg-white'>
      <table className='w-full text-sm'>
        <thead className='bg-secondary/60 text-left text-xs'><tr>{result.columns.map(c => <th key={c.name} className={cn('px-3 py-2 font-medium whitespace-nowrap', c.type === 'number' && 'text-right')}>{c.name}</th>)}</tr></thead>
        <tbody className='divide-y'>
          {result.rows.map((r, i) => <tr key={i}>{result.columns.map(c => <td key={c.name} className={cn('px-3 py-1.5 whitespace-nowrap', c.type === 'number' && 'text-right tabular-nums', (r[c.name] === null || r[c.name] === undefined) && 'text-muted-foreground/50')}>{r[c.name] === null || r[c.name] === undefined ? '—' : showValue(r[c.name], c.type)}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  )
}

function ChartNumbers({ chart }: { chart: ReturnType<typeof buildChart> }) {
  const d = chartRows(chart)
  return (
    <div className='max-h-72 overflow-auto rounded-lg border bg-white'>
      <table className='w-full text-sm'>
        <thead className='bg-secondary/60 sticky top-0 text-left text-xs'><tr>{d.columns.map(c => <th key={c} className='px-3 py-2 font-medium'>{c}</th>)}</tr></thead>
        <tbody className='divide-y'>{d.rows.slice(0, 500).map((r, i) => <tr key={i}>{r.map((v, k) => <td key={k} className='px-3 py-1.5 tabular-nums'>{v === null ? '—' : typeof v === 'number' ? showValue(v) : v}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

