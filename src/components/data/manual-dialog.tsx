import { useState } from 'react'

import { Plus, X } from 'lucide-react'

import { btn, btnGhost, btnSm, Field, input, Notice, Select, textarea, useAction } from '@/components/research/ui'
import { Dialog } from '@/components/ui/dialog'
import { createDataset } from '@/lib/data/api'
import { cn } from '@/lib/utils'
import { convertValue, isMissingToken, type ColType, type Row, type Value } from '../../../supabase/functions/_shared/data-engine'

type Col = { name: string; type: ColType }
const TYPES: { value: ColType; label: string }[] = [{ value: 'text', label: 'Text' }, { value: 'number', label: 'Number' }, { value: 'date', label: 'Date' }, { value: 'boolean', label: 'True / false' }]

/** Type a small dataset in by hand: you define the columns, then enter the rows. Every cell is checked against its column's type. */
export function ManualDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const act = useAction()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [source, setSource] = useState('')
  const [cols, setCols] = useState<Col[]>([{ name: '', type: 'text' }, { name: '', type: 'number' }])
  const [cells, setCells] = useState<string[][]>([['', ''], ['', ''], ['', '']])

  const reset = () => { setTitle(''); setDescription(''); setSource(''); setCols([{ name: '', type: 'text' }, { name: '', type: 'number' }]); setCells([['', ''], ['', ''], ['', '']]); act.clear() }
  const close = () => { reset(); onClose() }

  const names = cols.map(c => c.name.trim())
  const dupe = names.find((n, i) => n && names.indexOf(n) !== i)
  const problems: string[] = []
  if (cols.some(c => !c.name.trim())) problems.push('Every column needs a name.')
  if (dupe) problems.push(`Two columns are called "${dupe}".`)
  const rows: Row[] = []
  let bad = 0
  const badExamples: string[] = []
  cells.forEach(r => {
    if (r.every(c => !c.trim())) return
    const row: Row = {}
    cols.forEach((c, i) => {
      const raw = r[i] ?? ''
      let v: Value | undefined = isMissingToken(raw) ? null : convertValue(raw, c.type)
      if (v === undefined) { bad++; if (badExamples.length < 3) badExamples.push(`“${raw}” in ${c.name || `column ${i + 1}`}`); v = null }
      row[c.name.trim() || `Column ${i + 1}`] = v
    })
    rows.push(row)
  })
  if (bad) problems.push(`${bad} value${bad === 1 ? '' : 's'} do not match their column's type: ${badExamples.join(', ')}.`)
  if (!rows.length) problems.push('Enter at least one row.')

  const setCell = (r: number, c: number, v: string) => setCells(g => g.map((row, i) => (i === r ? row.map((x, k) => (k === c ? v : x)) : row)))
  const addCol = () => { setCols(c => [...c, { name: '', type: 'text' }]); setCells(g => g.map(r => [...r, ''])) }
  const delCol = (i: number) => { setCols(c => c.filter((_, k) => k !== i)); setCells(g => g.map(r => r.filter((_, k) => k !== i))) }

  const create = async () => {
    const id = await act.run(() => createDataset({ title, description, source_name: source, data_type: 'manual', import_notes: [{ level: 'info', text: 'Entered by hand in SAIRE.' }] }, { columns: cols.map(c => ({ name: c.name.trim(), type: c.type })), rows }))
    if (id) { reset(); onCreated(id) }
  }

  return (
    <Dialog open={open} onClose={close} title='Enter data by hand' size='xl' notice={act.error ? <Notice>{act.error}</Notice> : undefined}
      footer={<><button type='button' className={btnGhost} onClick={close}>Cancel</button><button type='button' className={btn} disabled={act.pending || !title.trim() || problems.length > 0} onClick={create}>{act.pending ? 'Creating…' : 'Create dataset'}</button></>}>
      <div className='space-y-5'>
        <div className='grid gap-4 sm:grid-cols-2'>
          <Field label='Name' htmlFor='md-title'><input id='md-title' className={input} value={title} onChange={e => setTitle(e.target.value)} /></Field>
          <Field label='Where the numbers come from' htmlFor='md-src'><input id='md-src' className={input} value={source} onChange={e => setSource(e.target.value)} placeholder='A report, a table, a person' /></Field>
          <Field label='Description' className='sm:col-span-2' htmlFor='md-desc'><textarea id='md-desc' rows={2} className={textarea} value={description} onChange={e => setDescription(e.target.value)} /></Field>
        </div>
        <div className='overflow-x-auto rounded-lg border'>
          <table className='w-full min-w-[480px] text-sm'>
            <thead className='bg-secondary/60 align-top'>
              <tr>
                {cols.map((c, i) => (
                  <th key={i} className='min-w-40 p-2 text-left font-normal'>
                    <div className='flex items-center gap-1'>
                      <input aria-label={`Name of column ${i + 1}`} className={cn(input, 'h-8')} placeholder='Column name' value={c.name} onChange={e => setCols(cs => cs.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
                      {cols.length > 1 && <button type='button' aria-label={`Remove column ${i + 1}`} className='hover:bg-secondary grid size-8 shrink-0 place-items-center rounded-md' onClick={() => delCol(i)}><X className='size-3.5' /></button>}
                    </div>
                    <Select aria-label={`Type of column ${i + 1}`} className='mt-1 h-8 text-xs' value={c.type} onChange={v => v && setCols(cs => cs.map((x, k) => (k === i ? { ...x, type: v } : x)))} options={TYPES} />
                  </th>
                ))}
                <th className='w-10 p-2'><button type='button' aria-label='Add a column' className='hover:bg-secondary grid size-8 place-items-center rounded-md' onClick={addCol}><Plus className='size-4' /></button></th>
              </tr>
            </thead>
            <tbody className='divide-y'>
              {cells.map((r, ri) => (
                <tr key={ri}>
                  {cols.map((c, ci) => <td key={ci} className='p-1'><input aria-label={`Row ${ri + 1}, ${c.name || `column ${ci + 1}`}`} className={cn(input, 'h-8', c.type === 'number' && 'text-right')} placeholder={c.type === 'date' ? 'yyyy-mm-dd' : ''} value={r[ci] ?? ''} onChange={e => setCell(ri, ci, e.target.value)} /></td>)}
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type='button' className={btnSm} onClick={() => setCells(g => [...g, cols.map(() => '')])}><Plus className='size-3.5' aria-hidden='true' /> Add a row</button>
        {problems.length > 0 && title.trim() && <ul className='text-sm text-blue-800'>{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}
      </div>
    </Dialog>
  )
}
