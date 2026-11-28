import { Link, useLocation } from 'react-router-dom'

import type { InvCounts } from '@/lib/research/investigations'
import { investigationTabs } from '@/lib/team/nav'

const countFor = (slug: string, c: InvCounts | null): number | null => {
  if (!c) return null
  if (slug === 'questions') return c.questions
  if (slug === 'sources') return c.sources
  if (slug === 'evidence') return c.findings
  if (slug === 'notes') return c.notes
  if (slug === 'writing') return c.drafts
  return null
}

/** The investigation's workspace areas. Scrolls sideways on small screens instead of wrapping. */
export function InvestigationTabs({ id, counts }: { id: string; counts?: InvCounts | null }) {
  const { pathname } = useLocation()
  const base = `/team/investigations/${id}`

  return (
    <nav aria-label='Investigation' className='-mx-5 mt-8 overflow-x-auto border-b px-5 sm:mx-0 sm:px-0'>
      <ul className='flex min-w-max gap-6'>
        {investigationTabs.map(t => {
          const href = t.slug ? `${base}/${t.slug}` : base
          const active = t.slug ? pathname.startsWith(href) : pathname === base
          const n = countFor(t.slug, counts ?? null)
          return (
            <li key={t.label}>
              <Link
                to={href}
                aria-current={active ? 'page' : undefined}
                className={`-mb-px flex items-center gap-1.5 border-b-2 pb-3 text-sm whitespace-nowrap transition-colors ${active ? 'border-foreground text-foreground font-medium' : 'text-muted-foreground hover:text-foreground border-transparent'}`}
              >
                {t.label}
                {n ? <span className='text-muted-foreground font-mono text-[10px] tabular-nums'>{n}</span> : null}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
