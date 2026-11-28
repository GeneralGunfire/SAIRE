import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'

import { relativeTime } from '@/lib/team/dashboard'

import { LiveDot, SectionHead, STATUS_LABEL } from './shared'

export type ContinueItem = {
  key: string
  href: string
  title: string
  kind: string
  context: string | null
  status: string
  at: string
}

/** 02 — one featured item to return to, with the next few as an index. Live work sessions come first. */
export function ContinueWorking({ items }: { items: ContinueItem[] }) {
  const [lead, ...rest] = items
  return (
    <section aria-labelledby='continue-h' className='dash-rise' style={{ '--d': '180ms' } as React.CSSProperties}>
      <SectionHead n='02' title='Continue working' id='continue-h' />
      {!lead ? (
        <p className='text-muted-foreground mt-6 max-w-md text-sm'>
          Nothing to return to yet. Investigations you belong to, and any live work session, will appear here.
        </p>
      ) : (
        <div className='mt-6 grid gap-x-14 gap-y-8 lg:grid-cols-12'>
          <Link
            href={lead.href}
            className='group border-foreground relative block self-start border-l-2 py-1 pl-6 lg:col-span-7'
          >
            <p className='text-muted-foreground flex items-center gap-2 font-mono text-[11px] tracking-widest uppercase'>
              {lead.status === 'live' && <LiveDot />}
              {lead.kind} · {lead.status === 'live' ? 'Live now' : STATUS_LABEL[lead.status] ?? lead.status}
            </p>
            <h3 className='font-display mt-3 text-4xl leading-[1.08] tracking-[-0.015em] text-balance transition-[letter-spacing] sm:text-5xl'>
              {lead.title}
            </h3>
            {lead.context && <p className='text-muted-foreground mt-3 line-clamp-2 max-w-lg text-[15px] leading-relaxed'>{lead.context}</p>}
            <p className='mt-5 flex items-center gap-4 text-sm'>
              <span className='inline-flex items-center gap-1.5 font-medium underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-current'>
                {lead.status === 'live' ? 'Return to session' : 'Open'}
                <ArrowUpRight className='size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5' aria-hidden='true' />
              </span>
              <span className='text-muted-foreground'>Last activity {relativeTime(lead.at)}</span>
            </p>
          </Link>

          {rest.length > 0 && (
            <ol className='divide-y border-y lg:col-span-5 lg:self-start'>
              {rest.map((c, i) => (
                <li key={c.key}>
                  <Link
                    href={c.href}
                    className='group flex items-baseline gap-4 py-3.5 transition-[padding] hover:pl-2'
                  >
                    <span className='text-muted-foreground font-mono text-[11px] tabular-nums'>{String(i + 2).padStart(2, '0')}</span>
                    <span className='min-w-0 flex-1'>
                      <span className='block truncate font-medium'>{c.title}</span>
                      <span className='text-muted-foreground block truncate text-xs'>
                        {c.kind} · {c.status === 'live' ? 'Live' : (STATUS_LABEL[c.status] ?? c.status)} · {relativeTime(c.at)}
                      </span>
                    </span>
                    <ArrowUpRight className='text-muted-foreground size-4 shrink-0 opacity-0 transition-opacity group-hover:opacity-100' aria-hidden='true' />
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  )
}
