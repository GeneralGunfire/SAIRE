import { Link, Outlet, useOutletContext, useParams } from 'react-router-dom'

import { InvestigationTabs } from '@/components/team/investigation-tabs'
import { Empty, ModulePlaceholder, Section, SetupNotice, StatusBadge } from '@/components/team/ui'
import { Loading } from '@/components/ui/loading'
import { investigationModules } from '@/lib/team/nav'
import { countMembers, formatDate, getInvestigation, type Investigation } from '@/lib/team/queries'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'

import NotFound from '../NotFound'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Ctx = { row: Investigation }

/** Project frame: title, status and the module tabs. Access is enforced by row-level security. */
export function InvestigationLayout() {
  const { id = '' } = useParams()
  const valid = UUID.test(id)
  const { data, loading } = useAsync(() => (valid ? getInvestigation(id) : Promise.resolve(null)), [id, valid])
  useTitle(data?.row ? `${data.row.title} — SAIRE Team` : 'Investigation — SAIRE Team')

  if (!valid) return <NotFound inApp />
  if (loading && !data) return <Loading variant='detail' />
  if (data?.setupNeeded) return <SetupNotice />
  if (!data?.row) return <NotFound inApp /> // either it does not exist or this account cannot see it

  return (
    <>
      <Link to='/team/investigations' className='text-muted-foreground hover:text-foreground text-sm'>
        ← Investigations
      </Link>
      <div className='mt-4 flex flex-wrap items-start justify-between gap-4'>
        <h1 className='max-w-2xl text-3xl font-semibold tracking-[-0.025em] text-balance sm:text-4xl'>{data.row.title}</h1>
        <StatusBadge status={data.row.status} />
      </div>
      <InvestigationTabs id={id} />
      <Outlet context={{ row: data.row } satisfies Ctx} />
    </>
  )
}

export function InvestigationOverview() {
  const { row } = useOutletContext<Ctx>()
  const { data: members } = useAsync(() => countMembers(row.id), [row.id])

  return (
    <>
      <Section title='Summary'>
        {row.summary ? (
          <p className='max-w-2xl leading-relaxed'>{row.summary}</p>
        ) : (
          <Empty title='No summary yet.'>Add a short description of the question and why it matters.</Empty>
        )}
      </Section>

      <Section title='Objectives'>
        {row.objectives ? (
          <p className='max-w-2xl leading-relaxed whitespace-pre-line'>{row.objectives}</p>
        ) : (
          <Empty title='No objectives set.'>Objectives describe what this investigation should establish.</Empty>
        )}
      </Section>

      <Section title='Details'>
        <dl className='grid max-w-xl grid-cols-[8rem_1fr] gap-y-3 text-sm'>
          <dt className='text-muted-foreground'>Status</dt>
          <dd className='capitalize'>{row.status}</dd>
          <dt className='text-muted-foreground'>Team members</dt>
          <dd>{members ?? '—'}</dd>
          <dt className='text-muted-foreground'>Created</dt>
          <dd>{formatDate(row.created_at)}</dd>
          <dt className='text-muted-foreground'>Last updated</dt>
          <dd>{formatDate(row.updated_at)}</dd>
        </dl>
      </Section>

      <Section title='Progress and activity'>
        <Empty title='Nothing to show yet.'>Progress and a history of changes will appear here as sources, evidence and notes are added.</Empty>
      </Section>
    </>
  )
}

export function InvestigationModule() {
  const { module: slug = '' } = useParams()
  const mod = investigationModules[slug]
  if (!mod) return <NotFound inApp />
  return (
    <>
      <p className='text-muted-foreground mt-8 max-w-xl'>{mod.description}</p>
      <ModulePlaceholder will={mod.will} />
    </>
  )
}
