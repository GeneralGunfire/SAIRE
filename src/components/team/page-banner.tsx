import { useState } from 'react'

import { useLocation } from 'react-router-dom'

import { cn } from '@/lib/utils'

const A = '/assets/saire/'
const HOME = `${A}hero-city.webp`
// Only sharp, high-resolution photographs (2400px wide) are used, each cropped differently per section.
const BANNERS: { prefix: string; src: string; pos?: string }[] = [
  { prefix: '/team/investigations', src: `${A}hero-city.webp`, pos: 'center 30%' },
  { prefix: '/team/repository', src: `${A}hero-energy.webp`, pos: 'center 80%' },
  { prefix: '/team/data', src: `${A}hero-city.webp`, pos: 'center 75%' },
  { prefix: '/team/analysis', src: `${A}hero-energy.webp`, pos: 'center 40%' },
  { prefix: '/team/studio', src: `${A}hero-city.webp`, pos: 'center 15%' },
  { prefix: '/team/people', src: `${A}hero-energy.webp`, pos: 'center 62%' },
  { prefix: '/team/settings', src: HOME, pos: 'center 55%' },
  { prefix: '/team/work-sessions', src: `${A}hero-city.webp`, pos: 'center 55%' },
]

/**
 * A photograph across the top of every page. Purely decorative, so it has no description. Its height is reserved from the
 * first paint and the picture fades in when it has loaded, so nothing jumps. It is tall on the dashboard, medium on a
 * section's main page, and a slim strip on a single item (a note, an article, a dataset) so writing space is kept.
 */
export function PageBanner() {
  const { pathname } = useLocation()
  const path = pathname.replace(/\/$/, '')
  const home = path === '/team'
  const depth = path.split('/').filter(Boolean).length // /team/data = 2, /team/data/<id> = 3
  const hit = home ? { src: HOME, pos: 'center 55%' } : (BANNERS.find(b => path.startsWith(b.prefix)) ?? { src: `${A}hero-energy.webp`, pos: 'center 50%' })
  const [loaded, setLoaded] = useState<string | null>(null)
  return (
    <div aria-hidden='true' className={cn('relative mb-6 overflow-hidden rounded-2xl border bg-gradient-to-br from-secondary to-muted', home ? 'h-56 sm:h-72' : depth <= 2 ? 'h-32 sm:h-40' : 'h-20 sm:h-24')}>
      <img
        key={hit.src}
        src={hit.src}
        alt=''
        decoding='async'
        {...({ fetchpriority: 'high' } as object)}
        onLoad={() => setLoaded(hit.src)}
        ref={el => { if (el?.complete && el.naturalWidth && loaded !== hit.src) setLoaded(hit.src) }}
        className={cn('absolute inset-0 h-full w-full object-cover transition-opacity duration-500', loaded === hit.src ? 'opacity-100' : 'opacity-0')}
        style={{ objectPosition: hit.pos ?? 'center' }}
      />
      <div className='absolute inset-0 bg-gradient-to-t from-[#1f1e1c]/40 via-transparent to-transparent' />
      <div className='absolute inset-0 rounded-2xl ring-1 ring-black/5 ring-inset' />
    </div>
  )
}
