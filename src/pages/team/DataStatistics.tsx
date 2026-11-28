import { useMemo, useState } from 'react'

import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { BarChart3, FileUp, PencilLine, Table2 } from 'lucide-react'

import { ImportDialog } from '@/components/data/import-dialog'
import { ManualDialog } from '@/components/data/manual-dialog'
import { btn, btnGhost, Chip, EmptyState, ErrorState, SearchBox, Select, TagList } from '@/components/research/ui'
import { SetupNotice } from '@/components/team/ui'
import { Loading } from '@/components/ui/loading'
import { allLinks, listAnalyses, listDatasets, recentIds, type Dataset } from '@/lib/data/api'
import { isSetupError } from '@/lib/research/db'
import { listInvestigations } from '@/lib/research/investigations'
import { fmtDate } from '@/lib/research/types'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { usePermissions } from '@/lib/team/roles'
import { cn } from '@/lib/utils'

const SORTS = [
  { value: 'added', label: 'Recently added' },
  { value: 'updated', label: 'Recently changed' },
  { value: 'title', label: 'Name A to Z' },
  { value: 'rows', label: 'Most rows' },
] as const
const TYPES = [
  { value: 'imported', label: 'Imported' },
  { value: 'manual', label: 'Entered by hand' },
  { value: 'derived', label: 'Derived' },
] as const
export const typeLabel = (t: Dataset['data_type']) => TYPES.find(x => x.value === t)?.label ?? t

/** Data & Statistics: every dataset and saved analysis the team has, with ways to find, import and start work. */
export default function DataStatistics() {
  useTitle('Data & Statistics — SAIRE Team')
  const navigate = useNavigate()
  const { canWrite } = usePermissions()
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'analyses' ? 'analyses' : 'datasets'
  const q = (params.get('q') ?? '').trim()
  const type = params.get('type') ?? ''
  const tag = params.get('tag') ?? ''
  const inv = params.get('investigation') ?? ''
  const sort = (SORTS.some(s => s.value === params.get('sort')) ? params.get('sort') : 'added') as (typeof SORTS)[number]['value']
  const archived = params.get('archived') === '1'
  const [importing, setImporting] = useState(false)
  const [manual, setManual] = useState(false)

  const list = useAsync(() => listDatasets({ q, type, tag, archived, sort }), [q, type, tag, archived, sort])
  const everything = useAsync(() => listDatasets({ archived: false }), [])
  const links = useAsync(allLinks, [])
  const invs = useAsync(() => listInvestigations({ sort: 'title' }), [])
  const analyses = useAsync(() => listAnalyses(), [])
  const recent = useAsync(async () => {
    const ids = await recentIds('dataset', 5)
    return ids
  }, [])

  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k)
    setParams(next, { replace: true })
  }
  const filtering = !!(q || type || tag || inv)
  const tags = useMemo(() => [...new Set((everything.data ?? []).flatMap(d => d.tags))].sort(), [everything.data])
  const used = (id: string) => links.data?.get(id) ?? []
  const rows = useMemo(
    () => (list.data ?? []).filter(d => (inv === 'none' ? used(d.id).length === 0 : inv ? used(d.id).includes(inv) : true)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list.data, links.data, inv],
  )
  const recents = (recent.data ?? []).map(id => (everything.data ?? []).find(d => d.id === id)).filter((d): d is Dataset => !!d)
  const dsName = (id: string) => (everything.data ?? []).find(d => d.id === id)?.title ?? 'A dataset'
  const invName = (id: string | null) => (id ? (invs.data ?? []).find(i => i.id === id)?.title : null)
  const setup = isSetupError(list.err) || isSetupError(analyses.err)

  return (
    <div data-wide>
      <div className='flex flex-wrap items-end justify-between gap-4'>
        <div>
          <h1 className='text-3xl font-bold tracking-[-0.025em] sm:text-4xl'>Data &amp; Statistics</h1>
          <p className='text-muted-foreground mt-2 max-w-2xl'>The team’s datasets and the analyses built from them. Every figure on a chart can be traced back to the rows it came from.</p>
        </div>
        <div className='flex flex-wrap gap-2'>
          {canWrite && <button type='button' className={btnGhost} onClick={() => setManual(true)}><PencilLine className='size-4' aria-hidden='true' /> Enter data by hand</button>}
          {canWrite && <button type='button' className={btn} onClick={() => setImporting(true)}><FileUp className='size-4' aria-hidden='true' /> Import data</button>}
        </div>
      </div>

      {setup ? (
        <div className='mt-8'><SetupNotice /></div>
      ) : (
        <>
          {recents.length > 0 && view === 'datasets' && !filtering && (
            <section className='mt-8' aria-label='Recently opened'>
              <h2 className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>Recently opened</h2>
              <ul className='mt-2 flex flex-wrap gap-2'>
                {recents.map(d => <li key={d.id}><Link to={`/team/data/${d.id}`} className='hover:bg-muted inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm'><Table2 className='size-4' aria-hidden='true' />{d.title}</Link></li>)}
              </ul>
            </section>
          )}

          <div className='mt-8 flex items-center gap-1 border-b' role='tablist' aria-label='What to show'>
            {(['datasets', 'analyses'] as const).map(v => (
              <button key={v} type='button' role='tab' aria-selected={view === v} onClick={() => set({ view: v === 'datasets' ? '' : v })}
                className={cn('-mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors', view === v ? 'border-foreground' : 'text-muted-foreground hover:text-foreground border-transparent')}>
                {v === 'datasets' ? `Datasets${everything.data ? ` (${everything.data.length})` : ''}` : `Saved analyses${analyses.data ? ` (${analyses.data.length})` : ''}`}
              </button>
            ))}
          </div>

          {view === 'datasets' ? (
            <>
              <form role='search' onSubmit={e => e.preventDefault()} className='mt-5 flex flex-wrap gap-2'>
                <SearchBox label='Search datasets' value={q} onCommit={v => set({ q: v })} className='min-w-56 flex-1 sm:max-w-sm' placeholder='Search names, descriptions and sources' />
                <Select aria-label='Kind' className='w-44' value={type} onChange={v => set({ type: v })} placeholder='Any kind' options={TYPES} />
                <Select aria-label='Tag' className='w-40' value={tag} onChange={v => set({ tag: v })} placeholder='Any tag' options={tags.map(t => ({ value: t, label: t }))} />
                <Select aria-label='Investigation' className='w-56' value={inv} onChange={v => set({ investigation: v })} placeholder='Any investigation' options={[{ value: 'none', label: 'Not used in any investigation' }, ...(invs.data ?? []).map(i => ({ value: i.id, label: i.title.slice(0, 50) }))]} />
                <Select aria-label='Sort' className='w-44' value={sort} onChange={v => set({ sort: v === 'added' ? '' : v })} options={SORTS} />
              </form>
              <div className='text-muted-foreground mt-3 flex items-center gap-4 text-xs'>
                <span>{list.data ? `${rows.length} dataset${rows.length === 1 ? '' : 's'}` : ''}</span>
                <label className='flex items-center gap-1.5'><input type='checkbox' className='accent-[#2a2926]' checked={archived} onChange={e => set({ archived: e.target.checked ? '1' : '' })} /> Show archived instead</label>
                {filtering && <button type='button' className='hover:text-foreground underline underline-offset-4' onClick={() => setParams(archived ? { archived: '1' } : {}, { replace: true })}>Clear filters</button>}
              </div>

              <div className='mt-3'>
                {list.loading && !list.data ? <Loading rows={5} /> : list.error ? <ErrorState message='The datasets could not be loaded.' onRetry={list.reload} /> : rows.length === 0 ? (
                  filtering ? <EmptyState title='No datasets match.'>Try a different search, or clear the filters.</EmptyState> : (
                    <EmptyState title={archived ? 'Nothing is archived.' : 'No datasets yet.'} action={!archived && canWrite && <button type='button' className={btn} onClick={() => setImporting(true)}>Import the first dataset</button>}>
                      {archived ? 'Archived datasets are kept, but hidden from the main list.' : 'Import a CSV, Excel or JSON file, or type a small table in by hand. Then clean it, analyse it and chart it here.'}
                    </EmptyState>
                  )
                ) : (
                  <ul className='divide-y border-y'>
                    {rows.map(d => (
                      <li key={d.id} className='py-3.5'>
                        <div className='flex flex-wrap items-start justify-between gap-x-4 gap-y-1'>
                          <Link to={`/team/data/${d.id}`} className='min-w-0 font-medium hover:underline'>{d.title}</Link>
                          <span className='flex gap-1.5'><Chip tone='soft'>{typeLabel(d.data_type)}</Chip>{d.steps.length > 0 && <Chip>{d.steps.length} change{d.steps.length === 1 ? '' : 's'}</Chip>}</span>
                        </div>
                        <p className='text-muted-foreground mt-0.5 text-xs'>
                          {(d.row_count ?? 0).toLocaleString('en-ZA')} rows · {d.col_count ?? d.columns.length} columns{d.source_name ? ` · ${d.source_name}` : ''}{d.coverage_start ? ` · ${d.coverage_start.slice(0, 10)} to ${(d.coverage_end ?? '').slice(0, 10)}` : ''} · Added {fmtDate(d.created_at)}
                        </p>
                        {d.description && <p className='text-muted-foreground mt-1 line-clamp-2 max-w-3xl text-sm'>{d.description}</p>}
                        <div className='mt-1.5 flex flex-wrap items-center justify-between gap-2'>
                          <span className='text-muted-foreground text-xs'>{used(d.id).length === 0 ? 'Not used in an investigation yet' : `Used in ${used(d.id).length} investigation${used(d.id).length === 1 ? '' : 's'}`}</span>
                          <TagList tags={d.tags} to={t => `/team/data?tag=${encodeURIComponent(t)}`} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <div className='mt-5'>
              {analyses.loading && !analyses.data ? <Loading rows={4} /> : analyses.error ? <ErrorState message='The analyses could not be loaded.' onRetry={analyses.reload} /> : (analyses.data ?? []).length === 0 ? (
                <EmptyState title='No saved analyses yet.' action={<button type='button' className={btnGhost} onClick={() => set({ view: '' })}>Open a dataset to start</button>}>
                  Open a dataset, choose what you want to find out, and save the result. It appears here and can be linked to an investigation.
                </EmptyState>
              ) : (
                <ul className='divide-y border-y'>
                  {(analyses.data ?? []).map(a => (
                    <li key={a.id} className='py-3.5'>
                      <div className='flex flex-wrap items-start justify-between gap-x-4'>
                        <Link to={`/team/data/analyses/${a.id}`} className='font-medium hover:underline'>{a.title}</Link>
                        <Chip tone='soft'>{a.config.mode === 'chart' ? 'Chart' : 'Table'}</Chip>
                      </div>
                      <p className='text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-1 text-xs'>
                        <BarChart3 className='size-3.5' aria-hidden='true' /> From <Link to={`/team/data/${a.dataset_id}`} className='hover:underline'>{dsName(a.dataset_id)}</Link>
                        {invName(a.investigation_id) && <> · <Link to={`/team/investigations/${a.investigation_id}/data`} className='hover:underline'>{invName(a.investigation_id)}</Link></>} · Updated {fmtDate(a.updated_at)}
                      </p>
                      {a.interpretation && <p className='text-muted-foreground mt-1 line-clamp-2 max-w-3xl text-sm'>{a.interpretation}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}

      <ImportDialog open={importing} onClose={() => setImporting(false)} onImported={id => { setImporting(false); navigate(`/team/data/${id}`) }} />
      <ManualDialog open={manual} onClose={() => setManual(false)} onCreated={id => { setManual(false); navigate(`/team/data/${id}`) }} />
    </div>
  )
}
