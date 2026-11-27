import type { ReactNode } from 'react'

/** One heading style for every section, matching the hero's bold sans. */
export function SectionHeading({
  id,
  children,
  className = '',
  size = 'md'
}: {
  id: string
  children: ReactNode
  className?: string
  size?: 'md' | 'lg'
}) {
  const scale =
    size === 'lg'
      ? 'text-5xl sm:text-7xl lg:text-8xl leading-[1]'
      : 'text-3xl sm:text-4xl lg:text-5xl leading-[1.12]'
  return (
    <h2 id={id} className={`${scale} font-bold tracking-[-0.025em] text-balance ${className}`}>
      {children}
    </h2>
  )
}
