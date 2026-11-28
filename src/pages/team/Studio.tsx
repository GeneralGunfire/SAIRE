import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { LayoutTemplate, Plus } from 'lucide-react'

import { btn, btnGhost, Chip, EmptyState, ErrorState, SearchBox, Select, TagList, useTeam } from '@/components/research/ui'
import { SetupNotice } from '@/components/team/ui'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import { listArticles } from '@/lib/articles/api'
import { STATUSES, statusLabel } from '@/lib/articles/workflow'
import { wordCount } from '@/lib/notes/doc'
import { isSetupError } from '@/lib/research/db'
import { listInvestigations } from '@/lib/research/investigations'
import { fmtDate } from '@/lib/research/types'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { usePermissions } from '@/lib/team/roles'
import { cn } from '@/lib/utils'

const SORTS = [{ value: 'updated', label: 'Recently changed' }, { value: 'created', label: 'Recently started' }, { value: 'title', label: 'Title A to Z' }] as const

/** Article Studio: every article, where it is in the editorial process, and who is waiting on whom. */
export default function Studio() {
  useTitle('Article Studio — SAIRE Team')
  const navigate = useNavigate()
  const me = useMe()
  const { canWrite } = usePermissions()
  const { name } = useTeam()
  const [params, setParams] = useSearchParams()
  const q = (params.get('q') ?? '').trim()
  const status = params.get('status') ?? ''
  const inv = params.get('investigation') ?? ''
  const mine = params.get('show') === 'mine'
  const archived = params.get('archived') === '1'
  const sort = (SORTS.some(s => s.value === params.get('sort')) ? params.get('sort') : 'updated') as (typeof SORTS)[number]['value']
  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k)
    setParams(next, { replace: true })
  }

  const list = useAsync(() => listArticles({ q, status, investigationId: inv || undefined, archived, mine: mine ? me.id : undefined, sort }), [q, status, inv, archived, mine, sort, me.id])
  const all = useAsync(() => listArticles({ archived: false }), [])
  const invs = useAsync(() => listInvestigations({ sort: 'title' }), [])
  const invName = (id: string | null) => (id ? (invs.data ?? []).find(i => i.id === id)?.title : null)
  const filtering = !!(q || status || inv || mine)
  const count = (s: string) => (all.data ?? []).filter(a => a.status === s).length
  const waiting = (all.data ?? []).filter(a => a.status === 'review' && a.created_by !== me.id)
  const setup = isSetupError(list.err)

  return (
    <div data-wide>
      <div className='flex flex-wrap items-end justify-between gap-4'>
        <div>
          <h1 className='text-3xl font-bold tracking-[-0.025em] sm:text-4xl'>Article Studio</h1>
          <p className='text-muted-foreground mt-2 max-w-2xl'>Turn an investigation into a published article. Every claim is checked against evidence, every article is reviewed, and every version is kept.</p>
        </div>
        {canWrite && (
          <div className='flex flex-wrap gap-2'>
            <button type='button' className={btnGhost} onClick={() => navigate('/team/studio/new?format=story')}><LayoutTemplate className='size-4' aria-hidden='true' /> New story</button>
            <button type='button' className={btn} onClick={() => navigate('/team/studio/new')}><Plus className='size-4' aria-hidden='true' /> New article</button>
          </div>
        )}
      </div>

      {setup ? <div className='mt-8'><SetupNotice /></div> : (
        <>
          {waiting.length > 0 && !filtering && (
            <section className='mt-8 rounded-xl border border-blue-600/40 bg-blue-600/10 p-4' aria-label='Waiting for review'>
              <h2 className='text-sm font-semibold text-blue-900'>Waiting for a review</h2>
              <ul className='mt-2 space-y-1 text-sm'>{waiting.map(a => <li key={a.id}><Link to={`/team/studio/${a.id}`} className='underline underline-offset-4'>{a.title || 'Untitled article'}</Link> <span className='text-muted-foreground'>by {name(a.created_by)}</span></li>)}</ul>
            </section>
          )}

          <ul className='mt-8 flex flex-wrap gap-2' aria-label='Stages'>
            {STATUSES.map(s => (
              <li key={s.value}>
                <button type='button' aria-pressed={status === s.value} onClick={() => set({ status: status === s.value ? '' : s.value })} className={cn('rounded-full border px-3 py-1.5 text-sm transition-colors', status === s.value ? 'bg-primary text-primary-foreground border-transparent' : 'hover:bg-muted')} title={s.hint}>
                  {s.label} <span className={status === s.value ? 'opacity-70' : 'text-muted-foreground'}>{count(s.value)}</span>
                </button>
              </li>
            ))}
          </ul>

          <form role='search' onSubmit={e => e.preventDefault()} className='mt-5 flex flex-wrap gap-2'>
            <SearchBox label='Search articles' value={q} onCommit={v => set({ q: v })} className='min-w-56 flex-1 sm:max-w-sm' placeholder='Search titles and text' />
            <Select aria-label='Investigation' className='w-56' value={inv} onChange={v => set({ investigation: v })} placeholder='Any investigation' options={[{ value: 'none', label: 'Not in an investigation' }, ...(invs.data ?? []).map(i => ({ value: i.id, label: i.title.slice(0, 50) }))]} />
            <Select aria-label='Show' className='w-48' value={mine ? 'mine' : ''} onChange={v => set({ show: v })} placeholder='Everyone’s' options={[{ value: 'mine', label: 'Written by me' }]} />
            <Select aria-label='Sort' className='w-48' value={sort} onChange={v => set({ sort: v === 'updated' ? '' : v })} options={SORTS} />
          </form>
          <div className='text-muted-foreground mt-3 flex items-center gap-4 text-xs'>
            <span>{list.data ? `${list.data.length} article${list.data.length === 1 ? '' : 's'}` : ''}</span>
            <label className='flex items-center gap-1.5'><input type='checkbox' className='accent-[#2a2926]' checked={archived} onChange={e => set({ archived: e.target.checked ? '1' : '' })} /> Show archived instead</label>
            {filtering && <button type='button' className='hover:text-foreground underline underline-offset-4' onClick={() => setParams(archived ? { archived: '1' } : {}, { replace: true })}>Clear filters</button>}
          </div>

          <div className='mt-3'>
            {list.loading && !list.data ? <Loading rows={5} /> : list.error ? <ErrorState message='The articles could not be loaded.' onRetry={list.reload} /> : (list.data ?? []).length === 0 ? (
              filtering ? <EmptyState title='No articles match.'>Try a different search, or clear the filters.</EmptyState> : (
                <EmptyState title={archived ? 'Nothing is archived.' : 'No articles yet.'} action={!archived && canWrite && <button type='button' className={btn} onClick={() => navigate('/team/studio/new')}>Start the first article</button>}>
                  An article starts as an idea or an outline, is written with its sources one click away, and ends reviewed and published.
                </EmptyState>
              )
            ) : (
              <ul className='divide-y border-y'>
                {(list.data ?? []).map(a => (
                  <li key={a.id} className='py-3.5'>
                    <div className='flex flex-wrap items-start justify-between gap-x-4 gap-y-1'>
                      <Link to={`/team/studio/${a.id}`} className='min-w-0 font-medium hover:underline'>{a.title || 'Untitled article'}</Link>
                      <span className='flex gap-1.5'>{a.format === 'story' && <Chip tone='soft'>Story · {a.pages?.length ?? 0} pages</Chip>}<Chip tone={a.status === 'published' || a.status === 'approved' ? 'dark' : a.status === 'revision' ? 'amber' : 'soft'}>{statusLabel(a.status)}</Chip></span>
                    </div>
                    {a.subtitle && <p className='text-muted-foreground mt-0.5 text-sm'>{a.subtitle}</p>}
                    <div className='mt-1.5 flex flex-wrap items-center justify-between gap-2'>
                      <span className='text-muted-foreground text-xs'>Written by {a.created_by === me.id ? `${name(a.created_by)} (you)` : name(a.created_by)} · {wordCount(a.body).toLocaleString('en-ZA')} words · {fmtDate(a.updated_at)}{invName(a.investigation_id) ? ` · ${invName(a.investigation_id)}` : ''}</span>
                      <TagList tags={a.tags ?? []} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  )
}
