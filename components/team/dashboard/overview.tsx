import type { DayCount } from '@/lib/team/dashboard'
import type { Investigation } from '@/lib/team/queries'

import { STATUS_LABEL, SectionHead } from './shared'

// Fill treatment per status: solid = in motion, outlined/hatched = not yet or not now, amber = finished.
const FILL: Record<string, string> = {
  active: 'bg-[#1f1e1c]',
  draft: 'border border-[#1f1e1c]/50 bg-transparent',
  paused: 'bg-[#a39d90]',
  complete: 'bg-amber-600',
  archived: 'bg-[#d8d2c5]'
}
const ORDER = ['active', 'draft', 'paused', 'complete', 'archived']

/** 01 — what the investigations and the last four weeks of recorded activity look like, from real rows only. */
export function Overview({
  investigations,
  intensity,
  sessions
}: {
  investigations: Investigation[]
  intensity: DayCount[]
  sessions: { live: number; waiting: number; completed: number }
}) {
  const counts = ORDER.map(s => ({ s, n: investigations.filter(i => i.status === s).length })).filter(c => c.n > 0)
  const total = investigations.length
  const events = intensity.reduce((a, d) => a + d.count, 0)

  return (
    <section aria-labelledby='overview-h' className='dash-rise' style={{ '--d': '120ms' } as React.CSSProperties}>
      <SectionHead n='01' title='At a glance' id='overview-h' />
      <div className='mt-6 grid gap-x-16 gap-y-10 lg:grid-cols-12'>
        <div className='lg:col-span-7'>
          <p className='text-muted-foreground text-xs'>Investigations by status</p>
          {total === 0 ? (
            <p className='mt-3 text-sm'>No investigations yet.</p>
          ) : (
            <>
              <div className='mt-3 flex h-3 gap-[3px]' role='img' aria-label={counts.map(c => `${c.n} ${STATUS_LABEL[c.s]}`).join(', ')}>
                {counts.map((c, i) => (
                  <span
                    key={c.s}
                    title={`${STATUS_LABEL[c.s]}: ${c.n}`}
                    style={{ flexGrow: c.n, '--d': `${200 + i * 90}ms` } as React.CSSProperties}
                    className={`dash-draw rounded-[1px] ${FILL[c.s]}`}
                  />
                ))}
              </div>
              <ul className='mt-4 flex flex-wrap gap-x-7 gap-y-2 text-sm'>
                {counts.map(c => (
                  <li key={c.s} className='flex items-center gap-2'>
                    <span className={`size-2 rounded-[1px] ${FILL[c.s]}`} aria-hidden='true' />
                    <span className='font-display text-lg tabular-nums'>{c.n}</span>
                    <span className='text-muted-foreground'>{STATUS_LABEL[c.s].toLowerCase()}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className='text-muted-foreground mt-8 text-xs'>Work sessions you take part in</p>
          <dl className='mt-3 grid max-w-md grid-cols-3 divide-x border-y'>
            {[
              ['live', sessions.live],
              ['waiting', sessions.waiting],
              ['completed', sessions.completed]
            ].map(([l, n], i) => (
              <div key={l} className={`py-3 ${i ? 'pl-4' : ''}`}>
                <dd className={`font-display text-3xl leading-none tabular-nums ${l === 'live' && n ? 'text-amber-600' : ''}`}>{n}</dd>
                <dt className='text-muted-foreground mt-1.5 text-xs'>{l}</dt>
              </div>
            ))}
          </dl>
        </div>
        <div className='lg:col-span-5'>
          <ActivityGrid intensity={intensity} events={events} />
        </div>
      </div>
    </section>
  )
}

/** Four weeks as a Monday-first dot grid. Dot area is proportional to the events recorded that day. */
function ActivityGrid({ intensity, events }: { intensity: DayCount[]; events: number }) {
  const first = new Date(`${intensity[0].day}T12:00:00Z`).getUTCDay() // 0 = Sunday
  const lead = (first + 6) % 7
  const cells: (DayCount | null)[] = [...Array(lead).fill(null), ...intensity]
  while (cells.length % 7) cells.push(null)
  const max = Math.max(1, ...intensity.map(d => d.count))
  const today = intensity[intensity.length - 1].day

  return (
    <div>
      <div className='flex items-baseline justify-between'>
        <p className='text-muted-foreground text-xs'>Recorded activity, last 28 days</p>
        <p className='text-xs tabular-nums'>{events} events</p>
      </div>
      <div className='mt-3 grid grid-cols-7 gap-y-1.5' role='img' aria-label={`${events} recorded events in the last 28 days`}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i} className='text-muted-foreground/70 text-center font-mono text-[9px]'>
            {d}
          </span>
        ))}
        {cells.map((c, i) => {
          if (!c) return <span key={i} />
          const size = c.count === 0 ? 4 : 8 + Math.round(Math.sqrt(c.count / max) * 12)
          return (
            <span key={c.day} className='grid h-6 place-items-center' title={`${c.day}: ${c.count} event${c.count === 1 ? '' : 's'}`}>
              <span
                className={`rounded-full ${c.count === 0 ? 'bg-[#a39d90]/50' : 'bg-[#1f1e1c]'} ${c.day === today ? 'ring-1 ring-amber-600 ring-offset-2 ring-offset-[#f5f2ec]' : ''}`}
                style={{ width: size, height: size }}
              />
            </span>
          )
        })}
      </div>
      <p className='text-muted-foreground mt-2 text-[11px] leading-snug'>
        Counted from investigation, session and membership timestamps. Notes and captures are not included.
      </p>
    </div>
  )
}
