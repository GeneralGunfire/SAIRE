import { useMemo } from 'react'

import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Archive, BarChart3, Pin, Plus } from 'lucide-react'

import { AiBadge, btn, btnSm, Chip, EmptyState, ErrorState, SearchBox, Select, TagList, useTeam } from '@/components/research/ui'
import { SetupNotice } from '@/components/team/ui'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import { listAnalyses, listDatasets } from '@/lib/data/api'
import { listNotes, noteTags, patchNote } from '@/lib/notes/api'
import { isSetupError } from '@/lib/research/db'
import { listInvestigations } from '@/lib/research/investigations'
import { fmtDate, NOTE_KINDS, noteKindLabel, type Note } from '@/lib/research/types'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { usePermissions } from '@/lib/team/roles'
import { cn } from '@/lib/utils'

const SORTS = [{ value: 'updated', label: 'Recently changed' }, { value: 'created', label: 'Recently started' }, { value: 'title', label: 'Title A to Z' }] as const

/** Your own thinking and the analyses behind it, in one place. */
export default function Analysis() {
  useTitle('Analysis & Notes — SAIRE Team')
  const navigate = useNavigate()
  const me = useMe()
  const { canWrite } = usePermissions()
  const { name } = useTeam()
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'analyses' ? 'analyses' : 'notes'
  const q = (params.get('q') ?? '').trim()
  const kind = params.get('kind') ?? ''
  const tag = params.get('tag') ?? ''
  const inv = params.get('investigation') ?? ''
  const show = params.get('show') ?? ''
  const sort = (SORTS.some(s => s.value === params.get('sort')) ? params.get('sort') : 'updated') as (typeof SORTS)[number]['value']
  const archived = params.get('archived') === '1'

  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k)
    setParams(next, { replace: true })
  }
  const notes = useAsync(() => listNotes({ q, kind, tag, investigationId: inv || undefined, archived, sort, pinned: show === 'pinned', openFollowUps: show === 'followups', mine: show === 'mine' ? me.id : undefined, assignee: show === 'assigned' ? me.id : undefined }), [q, kind, tag, inv, archived, sort, show, me.id])
  const tags = useAsync(noteTags, [])
  const invs = useAsync(() => listInvestigations({ sort: 'title' }), [])
  const analyses = useAsync(() => listAnalyses(), [])
  const datasets = useAsync(() => listDatasets({ archived: false }), [])
  const filtering = !!(q || kind || tag || inv || show)
  const invName = (id: string | null) => (id ? (invs.data ?? []).find(i => i.id === id)?.title : null)
  const dsName = (id: string) => (datasets.data ?? []).find(d => d.id === id)?.title ?? 'A dataset'
  const open = useMemo(() => (notes.data ?? []).filter(n => n.kind === 'follow_up' && !n.done).length, [notes.data])
  const setup = isSetupError(notes.err)

  return (
    <div data-wide>
      <div className='flex flex-wrap items-end justify-between gap-4'>
        <div>
          <h1 className='text-3xl font-bold tracking-[-0.025em] sm:text-4xl'>Analysis &amp; Notes</h1>
          <p className='text-muted-foreground mt-2 max-w-2xl'>Your own thinking, kept apart from source material and from verified findings. Link a note to the sources, data and analyses it rests on.</p>
        </div>
        {canWrite && <button type='button' className={btn} onClick={() => navigate('/team/analysis/new')}><Plus className='size-4' aria-hidden='true' /> New note</button>}
      </div>

      {setup ? <div className='mt-8'><SetupNotice /></div> : (
        <>
          <div className='mt-8 flex items-center gap-1 border-b' role='tablist' aria-label='What to show'>
            {(['notes', 'analyses'] as const).map(v => (
              <button key={v} type='button' role='tab' aria-selected={view === v} onClick={() => set({ view: v === 'notes' ? '' : v })} className={cn('-mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors', view === v ? 'border-foreground' : 'text-muted-foreground hover:text-foreground border-transparent')}>
                {v === 'notes' ? 'Notes' : `Saved analyses${analyses.data ? ` (${analyses.data.length})` : ''}`}
              </button>
            ))}
          </div>

          {view === 'notes' ? (
            <>
              <form role='search' onSubmit={e => e.preventDefault()} className='mt-5 flex flex-wrap gap-2'>
                <SearchBox label='Search notes' value={q} onCommit={v => set({ q: v })} className='min-w-56 flex-1 sm:max-w-sm' placeholder='Search titles and text' />
                <Select aria-label='Kind of note' className='w-52' value={kind} onChange={v => set({ kind: v })} placeholder='All kinds' options={NOTE_KINDS} />
                <Select aria-label='Tag' className='w-40' value={tag} onChange={v => set({ tag: v })} placeholder='Any tag' options={(tags.data ?? []).map(([t, n]) => ({ value: t, label: `${t} (${n})` }))} />
                <Select aria-label='Investigation' className='w-56' value={inv} onChange={v => set({ investigation: v })} placeholder='Any investigation' options={[{ value: 'none', label: 'Not in an investigation' }, ...(invs.data ?? []).map(i => ({ value: i.id, label: i.title.slice(0, 50) }))]} />
                <Select aria-label='Show' className='w-48' value={show} onChange={v => set({ show: v })} placeholder='Everything' options={[{ value: 'pinned', label: 'Pinned' }, { value: 'followups', label: 'Open follow-ups' }, { value: 'assigned', label: 'Given to me' }, { value: 'mine', label: 'Written by me' }]} />
                <Select aria-label='Sort' className='w-48' value={sort} onChange={v => set({ sort: v === 'updated' ? '' : v })} options={SORTS} />
              </form>
              <div className='text-muted-foreground mt-3 flex items-center gap-4 text-xs'>
                <span>{notes.data ? `${notes.data.length} note${notes.data.length === 1 ? '' : 's'}` : ''}{open > 0 && show !== 'followups' ? ` · ${open} open follow-up${open === 1 ? '' : 's'}` : ''}</span>
                <label className='flex items-center gap-1.5'><input type='checkbox' className='accent-[#2a2926]' checked={archived} onChange={e => set({ archived: e.target.checked ? '1' : '' })} /> Show archived instead</label>
                {filtering && <button type='button' className='hover:text-foreground underline underline-offset-4' onClick={() => setParams(archived ? { archived: '1' } : {}, { replace: true })}>Clear filters</button>}
              </div>

              <div className='mt-3'>
                {notes.loading && !notes.data ? <Loading rows={5} /> : notes.error ? <ErrorState message='The notes could not be loaded.' onRetry={notes.reload} /> : (notes.data ?? []).length === 0 ? (
                  filtering ? <EmptyState title='No notes match.'>Try a different search, or clear the filters.</EmptyState> : (
                    <EmptyState title={archived ? 'Nothing is archived.' : 'No notes yet.'} action={!archived && canWrite && <button type='button' className={btn} onClick={() => navigate('/team/analysis/new')}>Write the first note</button>}>
                      Capture a thought, a hypothesis or a lead as soon as you have it. You can organise and link it later.
                    </EmptyState>
                  )
                ) : (
                  <ul className='divide-y border-y'>
                    {(notes.data ?? []).map(n => <Row key={n.id} n={n} invName={invName(n.investigation_id)} author={name(n.created_by)} assignee={name(n.assignee)} onChanged={notes.reload} />)}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <div className='mt-5'>
              {analyses.loading && !analyses.data ? <Loading rows={4} /> : (analyses.data ?? []).length === 0 ? (
                <EmptyState title='No saved analyses yet.' action={<Link to='/team/data' className={btn}>Open Data &amp; Statistics</Link>}>Analyses are built from a dataset in Data &amp; Statistics, then saved. They appear here and can be linked from your notes.</EmptyState>
              ) : (
                <ul className='divide-y border-y'>
                  {(analyses.data ?? []).map(a => (
                    <li key={a.id} className='py-3.5'>
                      <div className='flex flex-wrap items-start justify-between gap-x-4'>
                        <Link to={`/team/data/analyses/${a.id}`} className='font-medium hover:underline'>{a.title}</Link>
                        <span className='flex gap-1.5'><Chip tone='soft'>{a.config.mode === 'chart' ? 'Chart' : 'Table'}</Chip></span>
                      </div>
                      <p className='text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-1 text-xs'><BarChart3 className='size-3.5' aria-hidden='true' /> From <Link to={`/team/data/${a.dataset_id}`} className='hover:underline'>{dsName(a.dataset_id)}</Link>{invName(a.investigation_id) ? ` · ${invName(a.investigation_id)}` : ''} · Updated {fmtDate(a.updated_at)}</p>
                      {a.interpretation && <p className='text-muted-foreground mt-1 line-clamp-2 max-w-3xl text-sm'>{a.interpretation}</p>}
                      <p className='mt-1.5'><Link to={`/team/analysis/new?link=analysis:${a.id}:${encodeURIComponent(a.title)}${a.investigation_id ? `&investigation=${a.investigation_id}` : ''}&kind=analysis`} className={btnSm}><Plus className='size-3.5' aria-hidden='true' /> Write a note about this</Link></p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Row({ n, invName, author, assignee, onChanged }: { n: Note; invName: string | null | undefined; author: string; assignee: string; onChanged: () => void }) {
  const preview = n.body.replace(/\s+/g, ' ').slice(0, 220)
  return (
    <li className='py-3.5'>
      <div className='flex flex-wrap items-start justify-between gap-x-4 gap-y-1'>
        <Link to={`/team/analysis/${n.id}`} className='min-w-0 font-medium hover:underline'>
          {n.pinned && <Pin className='mr-1.5 inline size-3.5' aria-label='Pinned' />}{n.title || preview.slice(0, 80) || 'Untitled note'}
        </Link>
        <span className='flex flex-wrap items-center gap-1.5'>
          {n.origin === 'ai_suggested' && !n.reviewed && <AiBadge />}
          <Chip tone='soft'>{noteKindLabel(n.kind)}</Chip>
          {n.kind === 'follow_up' && <Chip tone={n.done ? 'soft' : 'amber'}>{n.done ? 'Done' : 'Open'}</Chip>}
          {n.assignee && !n.done && <Chip tone='soft'>For {assignee}{n.due_date ? `, due ${fmtDate(n.due_date)}` : ''}</Chip>}
        </span>
      </div>
      {n.title && preview && <p className='text-muted-foreground mt-1 line-clamp-2 max-w-3xl text-sm'>{preview}</p>}
      <div className='mt-1.5 flex flex-wrap items-center justify-between gap-2'>
        <span className='text-muted-foreground text-xs'>{author} · {fmtDate(n.updated_at)}{invName ? ` · ${invName}` : ''}</span>
        <span className='flex items-center gap-3'>
          <TagList tags={n.tags ?? []} to={t => `/team/analysis?tag=${encodeURIComponent(t)}`} />
          <button type='button' aria-label={n.pinned ? 'Unpin' : 'Pin'} title={n.pinned ? 'Unpin' : 'Pin'} className='text-muted-foreground hover:text-foreground' onClick={async () => { await patchNote(n.id, { pinned: !n.pinned }); onChanged() }}><Pin className='size-3.5' /></button>
          <button type='button' aria-label={n.archived ? 'Restore' : 'Archive'} title={n.archived ? 'Restore from archive' : 'Archive'} className='text-muted-foreground hover:text-foreground' onClick={async () => { await patchNote(n.id, { archived: !n.archived }); onChanged() }}><Archive className='size-3.5' /></button>
        </span>
      </div>
    </li>
  )
}
