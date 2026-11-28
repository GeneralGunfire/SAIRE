import { Link } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, Plus } from 'lucide-react'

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

/** Section label: a number, a title and a hairline. Quiet, not a banner. */
export function Heading({ n, id, title, aside }: { n: string; id: string; title: string; aside?: React.ReactNode }) {
  return (
    <div className='flex items-baseline gap-3'>
      <span className='text-muted-foreground font-mono text-[11px] tabular-nums'>{n}</span>
      <h2 id={id} className='text-sm font-semibold'>
        {title}
      </h2>
      <span className='bg-border h-px flex-1 self-center' aria-hidden='true' />
      {aside && <div className='text-muted-foreground shrink-0 text-xs'>{aside}</div>}
    </div>
  )
}

const Members = ({ n }: { n: number }) => (
  <span className='inline-flex items-center gap-1' title={`${n} member${n === 1 ? '' : 's'}`}>
    {Array.from({ length: Math.min(n, 4) }, (_, k) => (
      <span key={k} className='bg-foreground/75 size-1.5 rounded-full' aria-hidden='true' />
    ))}
    <span className='sr-only'>{n} members</span>
  </span>
)

/** The one thing to pick up first: the most recently updated open investigation, large. */
export function Continue({ inv, members, now }: { inv: Investigation | null; members: number; now: number }) {
  if (!inv) {
    return (
      <div className='border-foreground border-l-2 py-1 pl-6'>
        <p className='text-muted-foreground font-mono text-[11px] tracking-widest uppercase'>Continue</p>
        <p className='mt-3 text-2xl font-semibold tracking-[-0.02em]'>Nothing open yet.</p>
        <p className='text-muted-foreground mt-2 max-w-sm text-sm'>Start an investigation and it will be waiting here next time.</p>
        <Link to='/team/investigations/new' className='bg-primary text-primary-foreground hover:bg-primary/85 mt-5 inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-medium transition-colors'>
          <Plus className='size-4' aria-hidden='true' />
          New investigation
        </Link>
      </div>
    )
  }
  return (
    <Link to={`/team/investigations/${inv.id}`} className='group border-foreground block border-l-2 py-1 pl-6'>
      <p className='text-muted-foreground font-mono text-[11px] tracking-widest uppercase'>Continue · {STATUS_LABEL[inv.status] ?? inv.status}</p>
      <h3 className='mt-3 text-3xl leading-[1.1] font-semibold tracking-[-0.025em] text-balance sm:text-4xl'>{inv.title}</h3>
      {inv.summary && <p className='text-muted-foreground mt-3 line-clamp-2 max-w-lg leading-relaxed'>{inv.summary}</p>}
      <p className='mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm'>
        <span className='bg-primary text-primary-foreground inline-flex h-10 items-center gap-2 rounded-full px-5 font-medium transition-colors group-hover:bg-primary/85'>
          Open investigation
          <ArrowRight className='size-4 transition-transform group-hover:translate-x-0.5' aria-hidden='true' />
        </span>
        <span className='text-muted-foreground inline-flex items-center gap-2'>
          <Members n={members} /> Updated {relativeTime(inv.updated_at, now)}
        </span>
      </p>
    </Link>
  )
}

/** Four numbers across the page, each counted from real rows, separated by hairlines. */
export function Figures({ items }: { items: { value: number; label: string; hint: string; accent?: boolean }[] }) {
  return (
    <dl className='grid grid-cols-2 divide-x divide-y border-y sm:grid-cols-4 sm:divide-y-0'>
      {items.map((f, i) => (
        <div key={f.label} className={`px-5 py-6 ${i === 0 ? 'sm:pl-0' : ''} ${i === 2 ? 'max-sm:border-t' : ''}`}>
          <dd className={`text-5xl leading-none font-semibold tracking-[-0.04em] tabular-nums ${f.accent && f.value > 0 ? 'text-amber-600' : ''}`}>{f.value}</dd>
          <dt className='mt-3 text-sm font-medium'>{f.label}</dt>
          <p className='text-muted-foreground mt-0.5 text-xs'>{f.hint}</p>
        </div>
      ))}
    </dl>
  )
}

/** Things that need a return visit, as a single quiet strip. Hidden when there is nothing to say. */
export function AttentionStrip({ items }: { items: AttentionItem[] }) {
  if (items.length === 0) return null
  return (
    <section aria-labelledby='attn-h' className='rounded-2xl border border-amber-600/30 bg-amber-600/[0.06] px-5 py-4 sm:px-6'>
      <h2 id='attn-h' className='text-sm font-semibold'>
        {items.length} {items.length === 1 ? 'investigation needs' : 'investigations need'} attention
      </h2>
      <ul className='mt-2 grid gap-x-8 sm:grid-cols-2'>
        {items.map(a => (
          <li key={a.key}>
            <Link to={a.href} className='group flex items-baseline justify-between gap-4 border-b border-amber-600/15 py-2.5 text-sm last:border-b-0'>
              <span className='min-w-0'>
                <span className='block truncate font-medium'>{a.title}</span>
                <span className='text-muted-foreground block truncate text-xs'>{a.reason}</span>
              </span>
              <ArrowUpRight className='text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-colors' aria-hidden='true' />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

const LANES = ['draft', 'active', 'paused', 'complete'] as const
const LANE_ROWS = 4

/** Every investigation in the lane for its status, so you can see where the work sits at a glance. */
export function Board({ investigations, mine, memberCounts, now }: { investigations: Investigation[]; mine: Set<string>; memberCounts: Record<string, number>; now: number }) {
  const archived = investigations.filter(i => i.status === 'archived').length
  return (
    <section aria-labelledby='board-h'>
      <Heading n='01' id='board-h' title='Where the work sits' aside={<Link to='/team/investigations' className='hover:text-foreground'>All investigations</Link>} />
      <div className='mt-6 grid gap-x-8 gap-y-10 sm:grid-cols-2 xl:grid-cols-4'>
        {LANES.map(status => {
          const rows = investigations.filter(i => i.status === status)
          return (
            <div key={status} className='min-w-0'>
              <div className='flex items-baseline justify-between border-b-2 border-foreground pb-2'>
                <h3 className='text-sm font-semibold'>{STATUS_LABEL[status]}</h3>
                <span className='text-muted-foreground font-mono text-xs tabular-nums'>{rows.length}</span>
              </div>
              {rows.length === 0 ? (
                <p className='text-muted-foreground py-4 text-sm'>None.</p>
              ) : (
                <ul>
                  {rows.slice(0, LANE_ROWS).map(i => (
                    <li key={i.id}>
                      <Link to={`/team/investigations/${i.id}`} className='group hover:bg-muted/60 -mx-2 block rounded-lg border-b border-transparent px-2 py-3 transition-colors'>
                        <span className='flex items-start justify-between gap-2'>
                          <span className='line-clamp-2 text-sm leading-snug font-medium'>{i.title}</span>
                          {!mine.has(i.id) && <span className='text-muted-foreground mt-0.5 shrink-0 text-[10px]'>not yours</span>}
                        </span>
                        <span className='text-muted-foreground mt-1.5 flex items-center gap-2 text-xs'>
                          <Members n={memberCounts[i.id] ?? 0} />
                          {relativeTime(i.updated_at, now)}
                        </span>
                      </Link>
                    </li>
                  ))}
                  {rows.length > LANE_ROWS && (
                    <li>
                      <Link to={`/team/investigations?status=${status}`} className='text-muted-foreground hover:text-foreground block py-2 text-xs underline-offset-4 hover:underline'>
                        {rows.length - LANE_ROWS} more →
                      </Link>
                    </li>
                  )}
                </ul>
              )}
              {status === 'draft' && (
                <Link to='/team/investigations/new' className='text-muted-foreground hover:text-foreground hover:border-foreground mt-2 flex items-center gap-2 rounded-lg border border-dashed px-3 py-2.5 text-sm transition-colors'>
                  <Plus className='size-4' aria-hidden='true' /> New investigation
                </Link>
              )}
            </div>
          )
        })}
      </div>
      {archived > 0 && (
        <p className='text-muted-foreground mt-6 text-xs'>
          {archived} archived. <Link to='/team/investigations?status=archived' className='text-foreground underline underline-offset-4'>View</Link>
        </p>
      )}
    </section>
  )
}

/** 28 thin bars, one per day, height = events recorded that day. Amber marks today. */
export function Pulse({ intensity }: { intensity: DayCount[] }) {
  const total = intensity.reduce((a, d) => a + d.count, 0)
  const max = Math.max(1, ...intensity.map(d => d.count))
  const busiest = intensity.reduce((a, d) => (d.count > a.count ? d : a), intensity[0])
  const today = intensity.length - 1
  return (
    <section aria-labelledby='pulse-h'>
      <Heading n='02' id='pulse-h' title='Pulse, last 28 days' aside={`${total} recorded event${total === 1 ? '' : 's'}`} />
      <div className='mt-6 flex h-28 items-end gap-[3px]' role='img' aria-label={`${total} recorded events over the last 28 days`}>
        {intensity.map((d, i) => (
          <span key={d.day} title={`${d.day}: ${d.count} event${d.count === 1 ? '' : 's'}`} className='flex h-full flex-1 items-end'>
            <span
              className={`block w-full rounded-[1px] ${i === today ? 'bg-amber-600' : d.count ? 'bg-foreground' : 'bg-[#a39d90]/40'}`}
              style={{ height: d.count ? `${Math.max(10, (d.count / max) * 100)}%` : 2 }}
            />
          </span>
        ))}
      </div>
      <div className='text-muted-foreground mt-2 flex justify-between font-mono text-[10px]'>
        <span>28 days ago</span>
        <span>Today</span>
      </div>
      <p className='text-muted-foreground mt-4 text-xs leading-relaxed'>
        {total === 0 ? 'Nothing recorded yet.' : `Busiest day: ${dateOf(`${busiest.day}T12:00:00Z`)} (${busiest.count}).`} Counted from investigation and membership timestamps. Notes and files are not included yet.
      </p>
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
      <Heading n='03' id='act-h' title='Recent activity' />
      {items.length === 0 ? (
        <p className='text-muted-foreground mt-5 max-w-sm text-sm'>No activity yet. Investigations and members will be recorded here as the team works.</p>
      ) : (
        <>
          <div className='mt-6 max-w-xl space-y-6'>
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
          <p className='text-muted-foreground mt-6 flex gap-5 text-[11px]'>
            <span className='inline-flex items-center gap-1.5'><span className='size-2 rounded-full border border-current' />Investigation</span>
            <span className='inline-flex items-center gap-1.5'><span className='size-2 rotate-45 border border-current' />Member</span>
          </p>
        </>
      )}
    </section>
  )
}
