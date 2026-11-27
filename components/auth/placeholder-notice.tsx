import Link from 'next/link'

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
        <h1 className='-mt-3 text-4xl font-bold tracking-[-0.025em] sm:text-5xl'>{title}</h1>
        <p className='text-muted-foreground -mt-2'>{body}</p>
        <div className='flex flex-wrap gap-3 pt-2'>
          {links.map(l => (
            <Link
              key={l.href}
              href={l.href}
              className={
                l.primary
                  ? 'bg-primary text-primary-foreground hover:bg-primary/85 inline-flex h-11 items-center rounded-lg px-5 text-sm font-medium transition-colors'
                  : 'bg-card hover:bg-muted inline-flex h-11 items-center rounded-lg border px-5 text-sm font-medium transition-colors'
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
