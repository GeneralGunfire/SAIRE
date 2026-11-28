import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'

import type { ActivityItem, AttentionItem, DayCount } from '@/lib/team/dashboard'
import { relativeTime } from '@/lib/team/dashboard'
import type { Investigation } from '@/lib/team/queries'

export const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  active: 'Active',
  paused: 'Paused',
  complete: 'Complete',
  archived: 'Archived',
}

/** Small section heading with a hairline: a quiet label, not a banner. */
export function Heading({ id, title, aside }: { id: string; title: string; aside?: React.ReactNode }) {
  return (
    <div className='flex items-baseline gap-4'>
      <h2 id={id} className='text-sm font-semibold'>
        {title}
      </h2>
      <span className='bg-border h-px flex-1 self-center' aria-hidden='true' />
      {aside && <div className='text-muted-foreground shrink-0 text-xs'>{aside}</div>}
    </div>
  )
}

/** A plain figure: the number, then what it counts. */
export function Figure({ value, label, hint }: { value: number | string; label: string; hint?: string }) {
  return (
    <div>
      <p className='text-5xl leading-none font-semibold tracking-[-0.04em] tabular-nums'>{value}</p>
      <p className='mt-2 text-sm font-medium'>{label}</p>
      {hint && <p className='text-muted-foreground mt-0.5 text-xs'>{hint}</p>}
    </div>
  )
}

/** Where to pick up: the investigations the person belongs to, most recently updated first. */
export function JumpBack({ rows, memberCounts, now }: { rows: Investigation[]; memberCounts: Record<string, number>; now: number }) {
  return (
    <section aria-labelledby='jump-h'>
      <Heading id='jump-h' title='Jump back in' aside={<Link to='/team/investigations' className='hover:text-foreground'>All investigations</Link>} />
      {rows.length === 0 ? (
        <p className='text-muted-foreground mt-5 max-w-md text-sm'>
          You are not part of any open investigation yet.{' '}
          <Link to='/team/investigations/new' className='text-foreground underline underline-offset-4'>
            Start one
          </Link>
          .
        </p>
      ) : (
        <ul className='mt-1'>
          {rows.map((i, n) => {
            const members = memberCounts[i.id] ?? 0
            return (
              <li key={i.id}>
                <Link
                  to={`/team/investigations/${i.id}`}
                  className='group hover:bg-muted/60 -mx-3 flex items-center gap-4 rounded-lg border-b border-transparent px-3 py-4 transition-colors'
                >
                  <span className='text-muted-foreground w-5 font-mono text-[11px] tabular-nums'>{String(n + 1).padStart(2, '0')}</span>
                  <span className='min-w-0 flex-1'>
                    <span className='block truncate text-base font-semibold tracking-tight'>{i.title}</span>
                    <span className='text-muted-foreground block truncate text-xs'>
                      {i.summary ?? 'No summary yet'} · updated {relativeTime(i.updated_at, now)}
                    </span>
                  </span>
                  <span className='text-muted-foreground hidden items-center gap-1.5 text-xs sm:flex' title={`${members} member${members === 1 ? '' : 's'}`}>
                    {Array.from({ length: Math.min(members, 4) }, (_, k) => (
                      <span key={k} className='bg-foreground/75 size-2 rounded-full' aria-hidden='true' />
                    ))}
                    <span className='sr-only'>{members} members</span>
                  </span>
                  <span className='inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-medium'>{STATUS_LABEL[i.status] ?? i.status}</span>
                  <ArrowUpRight className='text-muted-foreground size-4 opacity-0 transition-opacity group-hover:opacity-100' aria-hidden='true' />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

const FILL: Record<string, string> = {
  active: 'bg-[#1f1e1c]',
  draft: 'border border-[#1f1e1c]/50 bg-transparent',
  paused: 'bg-[#a39d90]',
  complete: 'bg-amber-600',
  archived: 'bg-[#d8d2c5]',
}
const ORDER = ['active', 'draft', 'paused', 'complete', 'archived']

/** Status mix as one proportional bar, and four weeks of recorded activity as a dot grid. Both from real rows. */
export function Overview({ investigations, intensity }: { investigations: Investigation[]; intensity: DayCount[] }) {
  const counts = ORDER.map(s => ({ s, n: investigations.filter(i => i.status === s).length })).filter(c => c.n > 0)
  const events = intensity.reduce((a, d) => a + d.count, 0)
  const lead = (new Date(`${intensity[0].day}T12:00:00Z`).getUTCDay() + 6) % 7 // Monday-first
  const cells: (DayCount | null)[] = [...Array(lead).fill(null), ...intensity]
  while (cells.length % 7) cells.push(null)
  const max = Math.max(1, ...intensity.map(d => d.count))
  const today = intensity[intensity.length - 1].day

  return (
    <section aria-labelledby='mix-h' className='space-y-8'>
      <div>
        <Heading id='mix-h' title='Investigations by status' />
        {counts.length === 0 ? (
          <p className='text-muted-foreground mt-4 text-sm'>No investigations yet.</p>
        ) : (
          <>
            <div className='mt-4 flex h-2.5 gap-[3px]' role='img' aria-label={counts.map(c => `${c.n} ${STATUS_LABEL[c.s]}`).join(', ')}>
              {counts.map(c => (
                <span key={c.s} title={`${STATUS_LABEL[c.s]}: ${c.n}`} style={{ flexGrow: c.n }} className={`rounded-[1px] ${FILL[c.s]}`} />
              ))}
            </div>
            <ul className='mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs'>
              {counts.map(c => (
                <li key={c.s} className='flex items-center gap-1.5'>
                  <span className={`size-2 rounded-[1px] ${FILL[c.s]}`} aria-hidden='true' />
                  <span className='tabular-nums'>{c.n}</span>
                  <span className='text-muted-foreground'>{STATUS_LABEL[c.s].toLowerCase()}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div>
        <Heading id='grid-h' title='Last 28 days' aside={`${events} recorded event${events === 1 ? '' : 's'}`} />
        <div className='mt-3 grid grid-cols-7 gap-y-1' role='img' aria-label={`${events} recorded events in the last 28 days`}>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
            <span key={i} className='text-muted-foreground/70 text-center font-mono text-[9px]'>
              {d}
            </span>
          ))}
          {cells.map((c, i) =>
            !c ? (
              <span key={i} />
            ) : (
              <span key={c.day} className='grid h-6 place-items-center' title={`${c.day}: ${c.count} event${c.count === 1 ? '' : 's'}`}>
                <span
                  className={`rounded-full ${c.count === 0 ? 'bg-[#a39d90]/50' : 'bg-[#1f1e1c]'} ${c.day === today ? 'ring-1 ring-amber-600 ring-offset-2 ring-offset-[#f5f2ec]' : ''}`}
                  style={{ width: c.count === 0 ? 4 : 8 + Math.round(Math.sqrt(c.count / max) * 10), height: c.count === 0 ? 4 : 8 + Math.round(Math.sqrt(c.count / max) * 10) }}
                />
              </span>
            ),
          )}
        </div>
        <p className='text-muted-foreground mt-2 text-[11px] leading-snug'>Counted from investigation and membership timestamps. Notes and files are not included yet.</p>
      </div>
    </section>
  )
}

/** Things that genuinely need a return visit. Quiet by design. */
export function Attention({ items }: { items: AttentionItem[] }) {
  return (
    <section aria-labelledby='attn-h'>
      <Heading id='attn-h' title='Needs attention' aside={items.length > 0 ? String(items.length) : undefined} />
      {items.length === 0 ? (
        <p className='text-muted-foreground mt-4 max-w-sm text-sm leading-relaxed'>Nothing outstanding. Open investigations without a summary or objectives will be listed here.</p>
      ) : (
        <ul>
          {items.map(a => (
            <li key={a.key} className='border-b'>
              <Link to={a.href} className='group flex gap-3 py-3.5'>
                <span className='bg-foreground/70 mt-[7px] size-1.5 shrink-0 rotate-45 transition-transform group-hover:scale-150' aria-hidden='true' />
                <span className='min-w-0'>
                  <span className='block text-sm font-medium'>{a.title}</span>
                  <span className='text-muted-foreground block text-xs leading-snug'>{a.reason}</span>
                  <span className='mt-1 inline-block text-xs underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-current'>{a.action} →</span>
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

export function groupOf(iso: string, now: number) {
  const days = Math.round((new Date(`${dayKey(new Date(now))}T12:00:00Z`).getTime() - new Date(`${dayKey(iso)}T12:00:00Z`).getTime()) / 86_400_000)
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? 'This week' : 'Earlier'
}

/** Marker shape encodes the event type: circle = investigation, diamond = membership. */
function Marker({ kind }: { kind: ActivityItem['kind'] }) {
  return <span aria-hidden='true' className={`absolute top-[9px] -left-[4.5px] size-2 border border-[#1f1e1c] bg-[#f5f2ec] ${kind === 'investigation' ? 'rounded-full' : 'rotate-45'}`} />
}

/** Chronological timeline grouped by day, built only from timestamps the database records. */
export function ActivityTimeline({ items, now }: { items: ActivityItem[]; now: number }) {
  const groups: { label: string; items: ActivityItem[] }[] = []
  for (const it of items) {
    const label = groupOf(it.at, now)
    const g = groups[groups.length - 1]
    if (g?.label === label) g.items.push(it)
    else groups.push({ label, items: [it] })
  }

  return (
    <section aria-labelledby='act-h'>
      <Heading id='act-h' title='Recent activity' />
      {items.length === 0 ? (
        <p className='text-muted-foreground mt-4 max-w-sm text-sm'>No activity yet. Investigations and members will be recorded here as the team works.</p>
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
                        <Link to={a.href} className='group block py-2 pl-5'>
                          <span className='flex items-baseline justify-between gap-3'>
                            <span className='text-sm underline-offset-4 group-hover:underline'>{text}</span>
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
          <p className='text-muted-foreground mt-5 flex gap-5 text-[11px]'>
            <span className='inline-flex items-center gap-1.5'><span className='size-2 rounded-full border border-current' />Investigation</span>
            <span className='inline-flex items-center gap-1.5'><span className='size-2 rotate-45 border border-current' />Member</span>
          </p>
        </>
      )}
    </section>
  )
}
