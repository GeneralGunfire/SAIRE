import { Link } from 'react-router-dom'

import { AuthShell } from './auth-shell'

/** Minimal "coming soon" page used for registration and the two account areas until they are built. */
export function PlaceholderNotice({
  label,
  title,
  body,
  links
}: {
  label: string
  title: string
  body: string
  links: { href: string; text: string; primary?: boolean }[]
}) {
  return (
    <AuthShell>
      <div className='flex flex-col gap-6'>
        <p className='text-muted-foreground text-sm font-medium'>{label}</p>
        <h1 className='font-display -mt-3 text-5xl leading-[1.05] tracking-[-0.02em] sm:text-6xl'>{title}</h1>
        <p className='text-muted-foreground -mt-2'>{body}</p>
        <div className='flex flex-wrap gap-3 pt-2'>
          {links.map(l => (
            <Link
              key={l.href}
              to={l.href}
              className={
                l.primary
                  ? 'bg-primary text-primary-foreground hover:bg-primary/85 inline-flex h-11 items-center rounded-full px-5 text-xs font-semibold tracking-[0.22em] uppercase transition-colors'
                  : 'bg-card hover:bg-muted inline-flex h-11 items-center rounded-full border px-5 text-xs font-semibold tracking-[0.22em] uppercase transition-colors'
              }
            >
              {l.text}
            </Link>
          ))}
        </div>
      </div>
    </AuthShell>
  )
}
