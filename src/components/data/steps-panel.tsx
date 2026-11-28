import { useMemo, useState } from 'react'

import { Undo2, X } from 'lucide-react'

import { btn, btnGhost, btnSm, Field, input, Notice, Select } from '@/components/research/ui'
import { cn } from '@/lib/utils'
import { aggFnsFor, applyStep, checkFormula, describeStep, FILTER_OPS, type AggFn, type ColType, type FilterOp, type Measure, type Step, type StepResult, type Table, type Value } from '../../../supabase/functions/_shared/data-engine'

const OPS: { value: Step['op']; label: string; hint: string }[] = [
  { value: 'filter', label: 'Keep only some rows', hint: 'Keep rows that match a condition' },
  { value: 'dedupe', label: 'Remove duplicate rows', hint: 'Keep the first of each repeated row' },
  { value: 'fill', label: 'Handle missing values', hint: 'Fill them in, or remove those rows' },
  { value: 'cast', label: 'Change a column’s type', hint: 'For example text to number' },
  { value: 'rename', label: 'Rename a column', hint: '' },
  { value: 'sort', label: 'Sort', hint: '' },
  { value: 'calc', label: 'Add a calculated column', hint: 'A formula using other columns' },
  { value: 'drop', label: 'Remove columns', hint: '' },
  { value: 'trim', label: 'Trim extra spaces', hint: 'In text columns' },
  { value: 'aggregate', label: 'Summarise into groups', hint: 'Replaces the rows with one row per group' },
]
const OP_LABEL: Record<FilterOp, string> = { eq: 'is', neq: 'is not', gt: 'is more than', gte: 'is at least', lt: 'is less than', lte: 'is at most', contains: 'contains', startswith: 'starts with', in: 'is one of', between: 'is between', empty: 'is missing', notempty: 'has a value' }
const FN_LABEL: Record<AggFn, string> = { count: 'count of rows', sum: 'sum', avg: 'average', median: 'median', min: 'smallest', max: 'largest', distinct: 'number of distinct values', pct: 'share of the total (%)' }

function Pick({ columns, value, onChange, label }: { columns: string[]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  return (
    <fieldset className='max-h-40 overflow-auto rounded-lg border bg-white p-2'>
      <legend className='sr-only'>{label}</legend>
      {columns.map(c => (
        <label key={c} className='flex items-center gap-2 px-1 py-0.5 text-sm'>
          <input type='checkbox' className='accent-[#2a2926]' checked={value.includes(c)} onChange={e => onChange(e.target.checked ? [...value, c] : value.filter(x => x !== c))} /> {c}
        </label>
      ))}
    </fieldset>
  )
}

const toValue = (raw: string, type: ColType): Value => (type === 'number' ? (Number(raw.replace(/[ ,]/g, '')) as number) : type === 'boolean' ? raw.toLowerCase() === 'true' : raw)

/** Builds one step in plain controls, shows exactly what it would do, and only then adds it. */
function AddStep({ table, onAdd, onClose }: { table: Table; onAdd: (s: Step) => void; onClose: () => void }) {
  const cols = table.columns
  const names = cols.map(c => c.name)
  const [op, setOp] = useState<Step['op']>('filter')
  const [col, setCol] = useState(names[0] ?? '')
  const [col2, setCol2] = useState('')
  const [fop, setFop] = useState<FilterOp>('eq')
  const [v1, setV1] = useState('')
  const [v2, setV2] = useState('')
  const [method, setMethod] = useState<'value' | 'mean' | 'median' | 'mode' | 'zero' | 'drop'>('drop')
  const [to, setTo] = useState<ColType>('number')
  const [dir, setDir] = useState<'asc' | 'desc'>('asc')
  const [expr, setExpr] = useState('')
  const [many, setMany] = useState<string[]>([])
  const [measures, setMeasures] = useState<Measure[]>([{ fn: 'count' }])

  const type = cols.find(c => c.name === col)?.type ?? 'text'
  const step = useMemo<Step | null>(() => {
    switch (op) {
      case 'filter': {
        const needs = !(fop === 'empty' || fop === 'notempty')
        if (needs && v1.trim() === '') return null
        if (fop === 'between' && v2.trim() === '') return null
        return { op, filters: [{ column: col, op: fop, ...(needs ? { value: fop === 'in' ? v1.split(',').map(s => toValue(s.trim(), type)) : toValue(v1.trim(), type) } : {}), ...(fop === 'between' ? { value2: toValue(v2.trim(), type) } : {}) }] }
      }
      case 'dedupe': return { op, ...(many.length ? { columns: many } : {}) }
      case 'fill': return method === 'value' && v1.trim() === '' ? null : { op, column: col, method, ...(method === 'value' ? { value: toValue(v1.trim(), type) } : {}) }
      case 'cast': return { op, column: col, to }
      case 'rename': return col2.trim() ? { op, from: col, to: col2.trim() } : null
      case 'sort': return { op, column: col, dir }
      case 'calc': return col2.trim() && expr.trim() ? { op, name: col2.trim(), expr: expr.trim() } : null
      case 'drop': return many.length ? { op, columns: many } : null
      case 'trim': return { op, ...(many.length ? { columns: many } : {}) }
      case 'aggregate': return measures.length ? { op, groupBy: many, measures: measures.map(m => ({ ...m })) } : null
    }
  }, [op, col, col2, fop, v1, v2, method, to, dir, expr, many, measures, type])

  const formulaError = op === 'calc' && expr.trim() ? checkFormula(expr, names) : null
  const preview = useMemo(() => {
    if (!step || formulaError) return null
    try { return { ...applyStep(table, step), error: null as string | null } } catch (e) { return { table: null, result: null, error: e instanceof Error ? e.message : 'This step cannot be applied.' } }
  }, [step, table, formulaError])

  const numCols = cols.filter(c => c.type === 'number').map(c => c.name)
  return (
    <div className='bg-secondary/30 space-y-4 rounded-xl border p-4'>
      <div className='flex items-end justify-between gap-3'>
        <Field label='What do you want to do?' className='min-w-0 flex-1'>
          <Select aria-label='Kind of change' value={op} onChange={v => { if (v) { setOp(v); setMany([]) } }} options={OPS.map(o => ({ value: o.value, label: o.hint ? `${o.label} — ${o.hint}` : o.label }))} />
        </Field>
        <button type='button' className={btnSm} onClick={onClose}>Cancel</button>
      </div>

      {(op === 'filter' || op === 'fill' || op === 'cast' || op === 'rename' || op === 'sort') && (
        <Field label='Column'><Select aria-label='Column' value={col} onChange={v => setCol(v)} options={names.map(n => ({ value: n, label: n }))} /></Field>
      )}
      {op === 'filter' && (
        <div className='grid gap-3 sm:grid-cols-3'>
          <Select aria-label='Condition' value={fop} onChange={v => v && setFop(v)} options={FILTER_OPS[type].map(o => ({ value: o, label: OP_LABEL[o] }))} />
          {fop !== 'empty' && fop !== 'notempty' && <input aria-label='Value' className={input} placeholder={fop === 'in' ? 'a, b, c' : type === 'date' ? 'yyyy-mm-dd' : 'Value'} value={v1} onChange={e => setV1(e.target.value)} />}
          {fop === 'between' && <input aria-label='Upper value' className={input} placeholder='and' value={v2} onChange={e => setV2(e.target.value)} />}
        </div>
      )}
      {op === 'fill' && (
        <div className='grid gap-3 sm:grid-cols-2'>
          <Select aria-label='How to handle missing values' value={method} onChange={v => v && setMethod(v)} options={[
            { value: 'drop', label: 'Remove the rows' }, { value: 'value', label: 'Fill with a value I type' }, { value: 'zero', label: 'Fill with 0' },
            ...(type === 'number' ? [{ value: 'mean' as const, label: 'Fill with the average' }, { value: 'median' as const, label: 'Fill with the median' }] : []), { value: 'mode', label: 'Fill with the most common value' },
          ]} />
          {method === 'value' && <input aria-label='Fill value' className={input} value={v1} onChange={e => setV1(e.target.value)} />}
        </div>
      )}
      {op === 'cast' && <Select aria-label='New type' value={to} onChange={v => v && setTo(v)} options={[{ value: 'number', label: 'Number' }, { value: 'text', label: 'Text' }, { value: 'date', label: 'Date' }, { value: 'boolean', label: 'True / false' }]} />}
      {op === 'rename' && <input aria-label='New name' className={input} placeholder='New name' value={col2} onChange={e => setCol2(e.target.value)} />}
      {op === 'sort' && <Select aria-label='Direction' value={dir} onChange={v => v && setDir(v)} options={[{ value: 'asc', label: 'Lowest first (A to Z)' }, { value: 'desc', label: 'Highest first (Z to A)' }]} />}
      {op === 'calc' && (
        <div className='space-y-3'>
          <input aria-label='Name of the new column' className={input} placeholder='Name of the new column' value={col2} onChange={e => setCol2(e.target.value)} />
          <input aria-label='Formula' className={cn(input, 'font-mono')} placeholder='[Amount] / [Population] * 100' value={expr} onChange={e => setExpr(e.target.value)} />
          <p className='text-muted-foreground text-xs'>Write column names in square brackets. You can use + − × ÷ ( ), and round, abs, sqrt, log, min, max, upper, lower, trim, length, year, month, concat, if, isblank.</p>
          {formulaError && <Notice>{formulaError}</Notice>}
        </div>
      )}
      {(op === 'dedupe' || op === 'trim') && (
        <Field label={op === 'dedupe' ? 'Rows are duplicates when these columns match' : 'Columns to trim'} hint={op === 'dedupe' ? 'Choose none to compare every column.' : 'Choose none to trim every text column.'}><Pick columns={names} value={many} onChange={setMany} label='Columns' /></Field>
      )}
      {op === 'drop' && <Field label='Columns to remove'><Pick columns={names} value={many} onChange={setMany} label='Columns' /></Field>}
      {op === 'aggregate' && (
        <div className='space-y-3'>
          <Field label='Group by' hint='One row is made for each combination. Choose none to summarise everything into one row.'><Pick columns={names} value={many} onChange={setMany} label='Group by' /></Field>
          <div className='space-y-2'>
            <p className='text-sm font-medium'>Calculate</p>
            {measures.map((m, i) => {
              const t = cols.find(c => c.name === m.col)?.type
              return (
                <div key={i} className='flex flex-wrap gap-2'>
                  <Select aria-label='Column to calculate on' className='w-48' value={m.col ?? ''} placeholder='(rows)' onChange={v => setMeasures(ms => ms.map((x, k) => (k === i ? { fn: v ? (aggFnsFor(cols.find(c => c.name === v)?.type).includes(x.fn) ? x.fn : 'count') : 'count', col: v || undefined } : x)))} options={names.map(n => ({ value: n, label: n }))} />
                  <Select aria-label='Calculation' className='w-56' value={m.fn} onChange={v => v && setMeasures(ms => ms.map((x, k) => (k === i ? { ...x, fn: v } : x)))} options={aggFnsFor(m.col ? t : undefined).map(f => ({ value: f, label: FN_LABEL[f] }))} />
                  {measures.length > 1 && <button type='button' aria-label='Remove this calculation' className={btnSm} onClick={() => setMeasures(ms => ms.filter((_, k) => k !== i))}><X className='size-3.5' /></button>}
                </div>
              )
            })}
            {measures.length < 4 && <button type='button' className={btnSm} onClick={() => setMeasures(ms => [...ms, { fn: 'count' }])}>Add another calculation</button>}
            {numCols.length === 0 && <p className='text-muted-foreground text-xs'>This table has no number columns, so only counts are possible.</p>}
          </div>
        </div>
      )}

      {preview?.error && <Notice>{preview.error}</Notice>}
      {preview && !preview.error && preview.result && (
        <div className='rounded-lg border bg-white px-3 py-2 text-sm' aria-live='polite'>
          <p className='font-medium'>{step && describeStep(step)}</p>
          <p className='text-muted-foreground mt-0.5 text-xs'>{preview.result.note} Rows: {preview.result.rowsBefore.toLocaleString('en-ZA')} → {preview.result.rowsAfter.toLocaleString('en-ZA')}.</p>
        </div>
      )}
      <div className='flex justify-end'>
        <button type='button' className={btn} disabled={!step || !!preview?.error || !!formulaError} onClick={() => step && onAdd(step)}>Add this step</button>
      </div>
    </div>
  )
}

/**
 * The working copy's history in plain words. The stored original is never changed: removing a step puts that change
 * back, and "Save as a new dataset" freezes the result as a separate dataset.
 */
export function StepsPanel({ table, steps, results, failedAt, onChange, busy, readOnly }: { table: Table; steps: Step[]; results: StepResult[]; failedAt: number | null; onChange: (s: Step[]) => void; busy?: boolean; readOnly?: boolean }) {
  const [adding, setAdding] = useState(false)
  return (
    <div className='space-y-4'>
      {steps.length === 0 ? (
        <p className='text-muted-foreground text-sm'>No changes yet. The data is exactly as it was imported.</p>
      ) : (
        <ol className='divide-y rounded-xl border bg-white'>
          {steps.map((s, i) => {
            const r = results[i]
            const bad = failedAt === i || r?.error
            return (
              <li key={i} className='flex items-start gap-3 px-4 py-3'>
                <span className='bg-secondary mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-medium'>{i + 1}</span>
                <div className='min-w-0 flex-1 text-sm'>
                  <p className={cn('font-medium', bad && 'text-destructive')}>{describeStep(s)}</p>
                  <p className={cn('mt-0.5 text-xs', bad ? 'text-destructive' : 'text-muted-foreground')}>{r?.error ?? (r ? `${r.note} Rows: ${r.rowsBefore.toLocaleString('en-ZA')} → ${r.rowsAfter.toLocaleString('en-ZA')}.` : 'Not applied because an earlier step failed.')}</p>
                </div>
                {!readOnly && <button type='button' disabled={busy} className='text-muted-foreground hover:text-foreground text-xs underline underline-offset-4' onClick={() => onChange(steps.filter((_, k) => k !== i))}>Remove</button>}
              </li>
            )
          })}
        </ol>
      )}
      {failedAt !== null && <Notice>Step {failedAt + 1} could not be applied, so the steps after it were not run. Remove it or fix what it depends on.</Notice>}
      {!readOnly && (adding ? (
        <AddStep table={table} onClose={() => setAdding(false)} onAdd={s => { onChange([...steps, s]); setAdding(false) }} />
      ) : (
        <div className='flex flex-wrap gap-2'>
          <button type='button' className={btn} disabled={busy} onClick={() => setAdding(true)}>Add a step</button>
          {steps.length > 0 && <button type='button' className={btnGhost} disabled={busy} onClick={() => onChange(steps.slice(0, -1))}><Undo2 className='size-4' aria-hidden='true' /> Undo the last step</button>}
          {steps.length > 1 && <button type='button' className={btnGhost} disabled={busy} onClick={() => onChange([])}>Back to the original data</button>}
        </div>
      ))}
    </div>
  )
}
