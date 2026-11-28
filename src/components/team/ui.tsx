import { Link } from 'react-router-dom'

/** Page title block used by every team page. */
export function PageHeader({
  title,
  description,
  action
}: {
  title: string
  description?: string
  action?: { href: string; label: string }
}) {
  return (
    <div className='flex flex-wrap items-end justify-between gap-4'>
      <div>
        <h1 className='text-3xl font-bold tracking-[-0.025em] sm:text-4xl'>{title}</h1>
        {description && <p className='text-muted-foreground mt-2 max-w-xl'>{description}</p>}
      </div>
      {action && (
        <Link
          to={action.href}
          className='bg-primary text-primary-foreground hover:bg-primary/85 inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium transition-colors'
        >
          {action.label}
        </Link>
      )}
    </div>
  )
}

/** A quiet section with a heading and a thin rule. */
export function Section({
  title,
  aside,
  children
}: {
  title: string
  aside?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className='mt-12'>
      <div className='flex items-baseline justify-between border-b pb-3'>
        <h2 className='text-sm font-semibold'>{title}</h2>
        {aside && <div className='text-muted-foreground text-sm'>{aside}</div>}
      </div>
      <div className='pt-5'>{children}</div>
    </section>
  )
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div>
      <p className='font-medium'>{title}</p>
      {children && <div className='text-muted-foreground mt-1 max-w-md text-sm leading-relaxed'>{children}</div>}
    </div>
  )
}

/** Shown when the SAIRE database tables have not been created yet. */
export function SetupNotice() {
  return (
    <div className='border-l-2 border-current py-1 pl-4 text-sm'>
      <p className='font-medium'>The database is not set up yet.</p>
      <p className='text-muted-foreground mt-1 max-w-lg'>
        Run the SAIRE migrations in <span className='font-mono text-xs'>supabase/saire</span> to create the
        investigation tables. Until then this area stays empty.
      </p>
    </div>
  )
}

const STATUS: Record<string, string> = {
  draft: 'Draft',
  active: 'Active',
  paused: 'Paused',
  complete: 'Complete',
  archived: 'Archived'
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className='text-muted-foreground inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-medium'>
      {STATUS[status] ?? status}
    </span>
  )
}

/** Placeholder for a module that is planned but not built. */
export function ModulePlaceholder({ will }: { will: string[] }) {
  return (
    <div className='mt-12 max-w-xl'>
      <p className='text-muted-foreground text-xs font-medium tracking-[0.14em] uppercase'>Not built yet</p>
      <p className='mt-3 font-medium'>This area will let you:</p>
      <ul className='mt-3 divide-y border-y'>
        {will.map(w => (
          <li key={w} className='text-muted-foreground py-3 text-sm'>
            {w}
          </li>
        ))}
      </ul>
    </div>
  )
}
