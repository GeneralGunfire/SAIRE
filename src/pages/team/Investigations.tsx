import { useMemo } from 'react'

import { Link, useSearchParams } from 'react-router-dom'
import { LayoutList, Rows3 } from 'lucide-react'

import { Chip, EmptyState, ErrorState, SearchBox, Select, TagList, useTeam } from '@/components/research/ui'
import { PageHeader, SetupNotice } from '@/components/team/ui'
import { Loading } from '@/components/ui/loading'
import { relativeTime } from '@/lib/team/dashboard'
import { isSetupError } from '@/lib/research/db'
import { listExtras, listInvestigations, listTags, type InvSort } from '@/lib/research/investigations'
import { categoryLabel, CATEGORIES, fmtDate, INVESTIGATION_STATUSES, isClosed, normaliseStatus, statusLabel, type Investigation, type Member } from '@/lib/research/types'
import { usePermissions } from '@/lib/team/roles'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { cn } from '@/lib/utils'

const SORTS = [
  { value: 'updated', label: 'Recently updated' },
  { value: 'created', label: 'Recently created' },
  { value: 'title', label: 'Title A to Z' },
  { value: 'target', label: 'Target date' },
] as const

export default function InvestigationsPage() {
  useTitle('Investigations — SAIRE Team')
  const [params, setParams] = useSearchParams()
  const { people, name } = useTeam()
  const q = (params.get('q') ?? '').trim()
  const status = params.get('status') ?? ''
  const category = params.get('category') ?? ''
  const member = params.get('member') ?? ''
  const tag = params.get('tag') ?? ''
  const sort = (SORTS.some(s => s.value === params.get('sort')) ? params.get('sort') : 'updated') as InvSort
  const archived = params.get('view') === 'archived'
  const compact = params.get('layout') === 'compact'

  const list = useAsync(() => listInvestigations({ q, status, category, member, tag, sort, archived }), [q, status, category, member, tag, sort, archived])
  const extras = useAsync(listExtras, [])
  const tags = useAsync(listTags, [])
  // for the "pick up" strip: always the three most recently updated open investigations, regardless of filters
  const recent = useAsync(() => listInvestigations({ sort: 'updated' }), [])

  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k)
    setParams(next, { replace: true })
  }
  const filtering = !!(q || status || category || member || tag)
  const membersBy = useMemo(() => {
    const m = new Map<string, Member[]>()
    for (const r of extras.data?.members ?? []) m.set(r.investigation_id, [...(m.get(r.investigation_id) ?? []), r])
    return m
  }, [extras.data])

  const setup = isSetupError(list.err)
  const { canWrite } = usePermissions()

  return (
    <>
      <PageHeader
        title='Investigations'
        description='Each investigation is a working environment: its question, sources, evidence, notes and writing, with Claude alongside.'
        action={canWrite ? { href: '/team/investigations/new', label: 'New investigation' } : undefined}
      />

      {setup ? (
        <div className='mt-8'>
          <SetupNotice />
        </div>
      ) : (
        <>
          {!archived && !filtering && (recent.data ?? []).filter(i => !isClosed(i.status)).length > 0 && (
            <section aria-labelledby='pick-up' className='mt-10'>
              <h2 id='pick-up' className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>
                Pick up where you left off
              </h2>
              <ul className='mt-3 grid gap-3 md:grid-cols-3'>
                {(recent.data ?? []).filter(i => !isClosed(i.status)).slice(0, 3).map(i => (
                  <li key={i.id}>
                    <Link to={`/team/investigations/${i.id}`} className='hover:bg-muted/50 block h-full rounded-xl border bg-white p-4 transition-colors'>
                      <span className='text-muted-foreground text-[11px]'>
                        {statusLabel(i.status)} · {relativeTime(i.updated_at)}
                      </span>
                      <span className='mt-1 line-clamp-2 block font-semibold tracking-tight'>{i.title}</span>
                      {i.research_question && <span className='text-muted-foreground mt-1 line-clamp-2 block text-xs'>{i.research_question}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className='mt-10 flex flex-wrap items-center justify-between gap-3 border-b'>
            <div role='tablist' aria-label='Which investigations' className='flex gap-5'>
              {[
                [false, 'Current'],
                [true, 'Archived'],
              ].map(([a, label]) => (
                <button
                  key={String(label)}
                  role='tab'
                  type='button'
                  aria-selected={archived === a}
                  onClick={() => set({ view: a ? 'archived' : '', status: '' })}
                  className={cn('-mb-px border-b-2 pb-3 text-sm transition-colors', archived === a ? 'border-foreground font-medium' : 'text-muted-foreground hover:text-foreground border-transparent')}
                >
                  {label as string}
                </button>
              ))}
            </div>
            <div className='mb-2 flex items-center gap-1' role='group' aria-label='Layout'>
              <button type='button' aria-pressed={!compact} aria-label='Detailed list' title='Detailed list' onClick={() => set({ layout: '' })} className={cn('grid size-8 place-items-center rounded-md', !compact ? 'bg-muted' : 'text-muted-foreground hover:bg-muted/60')}>
                <LayoutList className='size-4' />
              </button>
              <button type='button' aria-pressed={compact} aria-label='Compact list' title='Compact list' onClick={() => set({ layout: 'compact' })} className={cn('grid size-8 place-items-center rounded-md', compact ? 'bg-muted' : 'text-muted-foreground hover:bg-muted/60')}>
                <Rows3 className='size-4' />
              </button>
            </div>
          </div>

          <form role='search' onSubmit={e => e.preventDefault()} className='mt-5 flex flex-wrap gap-2'>
            <SearchBox label='Search investigations' value={q} onCommit={v => set({ q: v })} className='min-w-0 flex-1 sm:max-w-xs' placeholder='Search title, question, background…' />
            {!archived && <Select aria-label='Status' className='w-40' value={status} onChange={v => set({ status: v })} placeholder='Any status' options={INVESTIGATION_STATUSES.filter(s => s.value !== 'archived')} />}
            <Select aria-label='Type' className='w-48' value={category} onChange={v => set({ category: v })} placeholder='Any type' options={CATEGORIES} />
            <Select aria-label='Team member' className='w-44' value={member} onChange={v => set({ member: v })} placeholder='Any member' options={people.map(p => ({ value: p.id, label: name(p.id) }))} />
            <Select aria-label='Tag' className='w-40' value={tag} onChange={v => set({ tag: v })} placeholder='Any tag' options={(tags.data ?? []).map(([t, n]) => ({ value: t, label: `${t} (${n})` }))} />
            <Select aria-label='Sort' className='w-44' value={sort} onChange={v => set({ sort: v === 'updated' ? '' : v })} options={SORTS} />
            {filtering && (
              <button type='button' onClick={() => setParams(archived ? { view: 'archived' } : {}, { replace: true })} className='text-muted-foreground hover:text-foreground px-2 text-sm'>
                Clear
              </button>
            )}
          </form>

          <div className='mt-6'>
            {list.loading && !list.data ? (
              <Loading rows={5} />
            ) : list.error ? (
              <ErrorState message='Investigations could not be loaded.' onRetry={list.reload} />
            ) : !list.data || list.data.length === 0 ? (
              filtering ? (
                <EmptyState title='No investigations match.'>Try a different search, or clear the filters.</EmptyState>
              ) : archived ? (
                <EmptyState title='Nothing is archived.'>Archived investigations keep all their research and appear here.</EmptyState>
              ) : (
                <EmptyState title='No investigations yet.' action={<Link to='/team/investigations/new' className='bg-primary text-primary-foreground inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium'>Start the first one</Link>}>
                  An investigation brings together a question, the sources and evidence for it, your notes and writing, and Claude.
                </EmptyState>
              )
            ) : (
              <ul className='divide-y border-y'>
                {list.data.map(i => (
                  <Row key={i.id} i={i} compact={compact} stats={extras.data?.stats.get(i.id)} members={membersBy.get(i.id) ?? []} name={name} />
                ))}
              </ul>
            )}
            {list.data && list.data.length > 0 && <p className='text-muted-foreground mt-3 text-xs'>{list.data.length} investigation{list.data.length === 1 ? '' : 's'}</p>}
          </div>
        </>
      )}
    </>
  )
}

function Row({ i, compact, stats, members, name }: { i: Investigation; compact: boolean; stats?: { sources: number; questions: number; unanswered: number; findings: number; notes: number }; members: Member[]; name: (id: string) => string }) {
  const s = normaliseStatus(i.status)
  const overdue = i.target_date && !isClosed(s) && new Date(`${i.target_date}T23:59:59`) < new Date()
  return (
    <li>
      <Link to={`/team/investigations/${i.id}`} className='hover:bg-muted/50 group -mx-2 block rounded-md px-2 py-4 transition-colors'>
        <div className='flex flex-wrap items-start justify-between gap-x-4 gap-y-1'>
          <span className='min-w-0 flex-1'>
            <span className={cn('block font-semibold tracking-tight group-hover:underline', compact ? 'truncate text-base' : 'text-lg')}>{i.title}</span>
            {!compact && (i.research_question || i.summary) && <span className='text-muted-foreground mt-0.5 line-clamp-2 block max-w-3xl text-sm'>{i.research_question ?? i.summary}</span>}
          </span>
          <span className='flex shrink-0 items-center gap-2'>
            {i.priority === 'high' && <Chip tone='amber'>High priority</Chip>}
            <Chip tone={s === 'completed' ? 'soft' : 'dark'}>{statusLabel(s)}</Chip>
          </span>
        </div>
        <div className='text-muted-foreground mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs'>
          <span>Updated {relativeTime(i.updated_at)}</span>
          {!compact && <span>Created {fmtDate(i.created_at)}</span>}
          {categoryLabel(i.category) && <span>{categoryLabel(i.category)}</span>}
          {i.location && <span>{i.location}</span>}
          {i.target_date && <span className={overdue ? 'text-blue-700' : undefined}>Target {fmtDate(i.target_date)}{overdue ? ' (passed)' : ''}</span>}
          {members.length > 0 && <span>{members.map(m => name(m.user_id)).join(', ')}</span>}
        </div>
        {!compact && (
          <div className='mt-2 flex flex-wrap items-center justify-between gap-2'>
            <span className='text-muted-foreground flex flex-wrap gap-x-4 text-xs'>
              {stats ? (
                <>
                  <span>{stats.sources} source{stats.sources === 1 ? '' : 's'}</span>
                  <span>{stats.questions} question{stats.questions === 1 ? '' : 's'}{stats.unanswered ? `, ${stats.unanswered} open` : ''}</span>
                  <span>{stats.findings} finding{stats.findings === 1 ? '' : 's'}</span>
                  <span>{stats.notes} note{stats.notes === 1 ? '' : 's'}</span>
                </>
              ) : (
                <span>No research recorded yet</span>
              )}
            </span>
            <TagList tags={i.tags ?? []} />
          </div>
        )}
      </Link>
    </li>
  )
}
