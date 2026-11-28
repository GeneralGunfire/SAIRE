import { Link } from 'react-router-dom'

import { AttentionList, ContinueArticle, HeatGrid, JumpTo, Last30, LatestActivity, Mod, Stat, StatusMix, WeeklyChart } from '@/components/team/dashboard/modules'
import { RefreshButton } from '@/components/team/refresh-button'
import { SetupNotice } from '@/components/team/ui'
import { WaveBand } from '@/components/ui/charts'
import { Bar } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import { dayKey, getDashboardData, greeting, longDate, type DashboardData } from '@/lib/team/dashboard'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'

const WEEK = 7 * 86_400_000

export default function DashboardPage() {
  useTitle('Dashboard — SAIRE Team')
  const me = useMe()
  const { data, loading, error, reload } = useAsync(() => getDashboardData(me.id), [me.id])
  const name = me.display_name ?? me.username

  return (
    <div data-wide className='pb-4'>
      <header className='flex flex-wrap items-end justify-between gap-x-6 gap-y-4'>
        <div>
          <p className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>{longDate()}</p>
          <h1 className='text-foreground mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl'>
            {greeting()}
            {name ? `, ${name}` : ''}.
          </h1>
          <p className='text-muted-foreground mt-1 text-sm'>Examining the issues that shape South Africa.</p>
        </div>
        <div className='flex flex-wrap items-center gap-3'>
          <RefreshButton onRefresh={reload} busy={loading && !!data} />
          <nav className='flex flex-wrap gap-1.5' aria-label='Quick links'>
            {[
              ['Investigations', '/team/investigations'],
              ['Work Sessions', '/team/work-sessions'],
            ].map(([t, to]) => (
              <Link key={to} to={to} className='border-border text-muted-foreground hover:bg-secondary hover:text-foreground inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium transition-colors'>
                {t}
              </Link>
            ))}
            <Link to='/team/investigations/new' className='bg-primary text-primary-foreground hover:bg-primary/85 inline-flex h-8 items-center rounded-md px-3 text-xs font-medium transition-colors'>
              New investigation
            </Link>
          </nav>
        </div>
      </header>

      <div className='mt-2 overflow-hidden' aria-hidden='true'>
        <WaveBand drift tone='navy' />
      </div>

      {error || data?.failed ? (
        <div role='alert' className='text-destructive mt-8 flex flex-wrap items-center gap-4 text-sm'>
          <p>Could not load the dashboard.</p>
          <button type='button' onClick={reload} className='underline underline-offset-4'>
            Try again
          </button>
        </div>
      ) : data?.setupNeeded ? (
        <div className='mt-8'>
          <SetupNotice />
        </div>
      ) : !data ? (
        <Skeleton />
      ) : (
        <Content data={data} />
      )}
    </div>
  )
}

function Content({ data }: { data: DashboardData }) {
  const inMine = data.investigations.filter(i => data.mine.has(i.id))
  const open = inMine.filter(i => i.status !== 'archived' && i.status !== 'complete')
  const lead = open[0] ?? data.investigations.find(i => i.status !== 'archived') ?? null
  const updated = data.investigations.filter(i => data.generatedAt - new Date(i.updated_at).getTime() < WEEK).length
  const total = data.investigations.length
  const active = data.investigations.filter(i => i.status === 'active').length
  const today = dayKey(data.generatedAt)

  return (
    <>
      <dl className='border-border mt-4 grid grid-cols-2 gap-x-6 gap-y-5 border-t pt-5 sm:grid-cols-3 lg:grid-cols-6'>
        <Stat k='Investigations' value={total} to='/team/investigations' note={total ? `${active} active` : undefined} />
        <Stat k='Yours' value={open.length} to='/team/investigations' note='open, you belong to' />
        <Stat k='Draft' value={data.investigations.filter(i => i.status === 'draft').length} to='/team/investigations?status=draft' note='not started yet' />
        <Stat k='This week' value={data.calendar.thisWeek} note='recorded events' />
        <Stat k='Updated' value={updated} note='in the last 7 days' />
        <Stat k='To review' value={data.attention.length} warn note={data.attention.length ? 'missing the basics' : 'all clear'} />
      </dl>

      <div className='mt-8 grid gap-x-10 gap-y-8 lg:grid-cols-12'>
        {/* row 1: activity */}
        <Mod title='Activity, last 12 weeks' span='lg:col-span-6'>
          <WeeklyChart calendar={data.calendar} />
        </Mod>
        <Mod title='Last five weeks' span='lg:col-span-3'>
          <HeatGrid calendar={data.calendar} today={today} />
        </Mod>
        <Mod title='Investigations' link='All' to='/team/investigations' span='lg:col-span-3'>
          <StatusMix investigations={data.investigations} />
        </Mod>

        {/* row 2: what happened */}
        <Mod title='Latest activity' span='lg:col-span-6'>
          <LatestActivity items={data.activity} now={data.generatedAt} />
        </Mod>
        <Mod title='Last 30 days' span='lg:col-span-3'>
          <Last30 mix={data.mix} />
        </Mod>
        <Mod title='Needs attention' link='Investigations' to='/team/investigations' span='lg:col-span-3'>
          <AttentionList items={data.attention} />
        </Mod>

        {/* row 3 */}
        <Mod title='Continue where you left off' span='lg:col-span-6'>
          <ContinueArticle inv={lead} members={lead ? (data.memberCounts[lead.id] ?? 0) : 0} now={data.generatedAt} />
        </Mod>
        <Mod title='Jump to' span='lg:col-span-6'>
          <JumpTo />
        </Mod>
      </div>
    </>
  )
}

function Skeleton() {
  return (
    <div role='status' aria-busy='true' className='nf-fade mt-4'>
      <span className='sr-only'>Loading…</span>
      <div className='border-border grid grid-cols-2 gap-6 border-t pt-5 sm:grid-cols-3 lg:grid-cols-6'>
        {[0, 1, 2, 3, 4, 5].map(i => (
          <Bar key={i} step={i} className='h-14' />
        ))}
      </div>
      <div className='mt-8 grid gap-x-10 gap-y-8 lg:grid-cols-12'>
        <Bar className='h-44 lg:col-span-6' />
        <Bar step={1} className='h-44 lg:col-span-3' />
        <Bar step={2} className='h-44 lg:col-span-3' />
        <Bar step={3} className='h-40 lg:col-span-6' />
        <Bar step={4} className='h-40 lg:col-span-3' />
        <Bar step={5} className='h-40 lg:col-span-3' />
      </div>
    </div>
  )
}

export { Content as DashboardContent }
