import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'

import { RefreshButton } from '@/components/team/refresh-button'
import { ActivityTimeline, Attention, Figure, JumpBack, Overview } from '@/components/team/dashboard/parts'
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
      <header className='flex flex-wrap items-end justify-between gap-x-8 gap-y-4'>
        <div>
          <p className='text-muted-foreground text-sm'>{longDate()}</p>
          <h1 className='mt-1 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl'>
            {greeting()}
            {name ? `, ${name}` : ''}.
          </h1>
        </div>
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
        <DashboardContent data={data} />
      )}
    </div>
  )
}

export function DashboardContent({ data }: { data: DashboardData }) {
  const open = data.investigations.filter(i => data.mine.has(i.id) && i.status !== 'archived' && i.status !== 'complete')
  const recent = data.investigations.filter(i => data.generatedAt - new Date(i.updated_at).getTime() < WEEK).length

  const parts = [
    `${open.length} open investigation${open.length === 1 ? '' : 's'}`,
    data.attention.length > 0 ? `${data.attention.length} need${data.attention.length === 1 ? 's' : ''} attention` : null,
  ].filter(Boolean)

  return (
    <>
      <section aria-label='Summary' className='grid items-center gap-10 lg:grid-cols-12'>
        <div className='lg:col-span-7'>
          <p className='text-muted-foreground max-w-lg text-lg leading-relaxed'>{parts.join('. ')}.</p>
          <div className='mt-10 grid max-w-lg grid-cols-3 gap-6 border-t pt-8'>
            <Figure value={open.length} label='Open' hint='you belong to' />
            <Figure value={recent} label='Updated' hint='in the last 7 days' />
            <Figure value={data.attention.length} label='To review' hint='missing the basics' />
          </div>
        </div>
        <div className='lg:col-span-5'>
          <SaDotMap className='text-foreground mx-auto w-full max-w-sm' />
          <p className='text-muted-foreground mt-1 text-center text-[11px]'>Reference map. Investigations are not tied to locations yet.</p>
        </div>
      </section>

      <div className='grid gap-x-16 gap-y-14 lg:grid-cols-12'>
        <div className='space-y-14 lg:col-span-7'>
          <JumpBack rows={(open.length ? open : data.investigations).slice(0, 5)} memberCounts={data.memberCounts} now={data.generatedAt} />
          <ActivityTimeline items={data.activity} now={data.generatedAt} />
        </div>
        <div className='space-y-14 lg:col-span-5'>
          <Attention items={data.attention} />
          <Overview investigations={data.investigations} intensity={data.intensity} />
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
          <Bar className='h-5 w-80 max-w-full' />
          <div className='grid max-w-lg grid-cols-3 gap-6 pt-8'>
            {[0, 1, 2].map(i => (
              <Bar key={i} step={i} className='h-16' />
            ))}
          </div>
        </div>
        <Bar className='h-64 lg:col-span-5' />
      </div>
      <Loading rows={4} />
    </div>
  )
}
