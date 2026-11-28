import Link from 'next/link'
import { ArrowRight } from 'lucide-react'

import { RefreshButton } from '@/components/team/refresh-button'
import { greeting, longDate } from '@/lib/team/dashboard'

import { SaDotMap } from './sa-dot-map'

export type BriefingStats = { open: number; live: number; waiting: number; events28: number }

/**
 * The first screen: a charcoal masthead. Editorial greeting and three typographic figures on the left,
 * the dot-matrix map on the right. Every figure is counted from real rows.
 */
export function Briefing({ name, stats, ready }: { name: string | null; stats: BriefingStats; ready: boolean }) {
  const now = new Date()
  const figures = [
    { v: stats.open, l: stats.open === 1 ? 'open investigation' : 'open investigations' },
    { v: stats.live, l: stats.live === 1 ? 'live session' : 'live sessions', accent: stats.live > 0 },
    { v: stats.events28, l: 'recorded events, 28 days' }
  ]

  return (
    <section
      aria-label='Workspace briefing'
      className='relative lg:grid lg:grid-cols-12'
    >
      <div className='relative z-10 flex flex-col pt-2 pb-8 lg:col-span-7 lg:pb-10'>
        <div className='dash-rise flex items-center gap-3 font-mono text-[11px] tracking-[0.18em] uppercase opacity-70'>
          <span>SAIRE</span>
          <span className='h-px w-6 bg-current opacity-60' aria-hidden='true' />
          <span>Team workspace</span>
        </div>

        <p className='dash-rise mt-10 text-sm opacity-60 sm:mt-14' style={{ '--d': '80ms' } as React.CSSProperties}>
          {longDate(now)}
        </p>
        <h1
          className='dash-rise font-display mt-2 text-[2.6rem] leading-[1.02] tracking-[-0.02em] text-balance sm:text-6xl'
          style={{ '--d': '140ms' } as React.CSSProperties}
        >
          {greeting(now)}
          {name ? (
            <>
              ,<br />
              <em className='font-normal italic opacity-90'>{name}</em>
            </>
          ) : null}
          .
        </h1>

        <dl
          className='dash-rise mt-10 grid max-w-xl grid-cols-3 divide-x divide-[#1f1e1c]/15 border-y border-[#1f1e1c]/15 sm:mt-12'
          style={{ '--d': '240ms' } as React.CSSProperties}
        >
          {figures.map((f, i) => (
            <div key={f.l} className={`py-4 ${i === 0 ? 'pr-4' : 'px-4 sm:px-5'}`}>
              <dd
                className={`font-display text-4xl leading-none tabular-nums sm:text-5xl ${f.accent ? 'text-amber-600' : ''}`}
              >
                {ready ? String(f.v).padStart(2, '0') : '—'}
              </dd>
              <dt className='mt-2 text-[11px] leading-snug opacity-60'>{f.l}</dt>
            </div>
          ))}
        </dl>

        <nav
          aria-label='Quick actions'
          className='dash-rise mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm'
          style={{ '--d': '320ms' } as React.CSSProperties}
        >
          <Link
            href='/team/investigations/new'
            className='group inline-flex h-10 items-center gap-2 rounded-full bg-primary text-primary-foreground hover:bg-primary/85 px-5 font-medium transition-colors'
          >
            New investigation
            <ArrowRight className='size-4 transition-transform group-hover:translate-x-0.5' aria-hidden='true' />
          </Link>
          <Link href='/team/work-sessions' className='underline-offset-4 opacity-80 transition-opacity hover:underline hover:opacity-100'>
            Start work session
          </Link>
          <Link href='/team/investigations' className='underline-offset-4 opacity-80 transition-opacity hover:underline hover:opacity-100'>
            All investigations
          </Link>
          <RefreshButton className='' />
        </nav>
      </div>

      <div className='relative lg:col-span-5'>
        <SaDotMap className='dash-rise mx-auto w-full max-w-md px-2 pb-4 text-[#1f1e1c] lg:absolute lg:inset-0 lg:h-full lg:max-w-none lg:px-6 lg:py-8' />
        <p className='pb-6 font-mono text-[10px] leading-snug tracking-wide uppercase opacity-40 lg:absolute lg:right-6 lg:bottom-4 lg:max-w-[15rem] lg:p-0 lg:text-right'>
          Reference map. Investigations are not yet tied to locations.
        </p>
      </div>
    </section>
  )
}
