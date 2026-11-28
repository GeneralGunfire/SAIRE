import { useMemo, useRef, useState } from 'react'

import { ArrowDown, ArrowUp } from 'lucide-react'

import { input } from '@/components/research/ui'
import type { ColumnInfo, Row, Value } from '../../../supabase/functions/_shared/data-engine'
import { cn } from '@/lib/utils'

const ROW_H = 34
const TYPE_LABEL = { number: '123', text: 'Abc', date: 'Date', boolean: 'T/F' } as const

export const showValue = (v: Value | undefined, type?: string): string => {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return Number.isInteger(v) ? v.toLocaleString('en-ZA') : String(Math.round(v * 10000) / 10000)
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  return type === 'date' ? v.slice(0, 10) : v
}

/**
 * A table that only draws the rows on screen, so 200,000 rows scroll smoothly. Sorting and searching here are for
 * looking at the data: they never change the dataset (use a step in "Prepare" for that).
 */
export function DataTable({ columns, rows, height = 520, search = true, caption }: { columns: ColumnInfo[]; rows: Row[]; height?: number; search?: boolean; caption?: string }) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<{ col: string; dir: 'asc' | 'desc' } | null>(null)
  const [top, setTop] = useState(0)
  const box = useRef<HTMLDivElement>(null)

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase()
    let r = term ? rows.filter(row => columns.some(c => showValue(row[c.name], c.type).toLowerCase().includes(term))) : rows
    if (sort) {
      const k = sort.col, m = sort.dir === 'asc' ? 1 : -1
      r = [...r].sort((a, b) => {
        const x = a[k], y = b[k]
        if (x === null || x === undefined) return y === null || y === undefined ? 0 : 1 // missing always last
        if (y === null || y === undefined) return -1
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true })) * m
      })
    }
    return r
  }, [rows, columns, q, sort])

  const first = Math.max(0, Math.floor(top / ROW_H) - 8)
  const count = Math.ceil(height / ROW_H) + 16
  const slice = shown.slice(first, first + count)
  const widths = columns.map(c => (c.type === 'number' || c.type === 'date' || c.type === 'boolean' ? 130 : Math.min(320, Math.max(140, c.name.length * 9 + 40))))
  const total = widths.reduce((a, b) => a + b, 56)

  const cycle = (col: string) => setSort(s => (s?.col !== col ? { col, dir: 'asc' } : s.dir === 'asc' ? { col, dir: 'desc' } : null))

  return (
    <div>
      {search && (
        <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
          <input type='search' aria-label='Search the rows' className={cn(input, 'h-9 max-w-xs')} placeholder='Search every column' value={q} onChange={e => { setQ(e.target.value); box.current?.scrollTo({ top: 0 }) }} />
          <p className='text-muted-foreground text-xs'>
            {shown.length === rows.length ? `${rows.length.toLocaleString('en-ZA')} rows` : `${shown.length.toLocaleString('en-ZA')} of ${rows.length.toLocaleString('en-ZA')} rows`}
            {sort ? ` · sorted by ${sort.col}` : ''}
            <span className='sr-only'> Viewing only: sorting and searching here do not change the dataset.</span>
          </p>
        </div>
      )}
      <div ref={box} onScroll={e => setTop(e.currentTarget.scrollTop)} style={{ height }} className='overflow-auto rounded-lg border bg-white' role='region' aria-label={caption ?? 'Data table'} tabIndex={0}>
        <div style={{ width: total }} role='table' aria-rowcount={shown.length + 1}>
          <div role='row' className='bg-secondary/60 sticky top-0 z-10 flex border-b text-xs font-medium'>
            <div role='columnheader' className='text-muted-foreground flex shrink-0 items-center justify-end px-2' style={{ width: 56, height: ROW_H }}>#</div>
            {columns.map((c, i) => (
              <button
                key={c.name}
                type='button'
                role='columnheader'
                aria-sort={sort?.col === c.name ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                onClick={() => cycle(c.name)}
                title={`${c.name} (${c.type}). Click to sort.`}
                className={cn('hover:bg-secondary flex shrink-0 items-center gap-1.5 truncate px-3 text-left', c.type === 'number' && 'justify-end text-right')}
                style={{ width: widths[i], height: ROW_H }}
              >
                <span className='text-muted-foreground font-normal'>{TYPE_LABEL[c.type]}</span>
                <span className='truncate'>{c.name}</span>
                {sort?.col === c.name && (sort.dir === 'asc' ? <ArrowUp className='size-3 shrink-0' /> : <ArrowDown className='size-3 shrink-0' />)}
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className='text-muted-foreground p-6 text-sm'>{rows.length === 0 ? 'This table has no rows.' : 'No rows match the search.'}</p>
          ) : (
            <div style={{ height: shown.length * ROW_H, position: 'relative' }}>
              {slice.map((row, k) => {
                const idx = first + k
                return (
                  <div key={idx} role='row' className={cn('absolute left-0 flex border-b text-sm', idx % 2 && 'bg-secondary/20')} style={{ top: idx * ROW_H, height: ROW_H }}>
                    <div role='cell' className='text-muted-foreground flex shrink-0 items-center justify-end px-2 text-xs' style={{ width: 56 }}>{idx + 1}</div>
                    {columns.map((c, i) => {
                      const v = row[c.name]
                      const missing = v === null || v === undefined
                      return (
                        <div key={c.name} role='cell' className={cn('flex shrink-0 items-center truncate px-3', c.type === 'number' && 'justify-end tabular-nums', missing && 'text-muted-foreground/50')} style={{ width: widths[i] }} title={missing ? 'Missing' : showValue(v, c.type)}>
                          <span className='truncate'>{missing ? '—' : showValue(v, c.type)}</span>
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
