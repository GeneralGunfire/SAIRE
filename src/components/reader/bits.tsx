import { useEffect, useState, type ReactNode } from 'react'

import { Link } from 'react-router-dom'
import { Bookmark, BookmarkCheck, Check, Plus } from 'lucide-react'

import { fmtShort, getBundle, imageUrl, readerConfig, ReaderSetupError, readingMinutes, typeLabel, type Bundle, type Pub } from '@/lib/reader/api'
import { useReader } from '@/lib/reader/library'
import { useAsync } from '@/lib/use-async'
import { cn } from '@/lib/utils'

/** Shared pieces of the reader site. Every colour comes from the reader's chosen theme (the r-* colours). */

export function useBundle() {
  const a = useAsync<Bundle>(() => getBundle(), [])
  return { bundle: a.data, loading: a.loading && !a.data, error: a.error, err: a.err, reload: () => { void getBundle(true); a.reload() } }
}

/** Whether an administrator has opened reader sign-up. False until they do (and when the setting cannot be read). */
export function useAccountsOpen(): boolean {
  const a = useAsync(() => readerConfig(), [])
  return !!a.data?.accounts
}

/** Sets the tab title and the description and sharing tags for the page. These are set in the browser, so they help
 *  browsers, bookmarks and link previews that run scripts; services that read the raw page will not see them. */
export function useMeta({ title, description, image, noindex, type = 'website' }: { title: string; description?: string | null; image?: string | null; noindex?: boolean; type?: 'website' | 'article' }) {
  useEffect(() => {
    const prev = document.title
    document.title = title
    const made: HTMLElement[] = []
    const set = (attr: 'name' | 'property', key: string, content: string) => {
      let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
      if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); made.push(el) }
      el.setAttribute('content', content)
    }
    const abs = (u: string) => (u.startsWith('http') ? u : `${window.location.origin}${u}`)
    if (description) { set('name', 'description', description); set('property', 'og:description', description) }
    set('property', 'og:title', title); set('property', 'og:type', type); set('property', 'og:site_name', 'SAIRE'); set('property', 'og:url', window.location.href)
    set('name', 'twitter:card', image ? 'summary_large_image' : 'summary')
    if (image) set('property', 'og:image', abs(image))
    if (noindex) set('name', 'robots', 'noindex')
    let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.appendChild(link); made.push(link) }
    link.href = `${window.location.origin}${window.location.pathname}`
    return () => { document.title = prev; made.forEach(m => m.remove()) }
  }, [title, description, image, noindex, type])
}

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div role='status' aria-label='Loading' className='animate-pulse space-y-4 py-10'>
      {Array.from({ length: rows }, (_, i) => <div key={i} className='bg-r-surface h-6 rounded-md' style={{ width: `${92 - i * 14}%` }} />)}
    </div>
  )
}

export function Problem({ err, onRetry }: { err?: unknown; onRetry?: () => void }) {
  const setup = err instanceof ReaderSetupError
  return (
    <div role='alert' className='border-r-line my-10 rounded-xl border p-6'>
      <p className='font-semibold'>{setup ? 'The reader site is not switched on yet.' : 'This could not be loaded.'}</p>
      <p className='text-r-muted mt-1 text-sm'>{setup ? err.message : 'Check your connection and try again.'}</p>
      {onRetry && !setup && <button type='button' onClick={onRetry} className='border-r-line hover:bg-r-surface mt-4 inline-flex h-9 items-center rounded-lg border px-4 text-sm font-medium'>Try again</button>}
    </div>
  )
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className='border-r-line rounded-2xl border border-dashed px-6 py-12 text-center'>
      <p className='text-lg font-semibold tracking-tight'>{title}</p>
      {children && <div className='text-r-muted mx-auto mt-2 max-w-md text-sm leading-relaxed'>{children}</div>}
      {action && <div className='mt-5 flex justify-center'>{action}</div>}
    </div>
  )
}

export const btnSolid = 'bg-r-fg text-r-bg inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-opacity hover:opacity-85 active:scale-[0.98] disabled:opacity-50'
export const btnLine = 'border-r-line hover:bg-r-surface inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors active:scale-[0.98] disabled:opacity-50'
export const inputCls = 'border-r-line bg-r-bg placeholder:text-r-muted/70 h-11 w-full rounded-lg border px-3.5 text-[0.95rem]'

export function SectionHead({ kicker, title, to, toLabel, children }: { kicker?: string; title: string; to?: string; toLabel?: string; children?: ReactNode }) {
  return (
    <div className='mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-2'>
      <div>
        {kicker && <p className='reader-kicker'>{kicker}</p>}
        <h2 className='reader-display mt-2 text-2xl font-semibold sm:text-3xl'>{title}</h2>
        {children && <p className='text-r-muted mt-2 max-w-xl text-sm'>{children}</p>}
      </div>
      {to && <Link to={to} className='text-sm font-medium underline underline-offset-4'>{toLabel ?? 'See all'}</Link>}
    </div>
  )
}

/** A picture for a piece. When there is none, a quiet typographic block stands in (never a made-up photo). */
export function Cover({ pub, className, eager = false, ratio = 'aspect-[16/10]' }: { pub: Pick<Pub, 'cover' | 'title' | 'type'>; className?: string; eager?: boolean; ratio?: string }) {
  const src = imageUrl(pub.cover)
  const [bad, setBad] = useState(false)
  if (src && !bad) return <img src={src} alt='' loading={eager ? 'eager' : 'lazy'} decoding='async' onError={() => setBad(true)} className={cn('bg-r-surface w-full rounded-xl object-cover', ratio, className)} />
  return (
    <div aria-hidden='true' className={cn('bg-r-surface flex w-full items-end rounded-xl p-5', ratio, className)}>
      <span className='reader-kicker'>{typeLabel(pub.type)}</span>
    </div>
  )
}

export function Meta({ pub, className }: { pub: Pub; className?: string }) {
  return (
    <p className={cn('text-r-muted flex flex-wrap items-center gap-x-2 text-[0.8rem]', className)}>
      <span className='text-r-accent font-semibold tracking-wide uppercase'>{typeLabel(pub.type)}</span>
      <span aria-hidden='true'>·</span>
      <time dateTime={pub.published_at}>{fmtShort(pub.published_at)}</time>
      <span aria-hidden='true'>·</span>
      <span>{pub.format === 'story' ? 'Visual story' : `${readingMinutes(pub.words)} min read`}</span>
      {pub.updated && <><span aria-hidden='true'>·</span><span>Updated</span></>}
    </p>
  )
}

/** A line of reading: used in lists. */
export function PubRow({ pub, why, topicNames }: { pub: Pub; why?: string; topicNames?: Record<string, string> }) {
  return (
    <article className='group border-r-line relative grid gap-4 border-t py-6 first:border-t-0 sm:grid-cols-[1fr_11rem] sm:gap-8'>
      <div className='min-w-0'>
        <Meta pub={pub} />
        <h3 className='mt-2 text-xl leading-snug font-semibold tracking-tight text-balance'>
          <Link to={`/read/a/${pub.slug}`} className='hover:underline decoration-1 underline-offset-4 after:absolute after:inset-0'>{pub.title}</Link>
        </h3>
        {(pub.summary || pub.subtitle) && <p className='text-r-muted mt-2 line-clamp-3 max-w-2xl leading-relaxed'>{pub.summary || pub.subtitle}</p>}
        {why && <p className='text-r-accent mt-2 text-xs font-medium'>{why}</p>}
        {topicNames && pub.topics.length > 0 && <p className='text-r-muted mt-2 text-xs'>{pub.topics.map(t => topicNames[t]).filter(Boolean).join(' · ')}</p>}
      </div>
      <Cover pub={pub} ratio='aspect-[16/10] sm:aspect-[4/3]' className='order-first sm:order-none' />
    </article>
  )
}

export function SaveButton({ pubId, compact = false }: { pubId: string; compact?: boolean }) {
  const { isSaved, toggleSave, remote } = useReader()
  const saved = isSaved(pubId)
  return (
    <button type='button' aria-pressed={saved} onClick={() => toggleSave(pubId)} title={saved ? 'Remove from your saved reading' : remote ? 'Save to your library' : 'Save on this device'}
      className={cn('border-r-line hover:bg-r-surface inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors', compact && 'size-10 justify-center px-0')}>
      {saved ? <BookmarkCheck className='size-4' aria-hidden='true' /> : <Bookmark className='size-4' aria-hidden='true' />}
      {!compact && (saved ? 'Saved' : 'Save')}
      {compact && <span className='sr-only'>{saved ? 'Saved' : 'Save'}</span>}
    </button>
  )
}

export function FollowButton({ kind, slug, label }: { kind: 'topic' | 'investigation'; slug: string; label: string }) {
  const { isFollowing, toggleFollow } = useReader()
  const on = isFollowing(kind, slug)
  return (
    <button type='button' aria-pressed={on} aria-label={`${on ? 'Following' : 'Follow'} ${label}`} onClick={() => toggleFollow(kind, slug)}
      className={cn('inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors', on ? 'bg-r-fg text-r-bg border-transparent' : 'border-r-line hover:bg-r-surface')}>
      {on ? <Check className='size-4' aria-hidden='true' /> : <Plus className='size-4' aria-hidden='true' />}
      {on ? 'Following' : 'Follow'}
    </button>
  )
}

export const StatusChip = ({ status }: { status: 'ongoing' | 'paused' | 'concluded' }) => (
  <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium', status === 'ongoing' ? 'border-r-accent text-r-accent' : 'border-r-line text-r-muted')}>
    <span aria-hidden='true' className={cn('size-1.5 rounded-full', status === 'ongoing' ? 'bg-r-accent' : 'bg-r-muted')} />
    {status === 'ongoing' ? 'Ongoing' : status === 'paused' ? 'Paused' : 'Concluded'}
  </span>
)
