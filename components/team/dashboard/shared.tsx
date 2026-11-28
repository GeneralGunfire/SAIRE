import Link from 'next/link'

export const AMBER = '#d97706'

export const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  active: 'Active',
  paused: 'Paused',
  complete: 'Complete',
  archived: 'Archived'
}

/** Numbered editorial section heading with a hairline that runs to the edge. */
export function SectionHead({
  n,
  title,
  aside,
  id
}: {
  n: string
  title: string
  aside?: React.ReactNode
  id: string
}) {
  return (
    <div className='flex items-baseline gap-4'>
      <span className='text-muted-foreground font-mono text-[11px] tracking-widest tabular-nums'>{n}</span>
      <h2 id={id} className='font-display text-2xl leading-none tracking-[-0.01em]'>
        {title}
      </h2>
      <span className='bg-border h-px flex-1 self-center' aria-hidden='true' />
      {aside && <div className='text-muted-foreground shrink-0 text-xs'>{aside}</div>}
    </div>
  )
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className='hover:text-foreground underline-offset-4 transition-colors hover:underline'>
      {children}
    </Link>
  )
}

/** Live sessions get a gently pulsing amber dot; everything else a quiet marker. */
export function LiveDot({ className = '' }: { className?: string }) {
  return (
    <span className={`relative inline-flex size-2 ${className}`} aria-hidden='true'>
      <span className='dash-ping absolute inset-0 rounded-full bg-amber-500' />
      <span className='relative size-2 rounded-full bg-amber-600' />
    </span>
  )
}

export function Muted({ children }: { children: React.ReactNode }) {
  return <p className='text-muted-foreground max-w-md text-sm leading-relaxed'>{children}</p>
}
