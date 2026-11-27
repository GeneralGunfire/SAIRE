'use client'

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'

/**
 * Scroll reveal. Content is visible by default (no-JS and reduced-motion safe).
 * After mount, anything still below the fold is "armed" (hidden) and revealed once on entry.
 */
export function Reveal({
  children,
  delay = 0,
  className = '',
  as: Tag = 'div'
}: {
  children: ReactNode
  delay?: number
  className?: string
  as?: 'div' | 'li' | 'p' | 'h2' | 'h3' | 'span'
}) {
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (el.getBoundingClientRect().top < window.innerHeight) return // already in view

    el.setAttribute('data-armed', '')
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.setAttribute('data-in', '')
          io.disconnect()
        }
      },
      { rootMargin: '0px 0px -8% 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const Component = Tag as 'div'
  return (
    <Component
      ref={ref as React.RefObject<HTMLDivElement>}
      className={`reveal ${className}`}
      style={{ '--reveal-delay': `${delay}ms` } as CSSProperties}
    >
      {children}
    </Component>
  )
}
