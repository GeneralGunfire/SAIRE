import { useState } from 'react'

import { Link } from 'react-router-dom'
import { BarChart3, FileUp, Table2 } from 'lucide-react'

import { btn, btnGhost, btnSm, Chip, EmptyState, ErrorState, Select, useAction, useConfirm } from '@/components/research/ui'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import { linkDataset, linksForInvestigation, listAnalyses, listDatasets, unlinkDataset, updateDatasetLink } from '@/lib/data/api'
import { fmtDate, type Question } from '@/lib/research/types'
import { useAsync } from '@/lib/use-async'

import { ImportDialog } from './import-dialog'

/** The datasets and analyses this investigation uses. Removing one here only removes the link; the dataset stays in the library. */
export function InvestigationData({ investigationId, questions, onChanged }: { investigationId: string; questions: Question[]; onChanged?: () => void }) {
  const me = useMe()
  const confirm = useConfirm()
  const act = useAction()
  const [importing, setImporting] = useState(false)
  const [adding, setAdding] = useState(false)
  const [pick, setPick] = useState('')
  const [pickQ, setPickQ] = useState('')
  const linked = useAsync(() => linksForInvestigation(investigationId), [investigationId])
  const analyses = useAsync(() => listAnalyses({ investigationId }), [investigationId])
  const library = useAsync(() => (adding ? listDatasets({ archived: false, sort: 'title' }) : Promise.resolve([])), [adding])
  const refresh = () => { linked.reload(); analyses.reload(); onChanged?.() }
  const qText = (id: string | null) => questions.find(q => q.id === id)?.question

  return (
    <section aria-labelledby='inv-datasets' className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <h2 id='inv-datasets' className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>Datasets and analyses</h2>
        <div className='flex flex-wrap gap-2'>
          <button type='button' className={btn} onClick={() => setAdding(a => !a)}><Table2 className='size-4' aria-hidden='true' /> Add a dataset</button>
          <button type='button' className={btnGhost} onClick={() => setImporting(true)}><FileUp className='size-4' aria-hidden='true' /> Import new data</button>
        </div>
      </div>

      {adding && (
        <div className='bg-secondary/30 flex flex-wrap items-end gap-3 rounded-xl border p-4'>
          <Select aria-label='Dataset to add' className='w-72' value={pick} onChange={setPick} placeholder='Choose a dataset' options={(library.data ?? []).filter(d => !linked.data?.some(l => l.dataset.id === d.id)).map(d => ({ value: d.id, label: `${d.title.slice(0, 50)} (${(d.row_count ?? 0).toLocaleString('en-ZA')} rows)` }))} />
          <Select aria-label='Question it helps answer' className='w-72' value={pickQ} onChange={setPickQ} placeholder='Not tied to a question' options={questions.map(q => ({ value: q.id, label: q.question.slice(0, 60) }))} />
          <button type='button' className={btn} disabled={!pick || act.pending} onClick={async () => { const ok = await act.run(async () => { await linkDataset(investigationId, pick, me.id, { question_id: pickQ || null }); return true }); if (ok) { setPick(''); setPickQ(''); setAdding(false); refresh() } }}>Add</button>
          <button type='button' className={btnGhost} onClick={() => setAdding(false)}>Cancel</button>
          {library.data && library.data.length === 0 && <p className='text-muted-foreground w-full text-sm'>The library has no datasets yet. Use “Import new data”.</p>}
        </div>
      )}
      {act.error && <p role='alert' className='text-destructive text-sm'>{act.error}</p>}

      {linked.loading && !linked.data ? <Loading rows={2} /> : linked.error ? <ErrorState message='The datasets could not be loaded.' onRetry={linked.reload} /> : (linked.data ?? []).length === 0 ? (
        <EmptyState title='No datasets linked yet.'>Add a dataset from the library, or import new data. Datasets can be shared between investigations.</EmptyState>
      ) : (
        <ul className='divide-y border-y'>
          {(linked.data ?? []).map(({ link, dataset: d }) => (
            <li key={d.id} className='py-3.5'>
              <div className='flex flex-wrap items-start justify-between gap-3'>
                <div className='min-w-0'>
                  <Link to={`/team/data/${d.id}`} className='font-medium hover:underline'>{d.title}</Link>
                  <p className='text-muted-foreground mt-0.5 text-xs'>{(d.row_count ?? 0).toLocaleString('en-ZA')} rows · {d.col_count ?? d.columns.length} columns{d.source_name ? ` · ${d.source_name}` : ''}{d.coverage_start ? ` · ${d.coverage_start.slice(0, 10)} to ${(d.coverage_end ?? '').slice(0, 10)}` : ''}</p>
                  {d.steps.length > 0 && <p className='mt-1'><Chip>{d.steps.length} change{d.steps.length === 1 ? '' : 's'} applied</Chip></p>}
                </div>
                <div className='flex flex-wrap items-center gap-2'>
                  <Link to={`/team/data/${d.id}?tab=analyse`} className={btnSm}><BarChart3 className='size-3.5' aria-hidden='true' /> Analyse</Link>
                  <button type='button' className='text-muted-foreground hover:text-destructive text-xs underline-offset-4 hover:underline' onClick={async () => { if (await confirm({ title: 'Remove from this investigation?', body: 'The dataset stays in the library and in any other investigation. Only the link is removed.', confirmLabel: 'Remove' })) await act.run(async () => { await unlinkDataset(investigationId, d.id); refresh() }) }}>Remove</button>
                </div>
              </div>
              <div className='mt-2 max-w-xl'>
                <Select aria-label={`Research question for ${d.title}`} className='h-8 text-xs' value={link.question_id ?? ''} placeholder='Not tied to a question' onChange={async v => { await act.run(async () => { await updateDatasetLink(investigationId, d.id, { question_id: v || null }); linked.reload() }) }} options={questions.map(q => ({ value: q.id, label: q.question.slice(0, 80) }))} />
                {link.question_id && qText(link.question_id) && <p className='text-muted-foreground mt-1 text-xs'>Helps answer: {qText(link.question_id)}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}

      {(analyses.data ?? []).length > 0 && (
        <div>
          <h3 className='text-sm font-semibold'>Saved analyses</h3>
          <ul className='mt-2 divide-y border-y'>
            {(analyses.data ?? []).map(a => (
              <li key={a.id} className='flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm'>
                <Link to={`/team/data/analyses/${a.id}`} className='hover:underline'>{a.title}</Link>
                <span className='text-muted-foreground text-xs'>{qText(a.question_id) ? `For: ${qText(a.question_id)!.slice(0, 50)} · ` : ''}{fmtDate(a.updated_at)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ImportDialog open={importing} onClose={() => setImporting(false)} onImported={async id => { setImporting(false); await act.run(async () => { await linkDataset(investigationId, id, me.id) }); refresh() }} />
    </section>
  )
}
