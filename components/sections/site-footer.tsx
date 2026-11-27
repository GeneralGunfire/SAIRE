import { Logo } from '@/components/brand/logo'

const columns = [
  {
    title: 'Explore',
    links: [
      { label: 'Featured investigation', href: '#investigations' },
      { label: 'Areas of examination', href: '#areas' },
      { label: 'Latest research', href: '#research' }
    ]
  },
  {
    title: 'Organisation',
    links: [
      { label: 'How SAIRE works', href: '#process' },
      { label: 'About SAIRE', href: '#about' },
      { label: 'Editorial standards', href: '#standards' },
      { label: 'Reader login', href: '/login' },
      { label: 'Team login', href: '/team/login' }
    ]
  }
]

export function SiteFooter() {
  return (
    <footer className='bg-secondary text-secondary-foreground'>
      <div className='mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-12 lg:px-8'>
        <div className='md:col-span-6'>
          <Logo className='h-6' />
          <p className='text-muted-foreground mt-4 max-w-xs text-sm leading-relaxed'>
            Independent research, investigative examination and evidence-based analysis of the issues shaping South
            Africa.
          </p>
        </div>

        {columns.map(c => (
          <nav key={c.title} aria-label={c.title} className='md:col-span-3'>
            <p className='text-muted-foreground text-xs font-medium tracking-[0.14em] uppercase'>{c.title}</p>
            <ul className='mt-4 space-y-2.5 text-sm'>
              {c.links.map(l => (
                <li key={l.href}>
                  <a href={l.href} className='hover:underline underline-offset-4'>
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className='border-t border-black/10'>
        <div className='text-muted-foreground mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs sm:px-6 lg:px-8'>
          <p>Example investigations, publications and dates on this page are illustrative placeholders.</p>
          <a href='#' className='hover:text-foreground'>
            Back to top ↑
          </a>
        </div>
      </div>
    </footer>
  )
}
