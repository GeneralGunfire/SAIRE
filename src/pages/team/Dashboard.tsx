import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'

import { ActivityTimeline, AttentionStrip, Board, Continue, Figures, Pulse } from '@/components/team/dashboard/parts'
import { RefreshButton } from '@/components/team/refresh-button'
import { SetupNotice } from '@/components/team/ui'
import { Bar, Loading } from '@/components/ui/loading'
import { SaDotMap } from '@/components/ui/sa-dot-map'
import { useMe } from '@/lib/auth/auth'
import { getDashboardData, greeting, longDate, type DashboardData } from '@/lib/team/dashboard'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'

const WEEK = 7 * 86_400_000

export default function DashboardPage() {
  useTitle('Dashboard — SAIRE Team')
  const me = useMe()
  const { data, loading, error, reload } = useAsync(() => getDashboardData(me.id), [me.id])
  const name = me.display_name ?? me.username

  return (
    <div data-wide className='space-y-14'>
      <header className='flex flex-wrap items-center justify-between gap-x-8 gap-y-3'>
        <p className='text-muted-foreground font-mono text-[11px] tracking-[0.18em] uppercase'>Team workspace · {longDate()}</p>
        <div className='flex items-center gap-5'>
          <RefreshButton onRefresh={reload} busy={loading && !!data} />
          <Link
            to='/team/investigations/new'
            className='bg-primary text-primary-foreground hover:bg-primary/85 inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-medium transition-colors'
          >
            <Plus className='size-4' aria-hidden='true' />
            New investigation
          </Link>
        </div>
      </header>

      {loading && !data ? (
        <DashboardSkeleton />
      ) : error || !data || data.failed ? (
        <div role='alert' className='flex flex-wrap items-center gap-4 border-l-2 border-current py-1 pl-4 text-sm'>
          <p>The dashboard could not be loaded.</p>
          <button type='button' onClick={reload} className='underline underline-offset-4'>
            Try again
          </button>
        </div>
      ) : data.setupNeeded ? (
        <SetupNotice />
      ) : (
        <DashboardContent data={data} name={name} />
      )}
    </div>
  )
}

/** The whole page from loaded data. Kept separate from fetching so it can be rendered and tested on its own. */
export function DashboardContent({ data, name }: { data: DashboardData; name?: string | null }) {
  const open = data.investigations.filter(i => data.mine.has(i.id) && i.status !== 'archived' && i.status !== 'complete')
  const recent = data.investigations.filter(i => data.generatedAt - new Date(i.updated_at).getTime() < WEEK).length
  const events = data.intensity.reduce((a, d) => a + d.count, 0)
  const lead = open[0] ?? data.investigations.find(i => i.status !== 'archived') ?? null

  const summary = [
    `${open.length} open investigation${open.length === 1 ? '' : 's'}`,
    data.attention.length > 0 ? `${data.attention.length} need${data.attention.length === 1 ? 's' : ''} attention` : 'nothing outstanding',
  ].join(', ')

  return (
    <>
      <section aria-label='Briefing' className='grid items-center gap-x-10 gap-y-10 lg:grid-cols-12'>
        <div className='lg:col-span-7'>
          <h1 className='text-5xl leading-[1.02] font-semibold tracking-[-0.04em] text-balance sm:text-6xl'>
            {greeting()}
            {name ? <>,<br />{name}</> : null}.
          </h1>
          <p className='text-muted-foreground mt-4 text-lg'>{summary[0].toUpperCase() + summary.slice(1)}.</p>
          <div className='mt-10'>
            <Continue inv={lead} members={lead ? (data.memberCounts[lead.id] ?? 0) : 0} now={data.generatedAt} />
          </div>
        </div>
        <div className='lg:col-span-5'>
          <SaDotMap className='text-foreground mx-auto w-full max-w-md' />
          <p className='text-muted-foreground mt-1 text-center text-[11px]'>Reference map. Investigations are not tied to locations yet.</p>
        </div>
      </section>

      <Figures
        items={[
          { value: open.length, label: 'Open', hint: 'investigations you belong to' },
          { value: recent, label: 'Updated', hint: 'in the last 7 days' },
          { value: events, label: 'Events', hint: 'recorded in 28 days' },
          { value: data.attention.length, label: 'To review', hint: 'missing the basics', accent: true },
        ]}
      />

      <AttentionStrip items={data.attention} />
      <Board investigations={data.investigations} mine={data.mine} memberCounts={data.memberCounts} now={data.generatedAt} />

      <div className='grid gap-x-16 gap-y-14 lg:grid-cols-12'>
        <div className='lg:col-span-4'>
          <Pulse intensity={data.intensity} />
        </div>
        <div className='lg:col-span-8'>
          <ActivityTimeline items={data.activity} now={data.generatedAt} />
        </div>
      </div>
    </>
  )
}

function DashboardSkeleton() {
  return (
    <div role='status' aria-busy='true' className='nf-fade space-y-14'>
      <span className='sr-only'>Loading…</span>
      <div className='grid gap-10 lg:grid-cols-12'>
        <div className='space-y-6 lg:col-span-7'>
          <Bar className='h-14 w-96 max-w-full' />
          <Bar step={1} className='h-5 w-60' />
          <Bar step={2} className='mt-6 h-40' />
        </div>
        <Bar className='h-72 lg:col-span-5' />
      </div>
      <div className='grid grid-cols-4 gap-6'>
        {[0, 1, 2, 3].map(i => (
          <Bar key={i} step={i} className='h-20' />
        ))}
      </div>
      <Loading variant='cards' rows={4} />
    </div>
  )
}
