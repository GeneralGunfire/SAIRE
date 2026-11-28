import { useDeferredValue, useMemo, useRef, useState } from 'react'

import { FileUp } from 'lucide-react'

import { btn, btnGhost, Field, input, Notice, Select, TagInput, textarea, useAction } from '@/components/research/ui'
import { Dialog } from '@/components/ui/dialog'
import { coverageFrom, createDataset, listDatasets } from '@/lib/data/api'
import { finalize, ImportError, prepare, readDataFile, type RawFile } from '@/lib/data/import'
import { useAsync } from '@/lib/use-async'
import { cn } from '@/lib/utils'
import type { ColType } from '../../../supabase/functions/_shared/data-engine'

const TYPES: { value: ColType; label: string }[] = [
  { value: 'number', label: 'Number' },
  { value: 'text', label: 'Text' },
  { value: 'date', label: 'Date' },
  { value: 'boolean', label: 'True / false' },
]
const stem = (n: string) => n.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()

/** Choose a file, check how it was understood, fix anything wrong, then confirm. Nothing is saved until you confirm. */
export function ImportDialog({ open, onClose, onImported }: { open: boolean; onClose: () => void; onImported: (id: string) => void }) {
  const act = useAction()
  const pick = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [raw, setRaw] = useState<RawFile | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [sheet, setSheet] = useState(0)
  const [header, setHeader] = useState(true)
  const [types, setTypes] = useState<Record<number, ColType>>({})
  const [names, setNames] = useState<Record<number, string>>({})
  const [meta, setMeta] = useState({ title: '', description: '', source_name: '', source_url: '', notes: '' })
  const [tags, setTags] = useState<string[]>([])
  const [dateCol, setDateCol] = useState('')
  const [keep, setKeep] = useState(true)
  const existing = useAsync(() => (open ? listDatasets({ archived: false }) : Promise.resolve([])), [open])

  const reset = () => {
    setFile(null); setRaw(null); setReadError(null); setSheet(0); setHeader(true); setTypes({}); setNames({}); setMeta({ title: '', description: '', source_name: '', source_url: '', notes: '' }); setTags([]); setDateCol(''); setKeep(true); act.clear()
  }
  const close = () => { reset(); onClose() }

  const choose = async (f: File | undefined) => {
    if (!f) return
    reset()
    setFile(f)
    try {
      const r = await readDataFile(f)
      setRaw(r)
      setMeta(m => ({ ...m, title: stem(f.name) }))
      const first = r.sheets.findIndex(s => s.rows.length > 1)
      setSheet(first < 0 ? 0 : first)
    } catch (e) {
      setReadError(e instanceof ImportError ? e.message : 'The file could not be read.')
    }
  }

  const grid = raw?.sheets[sheet]?.rows ?? []
  const draft = useMemo(() => (raw ? prepare(grid, { header }) : null), [raw, grid, header])
  const dTypes = useDeferredValue(types)
  const dNames = useDeferredValue(names)
  const built = useMemo(() => {
    if (!draft) return null
    try {
      return { ...finalize(draft, dTypes, dNames), error: null as string | null }
    } catch (e) {
      return { table: null, conversion: [], error: e instanceof Error ? e.message : 'Could not build the table.' }
    }
  }, [draft, dTypes, dNames])

  const changeSheetOrHeader = (fn: () => void) => { fn(); setTypes({}); setNames({}); setDateCol('') }
  const dates = (built?.table?.columns ?? []).filter(c => c.type === 'date')
  const cov = built?.table ? coverageFrom(built.table, dateCol || undefined) : { start: null, end: null }
  const dupe = (existing.data ?? []).find(d => d.title.trim().toLowerCase() === meta.title.trim().toLowerCase() && meta.title.trim())
  const kept = built?.table?.columns.length ?? 0
  const ready = !!(built?.table && kept > 0 && built.table.rows.length > 0 && meta.title.trim())

  const confirm = async () => {
    if (!built?.table || !file || !raw) return
    const notes = [
      ...raw.notes.map(text => ({ level: 'info' as const, text })),
      ...(raw.sheets.length > 1 ? [{ level: 'info' as const, text: `Imported the sheet “${raw.sheets[sheet].name}” of ${raw.sheets.length}.` }] : []),
      ...(draft?.issues ?? []),
      ...built.conversion.map(c => ({ level: 'warning' as const, text: `${c.failed} value${c.failed === 1 ? '' : 's'} in "${c.column}" could not be read as ${c.type} and ${c.failed === 1 ? 'is' : 'are'} left missing (for example: ${c.examples.slice(0, 3).join(', ')}).` })),
    ]
    const id = await act.run(() =>
      createDataset({ title: meta.title, description: meta.description, source_name: meta.source_name, source_url: meta.source_url, notes: meta.notes, tags, data_type: 'imported', coverage_start: cov.start, coverage_end: cov.end, import_notes: notes }, built.table!, keep ? file : undefined),
    )
    if (id) { reset(); onImported(id) }
  }

  return (
    <Dialog open={open} onClose={close} title='Import data' size='xl' notice={act.error ? <Notice>{act.error}</Notice> : undefined}
      footer={<>
        <button type='button' className={btnGhost} onClick={close}>Cancel</button>
        <button type='button' className={btn} disabled={!ready || act.pending} onClick={confirm}>{act.pending ? 'Importing…' : 'Import dataset'}</button>
      </>}>
      {!file || readError ? (
        <div className='space-y-3'>
          <button type='button' onClick={() => pick.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void choose(e.dataTransfer.files[0]) }}
            className='hover:bg-muted/40 flex w-full flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-12 text-sm transition-colors'>
            <FileUp className='size-6' aria-hidden='true' />
            <span className='font-medium'>Choose a file, or drop it here</span>
            <span className='text-muted-foreground text-xs'>CSV, TSV, XLSX or JSON, up to 50 MB. The original file is kept alongside the data.</span>
          </button>
          <input ref={pick} type='file' className='sr-only' aria-label='Data file' accept='.csv,.tsv,.txt,.xlsx,.xlsm,.json' onChange={e => { void choose(e.target.files?.[0]); e.target.value = '' }} />
          {readError && <Notice>{readError}</Notice>}
        </div>
      ) : !draft || !built ? (
        <p className='text-muted-foreground text-sm'>Reading the file…</p>
      ) : (
        <div className='space-y-6'>
          <div className='flex flex-wrap items-end gap-4'>
            <p className='text-sm'><span className='font-medium'>{file.name}</span> <span className='text-muted-foreground'>· {draft.rowCount.toLocaleString('en-ZA')} rows, {draft.columns.length} columns</span></p>
            {raw && raw.sheets.length > 1 && (
              <Select aria-label='Sheet' className='w-56' value={String(sheet)} onChange={v => changeSheetOrHeader(() => setSheet(Number(v)))} options={raw.sheets.map((s, i) => ({ value: String(i), label: `${s.name} (${Math.max(0, s.rows.length - 1)} rows)` }))} />
            )}
            <label className='flex items-center gap-2 text-sm'>
              <input type='checkbox' className='accent-[#2a2926]' checked={header} onChange={e => changeSheetOrHeader(() => setHeader(e.target.checked))} /> The first row holds the column names
            </label>
            <button type='button' className='text-muted-foreground hover:text-foreground text-xs underline underline-offset-4' onClick={() => { reset() }}>Choose a different file</button>
          </div>

          {(raw?.notes.length || draft.issues.length || built.conversion.length) ? (
            <section aria-label='What to check'>
              <h3 className='text-sm font-semibold'>Check before importing</h3>
              <ul className='mt-2 space-y-1.5 text-sm'>
                {raw?.notes.map((t, i) => <li key={`n${i}`} className='text-muted-foreground'>{t}</li>)}
                {draft.issues.map((x, i) => <li key={`i${i}`} className={x.level === 'warning' ? 'text-blue-800' : 'text-muted-foreground'}>{x.text}</li>)}
                {built.conversion.map(c => (
                  <li key={c.column} className='text-destructive'>
                    {c.failed.toLocaleString('en-ZA')} value{c.failed === 1 ? '' : 's'} in “{c.column}” cannot be read as {c.type} and will be left missing (for example: {c.examples.slice(0, 4).map(e => `“${e}”`).join(', ')}). Change the type if that is wrong.
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-label='Columns'>
            <h3 className='text-sm font-semibold'>Columns</h3>
            <p className='text-muted-foreground mt-0.5 text-xs'>Each type was worked out from the values. Change it if it is wrong. Leave a name empty to leave that column out.</p>
            <div className='mt-2 overflow-x-auto rounded-lg border'>
              <table className='w-full min-w-[640px] text-sm'>
                <thead className='bg-secondary/60 text-left text-xs'>
                  <tr><th className='px-3 py-2 font-medium'>Name</th><th className='px-3 py-2 font-medium'>Type</th><th className='px-3 py-2 font-medium'>Example values</th><th className='px-3 py-2 font-medium'>Missing</th></tr>
                </thead>
                <tbody className='divide-y'>
                  {draft.columns.map(c => {
                    const omitted = names[c.index] === ''
                    const sample = draft.rows.slice(0, 40).map(r => r[c.index]).filter(v => v !== null && v !== undefined && String(v).trim() !== '').slice(0, 3).map(v => String(v).slice(0, 24))
                    return (
                      <tr key={c.index} className={cn(omitted && 'opacity-45')}>
                        <td className='px-3 py-1.5'><input aria-label={`Name of column ${c.index + 1}`} className={cn(input, 'h-8')} value={names[c.index] ?? c.name} onChange={e => setNames(n => ({ ...n, [c.index]: e.target.value }))} /></td>
                        <td className='px-3 py-1.5'><Select aria-label={`Type of ${c.name}`} className='h-8 w-36' value={types[c.index] ?? c.type} onChange={v => v && setTypes(t => ({ ...t, [c.index]: v }))} options={TYPES} disabled={omitted} /></td>
                        <td className='text-muted-foreground max-w-xs truncate px-3 py-1.5 text-xs'>{sample.join(' · ') || 'empty'}</td>
                        <td className='text-muted-foreground px-3 py-1.5 text-xs'>{c.inference.missing.toLocaleString('en-ZA')}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {built.error && <div className='mt-2'><Notice>{built.error}</Notice></div>}
          </section>

          <section aria-label='Preview'>
            <h3 className='text-sm font-semibold'>Preview (first rows, as they will be stored)</h3>
            {built.table && (
              <div className='mt-2 overflow-x-auto rounded-lg border'>
                <table className='w-full text-xs'>
                  <thead className='bg-secondary/60 text-left'><tr>{built.table.columns.map(c => <th key={c.name} className='px-3 py-1.5 font-medium whitespace-nowrap'>{c.name}</th>)}</tr></thead>
                  <tbody className='divide-y'>
                    {built.table.rows.slice(0, 6).map((r, i) => <tr key={i}>{built.table!.columns.map(c => <td key={c.name} className={cn('px-3 py-1.5 whitespace-nowrap', r[c.name] === null && 'text-muted-foreground/50')}>{r[c.name] === null ? '—' : String(r[c.name])}</td>)}</tr>)}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-label='About this dataset' className='grid gap-4 sm:grid-cols-2'>
            <Field label='Name' htmlFor='ds-title'><input id='ds-title' className={input} value={meta.title} onChange={e => setMeta(m => ({ ...m, title: e.target.value }))} /></Field>
            <Field label='Source' hint='Who published or collected it' htmlFor='ds-src'><input id='ds-src' className={input} value={meta.source_name} onChange={e => setMeta(m => ({ ...m, source_name: e.target.value }))} /></Field>
            <Field label='Web address of the source' htmlFor='ds-url'><input id='ds-url' type='url' className={input} placeholder='https://' value={meta.source_url} onChange={e => setMeta(m => ({ ...m, source_url: e.target.value }))} /></Field>
            <Field label='Tags'><TagInput value={tags} onChange={setTags} suggestions={[...new Set((existing.data ?? []).flatMap(d => d.tags))]} /></Field>
            <Field label='Description' className='sm:col-span-2' htmlFor='ds-desc'><textarea id='ds-desc' rows={2} className={textarea} value={meta.description} onChange={e => setMeta(m => ({ ...m, description: e.target.value }))} placeholder='What this data measures, and how it was collected if you know' /></Field>
            {dates.length > 0 && (
              <Field label='Period covered' hint='Worked out from a date column. Choose which one, or edit it later.'>
                <Select aria-label='Date column for the period covered' value={dateCol || dates[0].name} onChange={v => setDateCol(v)} options={dates.map(d => ({ value: d.name, label: d.name }))} />
                <p className='text-muted-foreground mt-1.5 text-xs'>{cov.start ? `${cov.start} to ${cov.end}` : 'No dates could be read.'}</p>
              </Field>
            )}
            <label className='flex items-center gap-2 self-end pb-2 text-sm'><input type='checkbox' className='accent-[#2a2926]' checked={keep} onChange={e => setKeep(e.target.checked)} /> Keep the original file</label>
          </section>
          {dupe && <Notice tone='info'>A dataset called “{dupe.title}” already exists. You can still import this one, but check it is not a duplicate.</Notice>}
        </div>
      )}
    </Dialog>
  )
}
