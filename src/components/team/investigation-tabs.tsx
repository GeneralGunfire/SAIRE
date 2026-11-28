import { Link, useLocation } from 'react-router-dom'

import { investigationTabs } from '@/lib/team/nav'

/** The seven modules of an investigation. Scrolls sideways on small screens instead of wrapping. */
export function InvestigationTabs({ id }: { id: string }) {
  const { pathname } = useLocation()
  const base = `/team/investigations/${id}`

  return (
    <nav aria-label='Investigation' className='-mx-5 mt-8 overflow-x-auto border-b px-5 sm:mx-0 sm:px-0'>
      <ul className='flex min-w-max gap-6'>
        {investigationTabs.map(t => {
          const href = t.slug ? `${base}/${t.slug}` : base
          const active = t.slug ? pathname.startsWith(href) : pathname === base
          return (
            <li key={t.label}>
              <Link
                to={href}
                aria-current={active ? 'page' : undefined}
                className={`-mb-px block border-b-2 pb-3 text-sm transition-colors ${active ? 'border-foreground text-foreground font-medium' : 'text-muted-foreground hover:text-foreground border-transparent'}`}
              >
                {t.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
