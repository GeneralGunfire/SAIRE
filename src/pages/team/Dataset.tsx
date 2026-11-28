import { useEffect, useMemo, useState } from 'react'

import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Archive, Download } from 'lucide-react'

import { AnalysisBuilder } from '@/components/data/analysis-builder'
import { DataAssistant } from '@/components/data/data-assistant'
import { DataTable } from '@/components/data/data-table'
import { NotesAbout } from '@/components/notes/notes-about'
import { StepsPanel } from '@/components/data/steps-panel'
import { btn, btnGhost, btnSm, Chip, ErrorState, Field, input, Notice, Select, TagInput, textarea, useAction, useConfirm, useTeam } from '@/components/research/ui'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import {
  createAnalysis, deleteDataset, deriveDataset, downloadOriginal, getDataset, linkDataset, linksForDataset, listAnalyses, loadWorking, markOpened, saveSteps, unlinkDataset, updateDataset, type Dataset as DatasetRow,
} from '@/lib/data/api'
import { listInvestigations } from '@/lib/research/investigations'
import { fmtDate } from '@/lib/research/types'
import { listQuestions } from '@/lib/research/work'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { cn } from '@/lib/utils'
import { profileTable, type AnalysisSpec, type Step } from '../../../supabase/functions/_shared/data-engine'

import { typeLabel } from './DataStatistics'
import { DatePicker } from '@/components/ui/date-picker'

const TABS = [
  { id: 'data', label: 'Data' },
  { id: 'structure', label: 'Structure' },
  { id: 'prepare', label: 'Prepare' },
  { id: 'analyse', label: 'Analyse' },
  { id: 'claude', label: 'Ask Claude' },
  { id: 'about', label: 'About' },
] as const
type Tab = (typeof TABS)[number]['id']

/** One dataset: look at it, understand its columns, clean it, analyse it, ask Claude about it, and see where it is used. */
export default function Dataset() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const tab = (TABS.some(t => t.id === params.get('tab')) ? params.get('tab') : 'data') as Tab
  const setTab = (t: Tab) => setParams(t === 'data' ? {} : { tab: t }, { replace: true })

  const ds = useAsync(() => getDataset(id), [id])
  const [dataset, setDataset] = useState<DatasetRow | null>(null)
  useEffect(() => { if (ds.data) setDataset(ds.data) }, [ds.data])
  const stepsKey = JSON.stringify(dataset?.steps ?? [])
  const work = useAsync(() => (dataset ? loadWorking(dataset) : Promise.resolve(null)), [dataset?.id, stepsKey])
  useTitle(`${dataset?.title ?? 'Dataset'} — SAIRE Team`)
  useEffect(() => { if (id) void markOpened('dataset', id) }, [id])

  if (ds.loading && !dataset) return <div data-wide><Loading rows={6} /></div>
  if (ds.error) return <div data-wide><ErrorState message='This dataset could not be loaded.' onRetry={ds.reload} /></div>
  if (!dataset) return (
    <div data-wide>
      <h1 className='text-2xl font-bold'>Dataset not found</h1>
      <p className='text-muted-foreground mt-2'>It may have been deleted, or you may not have access. <Link className='underline underline-offset-4' to='/team/data'>Back to Data &amp; Statistics</Link></p>
    </div>
  )

  const patch = (d: DatasetRow) => setDataset(d)
  return (
    <div data-wide>
      <p className='text-muted-foreground text-sm'><Link to='/team/data' className='hover:text-foreground underline-offset-4 hover:underline'>Data &amp; Statistics</Link> /</p>
      <div className='mt-1 flex flex-wrap items-start justify-between gap-3'>
        <div className='min-w-0'>
          <h1 className='text-3xl font-bold tracking-[-0.025em] sm:text-4xl'>{dataset.title}</h1>
          <p className='text-muted-foreground mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm'>
            <Chip tone='soft'>{typeLabel(dataset.data_type)}</Chip>
            {dataset.archived && <Chip tone='amber'>Archived</Chip>}
            <span>{(work.data?.table.rows.length ?? dataset.row_count ?? 0).toLocaleString('en-ZA')} rows · {(work.data?.table.columns.length ?? dataset.col_count ?? 0)} columns</span>
            {dataset.source_name && <span>· {dataset.source_name}</span>}
            {dataset.steps.length > 0 && <span>· {dataset.steps.length} change{dataset.steps.length === 1 ? '' : 's'} applied</span>}
          </p>
        </div>
      </div>

      <div className='mt-6 flex gap-1 overflow-x-auto border-b' role='tablist' aria-label='Dataset sections'>
        {TABS.map(t => (
          <button key={t.id} type='button' role='tab' aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={cn('-mb-px shrink-0 border-b-2 px-4 py-2 text-sm font-medium transition-colors', tab === t.id ? 'border-foreground' : 'text-muted-foreground hover:text-foreground border-transparent')}>{t.label}</button>
        ))}
      </div>

      <div className='mt-6'>
        {work.error && tab !== 'about' ? (
          <ErrorState message={work.err instanceof Error ? work.err.message : 'The data could not be loaded.'} onRetry={work.reload} />
        ) : tab === 'data' ? <DataTab dataset={dataset} work={work.data} loading={work.loading && !work.data} />
        : tab === 'structure' ? <StructureTab dataset={dataset} work={work.data} loading={work.loading && !work.data} onSaved={patch} />
        : tab === 'prepare' ? <PrepareTab dataset={dataset} work={work.data} loading={work.loading && !work.data} onSaved={patch} onDerived={nid => navigate(`/team/data/${nid}`)} />
        : tab === 'analyse' ? <AnalyseTab dataset={dataset} work={work.data} loading={work.loading && !work.data} />
        : tab === 'claude' ? <ClaudeTab dataset={dataset} work={work.data} />
        : <AboutTab dataset={dataset} onSaved={patch} onDeleted={() => navigate('/team/data')} />}
      </div>
    </div>
  )
}

type Work = Awaited<ReturnType<typeof loadWorking>> | null

/* ------------------------------------------------------------------ data ------------------------------------------------------------------ */

function DataTab({ dataset, work, loading }: { dataset: DatasetRow; work: Work; loading: boolean }) {
  const [original, setOriginal] = useState(false)
  if (loading || !work) return <Loading rows={6} />
  const showing = original ? work.base : work.table
  return (
    <div className='space-y-3'>
      {dataset.steps.length > 0 && (
        <div className='flex flex-wrap items-center gap-3 text-sm'>
          <div className='flex gap-1' role='group' aria-label='Which version to show'>
            <button type='button' aria-pressed={!original} className={cn(btnSm, !original && 'bg-primary text-primary-foreground hover:bg-primary')} onClick={() => setOriginal(false)}>With changes</button>
            <button type='button' aria-pressed={original} className={cn(btnSm, original && 'bg-primary text-primary-foreground hover:bg-primary')} onClick={() => setOriginal(true)}>As imported</button>
          </div>
          <span className='text-muted-foreground text-xs'>{original ? `The original ${work.base.rows.length.toLocaleString('en-ZA')} rows, untouched.` : `${dataset.steps.length} change${dataset.steps.length === 1 ? '' : 's'} applied. See Prepare.`}</span>
        </div>
      )}
      <DataTable columns={showing.columns} rows={showing.rows} caption={`${dataset.title} data`} />
    </div>
  )
}

/* ------------------------------------------------------------------ structure ------------------------------------------------------------------ */

function StructureTab({ dataset, work, loading, onSaved }: { dataset: DatasetRow; work: Work; loading: boolean; onSaved: (d: DatasetRow) => void }) {
  const act = useAction()
  const [labels, setLabels] = useState<Record<string, string>>({})
  const profiles = useMemo(() => (work ? profileTable(work.table) : []), [work])
  if (loading || !work) return <Loading rows={6} />
  const labelOf = (n: string) => labels[n] ?? dataset.columns.find(c => c.name === n)?.label ?? ''
  const saveLabel = async (name: string) => {
    const v = (labels[name] ?? '').trim()
    if (labels[name] === undefined || v === (dataset.columns.find(c => c.name === name)?.label ?? '')) return
    const cols = work.base.columns.map(c => ({ ...c, label: (c.name === name ? v : dataset.columns.find(x => x.name === c.name)?.label) || undefined }))
    // the stored column list describes the imported columns; labels are kept by name
    await act.run(async () => { await updateDataset(dataset.id, { columns: cols }, 'Described a column'); onSaved({ ...dataset, columns: cols }) })
  }
  return (
    <div className='space-y-3'>
      <p className='text-muted-foreground max-w-2xl text-sm'>What each column holds, worked out from the real values. Add a short description of what a column means: the meaning is not in the numbers, and Claude is told it can only guess at it.</p>
      {act.error && <Notice>{act.error}</Notice>}
      <div className='overflow-x-auto rounded-xl border bg-white'>
        <table className='w-full min-w-[820px] text-sm'>
          <thead className='bg-secondary/60 text-left text-xs'>
            <tr>{['Column', 'Type', 'With a value', 'Missing', 'Distinct', 'Range or common values', 'What it means'].map(h => <th key={h} className='px-3 py-2 font-medium whitespace-nowrap'>{h}</th>)}</tr>
          </thead>
          <tbody className='divide-y'>
            {profiles.map(p => (
              <tr key={p.name} className='align-top'>
                <td className='px-3 py-2 font-medium'>{p.name}{work.table.columns.find(c => c.name === p.name)?.note && <p className='text-muted-foreground mt-0.5 text-xs font-normal'>{work.table.columns.find(c => c.name === p.name)?.note}</p>}</td>
                <td className='px-3 py-2'><Chip tone='soft'>{p.type}</Chip></td>
                <td className='px-3 py-2 tabular-nums'>{p.count.toLocaleString('en-ZA')}</td>
                <td className={cn('px-3 py-2 tabular-nums', p.missingPct >= 0.2 && 'text-blue-800')}>{p.missing.toLocaleString('en-ZA')} ({Math.round(p.missingPct * 1000) / 10}%)</td>
                <td className='px-3 py-2 tabular-nums'>{p.distinct.toLocaleString('en-ZA')}</td>
                <td className='text-muted-foreground px-3 py-2 text-xs'>
                  {p.type === 'number' && p.count ? `${fmt(p.min)} to ${fmt(p.max)} · mean ${fmt(p.mean)} · median ${fmt(p.median)}` : p.type === 'date' && p.count ? `${String(p.min).slice(0, 10)} to ${String(p.max).slice(0, 10)}` : (p.top ?? []).slice(0, 4).map(t => `${t.value} (${t.count})`).join(' · ')}
                </td>
                <td className='px-3 py-2'>
                  <input aria-label={`What ${p.name} means`} className={cn(input, 'h-8 min-w-44')} value={labelOf(p.name)} placeholder='Add a description' onChange={e => setLabels(l => ({ ...l, [p.name]: e.target.value }))} onBlur={() => void saveLabel(p.name)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {dataset.import_notes.length > 0 && (
        <section className='pt-3'>
          <h2 className='text-sm font-semibold'>What was noticed when it was imported</h2>
          <ul className='mt-2 space-y-1 text-sm'>{dataset.import_notes.map((n, i) => <li key={i} className={n.level === 'warning' ? 'text-blue-800' : 'text-muted-foreground'}>{n.text}</li>)}</ul>
        </section>
      )}
    </div>
  )
}
const fmt = (v: unknown) => (typeof v === 'number' ? (Number.isInteger(v) ? v.toLocaleString('en-ZA') : String(Math.round(v * 100) / 100)) : String(v ?? ''))

/* ------------------------------------------------------------------ prepare ------------------------------------------------------------------ */

function PrepareTab({ dataset, work, loading, onSaved, onDerived }: { dataset: DatasetRow; work: Work; loading: boolean; onSaved: (d: DatasetRow) => void; onDerived: (id: string) => void }) {
  const act = useAction()
  const [title, setTitle] = useState('')
  const [deriving, setDeriving] = useState(false)
  if (loading || !work) return <Loading rows={4} />
  const change = async (steps: Step[]) => {
    await act.run(async () => {
      await saveSteps(dataset.id, steps)
      onSaved({ ...dataset, steps })
    })
  }
  const derive = async () => {
    const nid = await act.run(() => deriveDataset(dataset, title.trim() || `${dataset.title} (prepared)`, work.table))
    if (nid) onDerived(nid)
  }
  return (
    <div className='max-w-4xl space-y-6'>
      <p className='text-muted-foreground max-w-2xl text-sm'>Clean or reshape the data without losing the original. Each change is listed in plain words, and removing it puts things back. Analyses and Claude use the version with these changes.</p>
      {act.error && <Notice>{act.error}</Notice>}
      <StepsPanel table={work.table} steps={dataset.steps} results={work.results} failedAt={work.failedAt} onChange={change} busy={act.pending} />
      <section className='border-t pt-5'>
        <h2 className='text-sm font-semibold'>Keep the result as its own dataset</h2>
        <p className='text-muted-foreground mt-1 max-w-2xl text-sm'>Freezes the current version (with its {work.table.rows.length.toLocaleString('en-ZA')} rows) as a new dataset that remembers it came from this one. This dataset stays as it is.</p>
        {deriving ? (
          <div className='mt-3 flex flex-wrap gap-2'>
            <input aria-label='Name of the new dataset' className={cn(input, 'max-w-sm')} placeholder={`${dataset.title} (prepared)`} value={title} onChange={e => setTitle(e.target.value)} />
            <button type='button' className={btn} disabled={act.pending} onClick={derive}>{act.pending ? 'Saving…' : 'Save as a new dataset'}</button>
            <button type='button' className={btnGhost} onClick={() => setDeriving(false)}>Cancel</button>
          </div>
        ) : <button type='button' className={cn(btnGhost, 'mt-3')} onClick={() => setDeriving(true)}>Save as a new dataset…</button>}
      </section>
    </div>
  )
}

/* ------------------------------------------------------------------ analyse ------------------------------------------------------------------ */

/** Saves what the builder produced as an analysis, links the dataset to the chosen investigation, and returns the new id. */
function useSaveAnalysis(dataset: DatasetRow, work: Work) {
  const me = useMe()
  return async (out: Parameters<NonNullable<React.ComponentProps<typeof AnalysisBuilder>['onSave']>>[0]) => {
    if (!work) throw new Error('The data is still loading.')
    const aid = await createAnalysis({
      title: out.title, dataset_id: dataset.id, investigation_id: out.investigation_id, interpretation: out.interpretation || undefined, notes: out.notes || undefined, config: out.config, steps_at_save: dataset.steps,
      snapshot: { columns: out.result.columns, rows: out.result.rows.slice(0, 500), rowCount: out.result.rows.length, savedAt: new Date().toISOString(), datasetRows: work.table.rows.length },
    })
    if (out.investigation_id) await linkDataset(out.investigation_id, dataset.id, me.id)
    return aid
  }
}

function AnalyseTab({ dataset, work, loading }: { dataset: DatasetRow; work: Work; loading: boolean }) {
  const navigate = useNavigate()
  const save = useSaveAnalysis(dataset, work)
  const saved = useAsync(() => listAnalyses({ datasetId: dataset.id }), [dataset.id])
  if (loading || !work) return <Loading rows={4} />
  return (
    <div className='space-y-10'>
      <AnalysisBuilder table={work.table} onSave={async out => { const aid = await save(out); saved.reload(); navigate(`/team/data/analyses/${aid}`) }} />
      {(saved.data ?? []).length > 0 && (
        <section aria-label='Saved analyses of this dataset'>
          <h2 className='text-sm font-semibold'>Saved analyses of this dataset</h2>
          <ul className='mt-2 divide-y border-y'>{(saved.data ?? []).map(a => <li key={a.id} className='flex justify-between gap-3 py-2.5 text-sm'><Link to={`/team/data/analyses/${a.id}`} className='hover:underline'>{a.title}</Link><span className='text-muted-foreground text-xs'>{fmtDate(a.updated_at)}</span></li>)}</ul>
        </section>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ claude ------------------------------------------------------------------ */

function ClaudeTab({ dataset, work }: { dataset: DatasetRow; work: Work }) {
  const navigate = useNavigate()
  const save = useSaveAnalysis(dataset, work)
  const [spec, setSpec] = useState<AnalysisSpec | null>(null)
  if (spec && work) {
    return (
      <div className='space-y-4'>
        <button type='button' className={btnSm} onClick={() => setSpec(null)}>← Back to Claude</button>
        <p className='text-muted-foreground text-sm'>This is the calculation Claude ran, opened so you can check it, change it and decide whether to keep it.</p>
        <AnalysisBuilder key={JSON.stringify(spec)} table={work.table} initial={{ mode: 'table', spec }} onSave={async out => { navigate(`/team/data/analyses/${await save(out)}`) }} />
      </div>
    )
  }
  return <div className='max-w-4xl'><DataAssistant datasetId={dataset.id} columns={work?.table.columns ?? dataset.columns} ready={!!work} onOpenCalculation={setSpec} /></div>
}

/* ------------------------------------------------------------------ about ------------------------------------------------------------------ */

function AboutTab({ dataset, onSaved, onDeleted }: { dataset: DatasetRow; onSaved: (d: DatasetRow) => void; onDeleted: () => void }) {
  const me = useMe()
  const team = useTeam()
  const confirm = useConfirm()
  const act = useAction()
  const [f, setF] = useState({ title: dataset.title, description: dataset.description ?? '', source_name: dataset.source_name ?? '', source_url: dataset.source_url ?? '', notes: dataset.notes ?? '', coverage_start: dataset.coverage_start ?? '', coverage_end: dataset.coverage_end ?? '' })
  const [tags, setTags] = useState(dataset.tags)
  const [saved, setSaved] = useState(false)
  const links = useAsync(() => linksForDataset(dataset.id), [dataset.id])
  const invs = useAsync(() => listInvestigations({ sort: 'title' }), [])
  const analyses = useAsync(() => listAnalyses({ datasetId: dataset.id }), [dataset.id])
  const [addInv, setAddInv] = useState('')
  const [addQ, setAddQ] = useState('')
  const questions = useAsync(() => (addInv ? listQuestions(addInv) : Promise.resolve([])), [addInv])
  const parent = useAsync(() => (dataset.parent_id ? getDataset(dataset.parent_id) : Promise.resolve(null)), [dataset.parent_id])
  const mine = dataset.created_by === me.id
  const dirty = JSON.stringify(f) !== JSON.stringify({ title: dataset.title, description: dataset.description ?? '', source_name: dataset.source_name ?? '', source_url: dataset.source_url ?? '', notes: dataset.notes ?? '', coverage_start: dataset.coverage_start ?? '', coverage_end: dataset.coverage_end ?? '' }) || tags.join() !== dataset.tags.join()
  const upd = (k: keyof typeof f) => (e: { target: { value: string } }) => { setSaved(false); setF(s => ({ ...s, [k]: e.target.value })) }

  return (
    <div className='grid gap-10 lg:grid-cols-[1fr_20rem]'>
      <form className='max-w-2xl space-y-4' onSubmit={async e => {
        e.preventDefault()
        const ok = await act.run(async () => { await updateDataset(dataset.id, { ...f, tags }); onSaved({ ...dataset, ...f, tags, description: f.description || null, source_name: f.source_name || null, source_url: f.source_url || null, notes: f.notes || null, coverage_start: f.coverage_start || null, coverage_end: f.coverage_end || null }); return true })
        if (ok) setSaved(true)
      }}>
        <Field label='Name' htmlFor='a-title'><input id='a-title' className={input} value={f.title} onChange={upd('title')} /></Field>
        <Field label='Description' htmlFor='a-desc'><textarea id='a-desc' rows={3} className={textarea} value={f.description} onChange={upd('description')} /></Field>
        <div className='grid gap-4 sm:grid-cols-2'>
          <Field label='Source' htmlFor='a-src'><input id='a-src' className={input} value={f.source_name} onChange={upd('source_name')} /></Field>
          <Field label='Web address of the source' htmlFor='a-url'><input id='a-url' className={input} placeholder='https://' value={f.source_url} onChange={upd('source_url')} /></Field>
          <Field label='Period covered: from' htmlFor='a-cs'><DatePicker id='a-cs' clearable value={f.coverage_start.slice(0, 10)} onChange={v => { setSaved(false); setF(s => ({ ...s, coverage_start: v })) }} /></Field>
          <Field label='Period covered: to' htmlFor='a-ce'><DatePicker id='a-ce' clearable value={f.coverage_end.slice(0, 10)} onChange={v => { setSaved(false); setF(s => ({ ...s, coverage_end: v })) }} /></Field>
        </div>
        <Field label='Tags'><TagInput value={tags} onChange={t => { setSaved(false); setTags(t) }} /></Field>
        <Field label='Notes on limitations' hint='How it was collected, what it leaves out, known problems.' htmlFor='a-notes'><textarea id='a-notes' rows={3} className={textarea} value={f.notes} onChange={upd('notes')} /></Field>
        {act.error && <Notice>{act.error}</Notice>}
        <div className='flex items-center gap-3'>
          <button type='submit' className={btn} disabled={!dirty || act.pending}>Save changes</button>
          {saved && !dirty && <span className='text-sm' role='status'>Saved.</span>}
        </div>
        <dl className='text-muted-foreground grid grid-cols-[8rem_1fr] gap-y-1 border-t pt-4 text-sm'>
          <dt>Added</dt><dd>{fmtDate(dataset.created_at)} by {team.name(dataset.created_by)}</dd>
          <dt>Last changed</dt><dd>{fmtDate(dataset.updated_at)}</dd>
          {parent.data && <><dt>Derived from</dt><dd><Link className='underline underline-offset-4' to={`/team/data/${parent.data.id}`}>{parent.data.title}</Link></dd></>}
          <dt>Original file</dt>
          <dd>{dataset.original_path ? <button type='button' className='inline-flex items-center gap-1 underline underline-offset-4' onClick={async () => { try { const o = await downloadOriginal(dataset); window.open(o.url, '_blank', 'noopener') } catch (err) { alert(err instanceof Error ? err.message : 'Could not open the file.') } }}><Download className='size-3.5' aria-hidden='true' /> {dataset.original_name}{dataset.original_size ? ` (${Math.round(dataset.original_size / 1024).toLocaleString('en-ZA')} KB)` : ''}</button> : 'Not kept'}</dd>
        </dl>
      </form>

      <aside className='space-y-8'>
        <section aria-label='Used in investigations'>
          <h2 className='text-sm font-semibold'>Used in investigations</h2>
          {links.data && links.data.investigations.length === 0 && <p className='text-muted-foreground mt-2 text-sm'>Not used in an investigation yet.</p>}
          <ul className='mt-2 space-y-2'>
            {(links.data?.investigations ?? []).map(i => (
              <li key={i.id} className='flex items-center justify-between gap-2 text-sm'>
                <Link to={`/team/investigations/${i.id}/data`} className='hover:underline'>{i.title}</Link>
                <button type='button' className='text-muted-foreground hover:text-destructive text-xs underline-offset-4 hover:underline' onClick={async () => { if (await confirm({ title: 'Remove from this investigation?', body: 'The dataset stays in the library. Only the link is removed.', confirmLabel: 'Remove' })) await act.run(async () => { await unlinkDataset(i.id, dataset.id); links.reload() }) }}>Remove</button>
              </li>
            ))}
          </ul>
          <div className='mt-3 space-y-2'>
            <Select aria-label='Investigation to add this dataset to' value={addInv} onChange={v => { setAddInv(v); setAddQ('') }} placeholder='Add to an investigation…' options={(invs.data ?? []).filter(i => !links.data?.investigations.some(x => x.id === i.id)).map(i => ({ value: i.id, label: i.title.slice(0, 50) }))} />
            {addInv && (
              <>
                <Select aria-label='Research question it helps answer' value={addQ} onChange={setAddQ} placeholder='Not tied to a question' options={(questions.data ?? []).map(q => ({ value: q.id, label: q.question.slice(0, 60) }))} />
                <button type='button' className={btn} disabled={act.pending} onClick={async () => { await act.run(async () => { await linkDataset(addInv, dataset.id, me.id, { question_id: addQ || null }); setAddInv(''); setAddQ(''); links.reload() }) }}>Add</button>
              </>
            )}
          </div>
        </section>
        <section aria-label='Saved analyses'>
          <h2 className='text-sm font-semibold'>Saved analyses</h2>
          {(analyses.data ?? []).length === 0 ? <p className='text-muted-foreground mt-2 text-sm'>None yet.</p> : <ul className='mt-2 space-y-1.5 text-sm'>{(analyses.data ?? []).map(a => <li key={a.id}><Link to={`/team/data/analyses/${a.id}`} className='hover:underline'>{a.title}</Link></li>)}</ul>}
        </section>
        <NotesAbout kind='dataset' id={dataset.id} label={dataset.title} heading='Notes about this dataset' />
        <section aria-label='Archive or delete' className='space-y-2 border-t pt-4'>
          <button type='button' className={btnGhost} disabled={act.pending} onClick={() => act.run(async () => { await updateDataset(dataset.id, { archived: !dataset.archived }); onSaved({ ...dataset, archived: !dataset.archived }) })}>
            <Archive className='size-4' aria-hidden='true' /> {dataset.archived ? 'Restore from archive' : 'Archive'}
          </button>
          <p className='text-muted-foreground text-xs'>Archiving hides it from the main list. Nothing is lost.</p>
          {mine ? (
            <button type='button' className='text-destructive text-sm underline underline-offset-4' onClick={async () => {
              const n = (analyses.data ?? []).length
              if (!(await confirm({ title: `Delete “${dataset.title}”?`, body: `This permanently deletes the data${dataset.original_path ? ' and the original file' : ''}${n ? `, and ${n} saved analys${n === 1 ? 'is' : 'es'} built from it` : ''}. It cannot be undone. Archiving keeps everything.`, confirmLabel: 'Delete permanently' }))) return
              await act.run(async () => { await deleteDataset(dataset); onDeleted() })
            }}>Delete this dataset…</button>
          ) : <p className='text-muted-foreground text-xs'>Only the person who added a dataset can delete it.</p>}
        </section>
      </aside>
    </div>
  )
}
