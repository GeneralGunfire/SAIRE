import Link from 'next/link'

import type { ActivityItem, AttentionItem } from '@/lib/team/dashboard'

import { SectionHead } from './shared'

/** 05 — things that genuinely need a return visit. Quiet by design: no counts-as-alarm, no red. */
export function AttentionPanel({ items }: { items: AttentionItem[] }) {
  return (
    <section aria-labelledby='attn-h' className='dash-rise' style={{ '--d': '260ms' } as React.CSSProperties}>
      <SectionHead n='05' title='Worth a look' id='attn-h' />
      {items.length === 0 ? (
        <p className='text-muted-foreground mt-6 max-w-sm text-sm leading-relaxed'>
          Nothing outstanding. Waiting or live sessions, and investigations without a summary or objectives, are listed here.
        </p>
      ) : (
        <ul className='mt-4'>
          {items.map(a => (
            <li key={a.key} className='border-b'>
              <Link href={a.href} className='group flex gap-4 py-3.5'>
                <span className='bg-foreground/70 mt-[7px] size-1.5 shrink-0 rotate-45 transition-transform group-hover:scale-150' aria-hidden='true' />
                <span className='min-w-0'>
                  <span className='block text-sm font-medium'>{a.title}</span>
                  <span className='text-muted-foreground block text-xs leading-snug'>{a.reason}</span>
                  <span className='mt-1 inline-block text-xs underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-current'>
                    {a.action} →
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const TZ = 'Africa/Johannesburg'
const dayKey = (d: Date | string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(d))
const timeOf = (iso: string) => new Intl.DateTimeFormat('en-ZA', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(new Date(iso))
const dateOf = (iso: string) => new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'short', timeZone: TZ }).format(new Date(iso))

function groupOf(iso: string, now: number) {
  const days = Math.round((new Date(`${dayKey(new Date(now))}T12:00:00Z`).getTime() - new Date(`${dayKey(iso)}T12:00:00Z`).getTime()) / 86_400_000)
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? 'This week' : 'Earlier'
}

/** Marker shape encodes the event type: circle = investigation, square = work session, diamond = membership. */
function Marker({ kind }: { kind: ActivityItem['kind'] }) {
  const base = 'absolute top-[7px] -left-[4.5px] size-2 bg-[#f5f2ec] border border-[#1f1e1c]'
  return <span aria-hidden='true' className={`${base} ${kind === 'investigation' ? 'rounded-full' : kind === 'session' ? '' : 'rotate-45'}`} />
}

/** 06 — chronological timeline grouped by day, built only from timestamps the database records. */
export function ActivityTimeline({ items, now }: { items: ActivityItem[]; now: number }) {
  const groups: { label: string; items: ActivityItem[] }[] = []
  for (const it of items) {
    const label = groupOf(it.at, now)
    const g = groups[groups.length - 1]
    if (g?.label === label) g.items.push(it)
    else groups.push({ label, items: [it] })
  }

  return (
    <section aria-labelledby='act-h' className='dash-rise' style={{ '--d': '320ms' } as React.CSSProperties}>
      <SectionHead n='06' title='Recent activity' id='act-h' />
      {items.length === 0 ? (
        <p className='text-muted-foreground mt-6 max-w-sm text-sm'>No activity yet. Investigations and sessions will be recorded here as the team works.</p>
      ) : (
        <>
          <div className='mt-5 space-y-6'>
            {groups.map(g => (
              <div key={g.label}>
                <p className='text-muted-foreground mb-2 ml-5 font-mono text-[10px] tracking-widest uppercase'>{g.label}</p>
                <ol className='border-foreground/20 ml-[3px] border-l'>
                  {g.items.map(a => {
                    const text = a.actor ? `${a.actor} ${a.text}` : a.text.charAt(0).toUpperCase() + a.text.slice(1)
                    return (
                      <li key={a.key} className='relative'>
                        <Marker kind={a.kind} />
                        <Link href={a.href} className='group block py-2 pl-5'>
                          <span className='flex items-baseline justify-between gap-3'>
                            <span className='text-sm group-hover:underline underline-offset-4'>{text}</span>
                            <time dateTime={a.at} className='text-muted-foreground shrink-0 font-mono text-[11px] tabular-nums'>
                              {g.label === 'Today' || g.label === 'Yesterday' ? timeOf(a.at) : dateOf(a.at)}
                            </time>
                          </span>
                          <span className='text-muted-foreground block truncate text-xs'>{a.context}</span>
                        </Link>
                      </li>
                    )
                  })}
                </ol>
              </div>
            ))}
          </div>
          <p className='text-muted-foreground mt-6 flex flex-wrap gap-x-5 gap-y-1 text-[11px]'>
            <span className='inline-flex items-center gap-1.5'><span className='size-2 rounded-full border border-current' />Investigation</span>
            <span className='inline-flex items-center gap-1.5'><span className='size-2 border border-current' />Work session</span>
            <span className='inline-flex items-center gap-1.5'><span className='size-2 rotate-45 border border-current' />Member</span>
          </p>
        </>
      )}
    </section>
  )
}
