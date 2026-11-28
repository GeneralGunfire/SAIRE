import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'

import type { DashboardData } from '@/lib/team/dashboard'
import { relativeTime } from '@/lib/team/dashboard'

import { LiveDot, SectionHead, STATUS_LABEL, TextLink } from './shared'

type Session = DashboardData['sessions'][number]

/** 03 — compact entry point into Work Sessions: active and waiting on one track, finished ones beneath. */
export function SessionsPanel({ sessions }: { sessions: Session[] }) {
  const active = [...sessions.filter(s => s.status === 'live'), ...sessions.filter(s => s.status === 'scheduled')].slice(0, 4)
  const done = sessions.filter(s => s.status === 'ended').slice(0, 3)

  return (
    <section aria-labelledby='sessions-h' className='dash-rise' style={{ '--d': '240ms' } as React.CSSProperties}>
      <SectionHead
        n='03'
        title='Work sessions'
        id='sessions-h'
        aside={
          <span className='flex gap-4'>
            <TextLink href='/team/work-sessions'>Start or join</TextLink>
            <TextLink href='/team/work-sessions/archive'>Archive</TextLink>
          </span>
        }
      />
      {sessions.length === 0 ? (
        <p className='text-muted-foreground mt-6 max-w-md text-sm'>
          No sessions yet. Share a screen with a teammate and keep notes together.{' '}
          <Link href='/team/work-sessions' className='text-foreground underline underline-offset-4'>
            Start a work session
          </Link>
          .
        </p>
      ) : (
        <div className='mt-6 space-y-7'>
          {active.length > 0 && (
            <ul className='relative space-y-0.5'>
              {active.map(s => (
                <SessionRow key={s.id} s={s} />
              ))}
            </ul>
          )}
          {done.length > 0 && (
            <div>
              <p className='text-muted-foreground mb-1 font-mono text-[10px] tracking-widest uppercase'>Recently completed</p>
              <ul>
                {done.map(s => (
                  <SessionRow key={s.id} s={s} />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function SessionRow({ s }: { s: Session }) {
  const live = s.status === 'live'
  const ended = s.status === 'ended'
  const when = ended ? (s.ended_at ?? s.created_at) : (s.started_at ?? s.created_at)
  const label = live ? 'Live' : ended ? 'Completed' : 'Waiting'
  return (
    <li>
      <Link href={`/team/work-sessions/${s.id}`} className='group flex items-center gap-4 border-b py-3.5 transition-[padding] hover:pl-2'>
        <span className='grid w-3 place-items-center' aria-hidden='true'>
          {live ? (
            <LiveDot />
          ) : ended ? (
            <span className='size-2 rounded-full bg-[#a39d90]' />
          ) : (
            <span className='size-2 rounded-full border border-[#1f1e1c]/60' />
          )}
        </span>
        <span className='min-w-0 flex-1'>
          <span className={`block truncate ${ended ? 'text-foreground/75' : 'font-medium'}`}>{s.title}</span>
          <span className='text-muted-foreground block truncate text-xs'>
            {label} · {s.investigationTitle} · {relativeTime(when)}
          </span>
        </span>
        <span className='text-muted-foreground group-hover:text-foreground inline-flex shrink-0 items-center gap-1 text-xs transition-colors'>
          {live ? 'Resume' : ended ? 'Open archive' : 'Open'}
          <ArrowUpRight className='size-3.5' aria-hidden='true' />
        </span>
      </Link>
    </li>
  )
}

/** 04 — investigations as an editorial index: status, people (one dot per member) and recency. */
export function InvestigationsPanel({ data }: { data: Pick<DashboardData, 'investigations' | 'mine' | 'memberCounts'> }) {
  const rows = data.investigations.slice(0, 6)
  return (
    <section aria-labelledby='inv-h' className='dash-rise' style={{ '--d': '300ms' } as React.CSSProperties}>
      <SectionHead
        n='04'
        title='Investigations'
        id='inv-h'
        aside={
          <span className='flex gap-4'>
            <TextLink href='/team/investigations/new'>New</TextLink>
            <TextLink href='/team/investigations'>View all</TextLink>
          </span>
        }
      />
      {rows.length === 0 ? (
        <p className='text-muted-foreground mt-6 max-w-md text-sm'>
          No investigations yet.{' '}
          <Link href='/team/investigations/new' className='text-foreground underline underline-offset-4'>
            Create the first one
          </Link>{' '}
          to open its workspace.
        </p>
      ) : (
        <ul className='mt-4'>
          {rows.map(i => {
            const n = data.memberCounts[i.id] ?? 0
            const active = i.status === 'active'
            return (
              <li key={i.id}>
                <Link href={`/team/investigations/${i.id}`} className='group grid grid-cols-[1fr_auto] items-center gap-x-6 border-b py-4 transition-[padding] hover:pl-2'>
                  <span className='min-w-0'>
                    <span className='font-display block truncate text-xl leading-tight'>{i.title}</span>
                    <span className='text-muted-foreground mt-1 flex items-center gap-2 text-xs'>
                      <span className={`inline-flex items-center gap-1.5 ${active ? 'text-foreground' : ''}`}>
                        <span className={`size-1.5 rounded-full ${active ? 'bg-[#1f1e1c]' : 'border border-current'}`} aria-hidden='true' />
                        {STATUS_LABEL[i.status] ?? i.status}
                      </span>
                      <span aria-hidden='true'>·</span>
                      <span>updated {relativeTime(i.updated_at)}</span>
                      {!data.mine.has(i.id) && (
                        <>
                          <span aria-hidden='true'>·</span>
                          <span>not a member</span>
                        </>
                      )}
                    </span>
                  </span>
                  <span className='flex items-center gap-2' title={`${n} member${n === 1 ? '' : 's'}`}>
                    <span className='flex gap-1' aria-hidden='true'>
                      {Array.from({ length: Math.min(n, 5) }, (_, k) => (
                        <span key={k} className='bg-foreground/80 size-2 rounded-full' />
                      ))}
                    </span>
                    <span className='sr-only'>{n} members</span>
                    <ArrowUpRight className='text-muted-foreground size-4 opacity-0 transition-opacity group-hover:opacity-100' aria-hidden='true' />
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
