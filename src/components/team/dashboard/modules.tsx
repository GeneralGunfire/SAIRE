import { useEffect, useState, type ReactNode } from 'react'

import { Link } from 'react-router-dom'
import { ArrowUpRight, CircleCheck, Plus } from 'lucide-react'

import { InlineLoading } from '@/components/ui/loading'
import { relativeTime, shortDay, type ActivityItem, type AttentionItem, type Calendar, type Mix } from '@/lib/team/dashboard'
import { INVESTIGATION_STATUSES, normaliseStatus } from '@/lib/research/types'
import type { Investigation } from '@/lib/team/queries'
import { cn } from '@/lib/utils'

/* Layout and chart idiom follow DEXA Forged's Home: labelled modules with a thin divider (no boxes), small uppercase
   titles, count-up figures, animated bars and a heat grid. Colours are SAIRE's. */

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** A number that counts up to its value when it first appears. */
export function useCount(target: number, ms = 800) {
  const [v, setV] = useState(0)
  useEffect(() => {
    if (reduced()) {
      setV(target)
      return
    }
    const t0 = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms)
      setV(Math.round(target * (1 - Math.pow(1 - p, 3))))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

/** Switches on a moment after mount so bars can grow in from zero. */
export function useReady() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 60)
    return () => clearTimeout(t)
  }, [])
  return ready
}

export function Stat({ k, value, note, warn, to }: { k: string; value: number; note?: string; warn?: boolean; to?: string }) {
  const n = useCount(value)
  const body = (
    <>
      <dt className='text-muted-foreground text-[11px] font-medium tracking-[0.12em] uppercase'>{k}</dt>
      <dd className={cn('mt-1 text-3xl font-semibold tracking-tight tabular-nums', warn && value > 0 && 'text-blue-600')}>{n}</dd>
      {note ? <p className='text-muted-foreground mt-0.5 truncate text-xs'>{note}</p> : null}
    </>
  )
  return to ? (
    <Link to={to} className='hover:bg-muted/40 block p-4 transition-colors'>
      {body}
    </Link>
  ) : (
    <div className='p-4'>{body}</div>
  )
}

/** A labelled module: a thin divider above, no box. */
export function Mod({ title, link, to, span, children }: { title: string; link?: string; to?: string; span: string; children: ReactNode }) {
  return (
    <section className={cn('border-border min-w-0 border-t pt-5', span)}>
      <div className='mb-4 flex items-baseline justify-between gap-3'>
        <h2 className='text-sm font-semibold'>{title}</h2>
        {link && to ? (
          <Link to={to} className='text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[11px] transition-colors'>
            {link}
            <ArrowUpRight aria-hidden='true' className='size-3' />
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  )
}

export const Quiet = ({ icon, title, note }: { icon: ReactNode; title: string; note: string }) => (
  <div className='text-muted-foreground flex items-start gap-2.5'>
    <span aria-hidden='true' className='mt-0.5 grid size-4 place-items-center'>
      {icon}
    </span>
    <div>
      <p className='text-foreground/80 text-[13px] font-medium'>{title}</p>
      <p className='mt-0.5 text-xs leading-5'>{note}</p>
    </div>
  </div>
)

export const Loading = () => <InlineLoading className='text-xs' />

/* ---------- activity charts ---------- */

/** Twelve bars, one per week. The current week is solid; the rest are soft and darken on hover. */
export function WeeklyChart({ calendar }: { calendar: Calendar }) {
  const ready = useReady()
  const headline = useCount(calendar.thisWeek)
  const delta = calendar.thisWeek - calendar.lastWeek
  const max = Math.max(1, ...calendar.weeks.map(w => w.n))
  return (
    <>
      <p className='flex flex-wrap items-baseline gap-x-2.5'>
        <span className='text-2xl font-semibold tracking-tight tabular-nums'>{headline}</span>
        <span className='text-muted-foreground text-xs'>
          events this week{delta !== 0 ? ` · ${delta > 0 ? '+' : ''}${delta} on last week` : ''}
        </span>
      </p>
      <div className='mt-4 flex h-28 items-end gap-1 sm:h-32' role='img' aria-label={`Recorded events per week: ${calendar.weeks.map(w => w.n).join(', ')}`}>
        {calendar.weeks.map((w, i) => (
          <div key={w.start} className='group flex h-full flex-1 flex-col justify-end' title={`Week of ${shortDay(w.start)}: ${w.n} ${w.n === 1 ? 'event' : 'events'}`}>
            <div
              className={cn('w-full rounded-t-[3px] transition-[height,background-color] duration-700 ease-out', i === 11 ? 'bg-primary' : 'bg-secondary group-hover:bg-primary/70')}
              style={{ height: ready ? `${Math.max(w.n ? 4 : 1, (w.n / max) * 100)}%` : '1%', transitionDelay: `${i * 40}ms` }}
            />
          </div>
        ))}
      </div>
      <div className='text-muted-foreground mt-1.5 flex gap-1 text-[10px]'>
        {calendar.weeks.map((w, i) => (
          <span key={w.start} className='min-w-0 flex-1 text-center whitespace-nowrap'>
            {i % 3 === 0 ? shortDay(w.start) : ''}
          </span>
        ))}
      </div>
    </>
  )
}

/** Five weeks as a Monday-first grid of squares; opacity follows how busy the day was. */
export function HeatGrid({ calendar, today }: { calendar: Calendar; today: string }) {
  const ready = useReady()
  const maxDay = Math.max(1, ...calendar.days.map(d => d.n))
  return (
    <>
      <p className='flex items-baseline gap-2'>
        <span className='text-2xl font-semibold tracking-tight tabular-nums'>{calendar.month}</span>
        <span className='text-muted-foreground text-xs'>events</span>
      </p>
      <div className='text-muted-foreground mt-4 grid max-w-[18rem] grid-cols-7 gap-1 text-[9px]'>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i} className='text-center uppercase'>
            {d}
          </span>
        ))}
        {calendar.days.map((d, i) => (
          <div
            key={d.k}
            title={`${shortDay(d.k)}: ${d.n} ${d.n === 1 ? 'event' : 'events'}`}
            className={cn('aspect-square rounded-[3px] border transition-opacity duration-500', d.k === today ? 'border-foreground' : 'border-transparent', d.future ? 'bg-muted/40' : d.n === 0 ? 'bg-secondary' : 'bg-primary')}
            style={{ opacity: ready ? (d.future ? 0.5 : d.n === 0 ? 1 : 0.3 + 0.7 * (d.n / maxDay)) : 0, transitionDelay: `${i * 10}ms` }}
          />
        ))}
      </div>
    </>
  )
}

const STATUS_TONE: Record<string, string> = {
  proposed: 'bg-muted-foreground/60',
  active: 'bg-primary',
  researching: 'bg-primary/80',
  analysis: 'bg-primary/60',
  writing: 'bg-[#a39d90]',
  review: 'bg-blue-600',
  completed: 'bg-[#cfc9bb]',
  archived: 'bg-border',
}
const STATUS_LABEL: Record<string, string> = Object.fromEntries(INVESTIGATION_STATUSES.map(s => [s.value, s.label]))

/** Investigations by status: one segmented bar and a legend with counts. */
export function StatusMix({ investigations }: { investigations: Investigation[] }) {
  const groups = Object.keys(STATUS_LABEL)
    .map(s => [s, investigations.filter(i => normaliseStatus(i.status) === s).length] as const)
    .filter(([, n]) => n > 0)
  if (groups.length === 0) return <p className='text-muted-foreground text-xs'>No investigations yet.</p>
  return (
    <>
      <div className='flex h-1.5 gap-0.5 overflow-hidden rounded-full' role='img' aria-label={groups.map(([k, n]) => `${n} ${STATUS_LABEL[k]}`).join(', ')}>
        {groups.map(([k, n]) => (
          <Link key={k} to={`/team/investigations?status=${k}`} aria-label={`${STATUS_LABEL[k]}: ${n}`} className={`h-full ${STATUS_TONE[k]}`} style={{ flex: n }} />
        ))}
      </div>
      <ul className='divide-border mt-3 divide-y'>
        {groups.map(([k, n]) => (
          <li key={k}>
            <Link to={`/team/investigations?status=${k}`} className='hover:text-foreground flex items-center gap-2.5 py-2 text-[13px] transition-colors'>
              <span aria-hidden='true' className={`size-2 shrink-0 rounded-full ${STATUS_TONE[k]}`} />
              <span className='min-w-0 flex-1 truncate'>{STATUS_LABEL[k]}</span>
              <span className='text-muted-foreground tabular-nums'>{n}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}

/* ---------- latest activity ---------- */

const TYPE_TONE: Record<string, string> = { Created: 'bg-primary', Updated: 'bg-muted-foreground/60', Member: 'bg-blue-600' }

export function LatestActivity({ items, now }: { items: ActivityItem[]; now: number }) {
  if (items.length === 0) return <p className='text-muted-foreground text-xs'>Nothing has been recorded yet.</p>
  return (
    <ol className='divide-border divide-y'>
      {items.map(e => (
        <li key={e.key}>
          <Link to={e.href} className='group flex items-start gap-3 py-2.5 first:pt-0'>
            <span className='text-muted-foreground mt-1 flex w-16 shrink-0 items-center gap-1.5 text-[11px] font-medium'>
              <span aria-hidden='true' className={cn('size-1.5 rounded-full', TYPE_TONE[e.label] ?? 'bg-border')} />
              {e.label}
            </span>
            <div className='min-w-0 flex-1'>
              <p className='text-foreground text-[13px] leading-snug font-medium group-hover:underline'>{e.context}</p>
              <p className='text-muted-foreground mt-0.5 truncate text-[11px]'>{[e.actor, e.text].filter(Boolean).join(' ')}</p>
            </div>
            <time dateTime={e.at} className='text-muted-foreground mt-0.5 shrink-0 text-[11px]'>
              {relativeTime(e.at, now)}
            </time>
          </Link>
        </li>
      ))}
    </ol>
  )
}

/** The last 30 days by type (segmented bar) and by who, with thin proportional bars. */
export function Last30({ mix }: { mix: Mix }) {
  const ready = useReady()
  if (mix.recent === 0) return <p className='text-muted-foreground text-xs'>No events in the last 30 days.</p>
  const maxPerson = Math.max(1, ...mix.people.map(p => p[1]))
  return (
    <>
      <div className='flex h-1.5 gap-0.5 overflow-hidden rounded-full' role='img' aria-label={mix.types.map(([k, n]) => `${n} ${k}`).join(', ')}>
        {mix.types.map(([k, n]) => (
          <span key={k} className={`h-full ${TYPE_TONE[k] ?? 'bg-border'}`} style={{ flex: n }} />
        ))}
      </div>
      <ul className='mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs'>
        {mix.types.map(([k, n]) => (
          <li key={k} className='flex items-center gap-2'>
            <span aria-hidden='true' className={`size-2 rounded-full ${TYPE_TONE[k] ?? 'bg-border'}`} />
            <span className='flex-1 truncate'>{k}</span>
            <span className='text-muted-foreground tabular-nums'>{n}</span>
          </li>
        ))}
      </ul>
      <h3 className='text-muted-foreground mt-5 mb-2 text-[11px] font-medium tracking-[0.14em] uppercase'>Who</h3>
      <ul className='space-y-2'>
        {mix.people.map(([k, n]) => (
          <li key={k} className='text-xs'>
            <div className='flex justify-between'>
              <span>{k}</span>
              <span className='text-muted-foreground tabular-nums'>{n}</span>
            </div>
            <div className='bg-secondary mt-1 h-1 rounded-full'>
              <div className='bg-primary h-full rounded-full transition-[width] duration-700' style={{ width: ready ? `${(n / maxPerson) * 100}%` : '0%' }} />
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Open investigations missing the basics. A calm "all clear" when there are none. */
export function AttentionList({ items }: { items: AttentionItem[] }) {
  if (items.length === 0) return <Quiet icon={<CircleCheck className='size-4' />} title='All clear' note='Open investigations without a research question or a description show here.' />
  return (
    <ul className='divide-border divide-y'>
      {items.slice(0, 4).map(a => (
        <li key={a.key}>
          <Link to={a.href} className='group block py-2.5 first:pt-0'>
            <p className='text-foreground text-[13px] leading-snug font-medium group-hover:underline'>{a.title}</p>
            <p className='mt-0.5 text-[11px] text-blue-700'>{a.reason}</p>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/* ---------- continue and jump ---------- */

/** The most recently updated open investigation, written out like an article, with a photograph. */
export function ContinueArticle({ inv, members, now }: { inv: Investigation | null; members: number; now: number }) {
  if (!inv) {
    return (
      <div className='flex items-center justify-between gap-4'>
        <Quiet icon={<Plus className='size-4' />} title='Nothing open yet' note='Start an investigation and it will wait for you here.' />
        <Link to='/team/investigations/new' className='bg-primary text-primary-foreground hover:bg-primary/85 inline-flex h-9 shrink-0 items-center rounded-full px-4 text-xs font-medium transition-colors'>
          New investigation
        </Link>
      </div>
    )
  }
  return (
    <Link to={`/team/investigations/${inv.id}`} className='group grid gap-4 sm:grid-cols-[1fr_9rem]'>
      <article className='min-w-0'>
        <p className='text-muted-foreground text-[11px]'>
          {STATUS_LABEL[normaliseStatus(inv.status)] ?? inv.status} · updated {relativeTime(inv.updated_at, now)} · {members} member{members === 1 ? '' : 's'}
        </p>
        <h3 className='text-foreground mt-1 text-base font-semibold tracking-tight group-hover:underline'>{inv.title}</h3>
        <p className='text-muted-foreground mt-1.5 line-clamp-3 max-w-prose text-[13px] leading-5'>{inv.summary ?? 'No summary yet. Open it to add one.'}</p>
        <span className='text-foreground mt-3 inline-flex items-center gap-1 text-xs font-medium'>
          Open investigation <ArrowUpRight aria-hidden='true' className='size-3.5' />
        </span>
      </article>
      <img src='/assets/saire/investigation-city.webp' alt='' loading='lazy' className='h-24 w-full rounded-xl object-cover grayscale transition duration-500 group-hover:grayscale-0 sm:h-full' />
    </Link>
  )
}

const JUMPS = [
  { to: '/team/investigations', t: 'Investigations', d: 'Every project, searchable', img: '/assets/saire/investigation-city.webp' },
  { to: '/team/work-sessions', t: 'Work Sessions', d: 'Share a screen with a teammate', img: '/assets/saire/systems-street.webp' },
  { to: '/team/repository', t: 'Research Repository', d: 'Planned', img: '/assets/saire/evidence-desk.webp' },
  { to: '/team/data', t: 'Data & Statistics', d: 'Planned', img: '/assets/saire/process-grid.webp' },
  { to: '/team/analysis', t: 'Analysis & Notes', d: 'Planned', img: '/assets/saire/research-roads.webp' },
  { to: '/team/studio', t: 'Article Studio', d: 'Planned', img: '/assets/saire/standards-court.webp' },
]

export function JumpTo() {
  return (
    <ul className='grid gap-x-8 sm:grid-cols-2'>
      {JUMPS.map(l => (
        <li key={l.to} className='border-border border-b last:border-0 sm:[&:nth-last-child(2):nth-child(odd)]:border-0'>
          <Link to={l.to} className='group flex items-center gap-3 py-2.5 transition-colors'>
            <img src={l.img} alt='' loading='lazy' className='size-10 shrink-0 rounded-lg object-cover grayscale transition duration-500 group-hover:grayscale-0' />
            <span className='min-w-0 flex-1'>
              <span className='block text-[13px] font-medium'>{l.t}</span>
              <span className='text-muted-foreground block text-[11px]'>{l.d}</span>
            </span>
            <ArrowUpRight aria-hidden='true' className='text-muted-foreground size-3.5 opacity-0 transition-opacity group-hover:opacity-100' />
          </Link>
        </li>
      ))}
    </ul>
  )
}


