import { RefreshButton } from '@/components/team/refresh-button'
import { SetupNotice } from '@/components/team/ui'
import type { DashboardData } from '@/lib/team/dashboard'

import { Briefing } from './briefing'
import { ContinueWorking, type ContinueItem } from './continue-working'
import { Overview } from './overview'
import { AttentionPanel, ActivityTimeline } from './side-panels'
import { InvestigationsPanel, SessionsPanel } from './work-panels'

/** Pure presentation of DashboardData. All fetching and access control stays in the page. */
export function DashboardView({ data, name }: { data: DashboardData; name: string | null }) {
  const open = data.investigations.filter(i => data.mine.has(i.id) && i.status !== 'archived' && i.status !== 'complete')
  const live = data.sessions.filter(s => s.status === 'live')
  const waiting = data.sessions.filter(s => s.status === 'scheduled')

  const items: ContinueItem[] = [
    ...live.map(s => ({
      key: `s-${s.id}`,
      href: `/team/work-sessions/${s.id}`,
      title: s.title,
      kind: 'Work session',
      context: s.investigationTitle,
      status: 'live',
      at: s.started_at ?? s.created_at
    })),
    ...open.slice(0, 5).map(i => ({
      key: `i-${i.id}`,
      href: `/team/investigations/${i.id}`,
      title: i.title,
      kind: 'Investigation',
      context: i.summary,
      status: i.status,
      at: i.updated_at
    }))
  ].slice(0, 5)

  return (
    <div data-wide className='space-y-14'>
      <Briefing
        name={name}
        ready={!data.setupNeeded}
        stats={{ open: open.length, live: live.length, waiting: waiting.length, events28: data.intensity.reduce((a, d) => a + d.count, 0) }}
      />

      {data.setupNeeded && <SetupNotice />}
      {data.failed && (
        <div role='alert' className='flex flex-wrap items-center gap-4 border-l-2 border-current py-1 pl-4 text-sm'>
          <p>Some information could not be loaded.</p>
          <RefreshButton label='Try again' className='text-foreground underline underline-offset-4' />
        </div>
      )}

      <Overview
        investigations={data.investigations}
        intensity={data.intensity}
        sessions={{ live: live.length, waiting: waiting.length, completed: data.sessions.filter(s => s.status === 'ended').length }}
      />
      <ContinueWorking items={items} />

      <div className='grid gap-x-16 gap-y-14 lg:grid-cols-12'>
        <div className='space-y-14 lg:col-span-7'>
          <SessionsPanel sessions={data.sessions} />
          <InvestigationsPanel data={data} />
        </div>
        <div className='space-y-14 lg:col-span-5'>
          <AttentionPanel items={data.attention} />
          <ActivityTimeline items={data.activity} now={data.generatedAt} />
        </div>
      </div>
    </div>
  )
}
