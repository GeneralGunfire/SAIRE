import { useEffect, useMemo, useRef, useState } from 'react'

import { Link, useSearchParams } from 'react-router-dom'
import { Clock, Search as SearchIcon, X } from 'lucide-react'

import { btnLine, Empty, inputCls, Meta, useBundle, useMeta } from '@/components/reader/bits'
import { searchPublications, TYPES, type Pub, type SearchHit } from '@/lib/reader/api'
import { suggest } from '@/lib/reader/recommend'
import { cn } from '@/lib/utils'

const HIST = 'saire-reader-searches'
const readHist = (): string[] => { try { return (JSON.parse(localStorage.getItem(HIST) ?? '[]') as string[]).slice(0, 8) } catch { return [] } }

/** The words in a snippet that matched are marked << >> by the database; turn them into highlights without using raw HTML. */
function Snippet({ text }: { text: string }) {
  const parts = text.split(/(<<.*?>>)/g)
  return <>{parts.map((p, i) => (p.startsWith('<<') ? <mark key={i} className='bg-r-accent/20 rounded-sm px-0.5 text-inherit'>{p.slice(2, -2)}</mark> : <span key={i}>{p}</span>))}</>
}

export default function Search() {
  const [sp, setSp] = useSearchParams()
  const q = sp.get('q') ?? ''
  const type = sp.get('type') ?? ''
  const topic = sp.get('topic') ?? ''
  const sort = sp.get('sort') === 'new' ? 'new' : 'relevance'
  useMeta({ title: q ? `“${q}” — Search — SAIRE` : 'Search — SAIRE', description: 'Search everything SAIRE has published.', noindex: true })
  const { bundle } = useBundle()
  const [text, setText] = useState(q)
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  const [hist, setHist] = useState<string[]>(readHist)
  const [focus, setFocus] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }) }

  useEffect(() => { input.current?.focus() }, [])
  useEffect(() => { setText(q) }, [q])

  // search the text on the server a moment after typing stops
  useEffect(() => {
    const t = q.trim()
    if (t.length < 2) { setHits(null); setState('idle'); return }
    let live = true
    setState('busy')
    searchPublications(t).then(h => { if (live) { setHits(h); setState('idle') } }, () => { if (live) { setHits(null); setState('error') } })
    return () => { live = false }
  }, [q])

  const submit = (e?: React.FormEvent, value = text) => {
    e?.preventDefault()
    const t = value.trim()
    const n = new URLSearchParams(sp)
    if (t) n.set('q', t); else n.delete('q')
    setSp(n, { replace: false })
    if (t.length >= 2) { const h = [t, ...readHist().filter(x => x.toLowerCase() !== t.toLowerCase())].slice(0, 8); setHist(h); try { localStorage.setItem(HIST, JSON.stringify(h)) } catch { /* blocked */ } }
    setFocus(false)
  }

  const names = useMemo(() => ({ topics: bundle?.topics ?? [], investigations: bundle?.investigations ?? [] }), [bundle])
  const sugg = useMemo(() => (focus && bundle ? suggest(text, bundle.pubs, names) : []), [focus, text, bundle, names])
  const topicNames = useMemo(() => Object.fromEntries((bundle?.topics ?? []).map(t => [t.slug, t.name])), [bundle])

  const results = useMemo(() => {
    if (!bundle || !hits) return []
    const by = new Map(bundle.pubs.map(p => [p.slug, p]))
    const rows = hits.map(h => ({ pub: by.get(h.slug), hit: h })).filter((r): r is { pub: Pub; hit: SearchHit } => !!r.pub)
    const filtered = rows.filter(r => (!type || r.pub.type === type) && (!topic || r.pub.topics.includes(topic)))
    return sort === 'new' ? filtered.sort((a, b) => b.pub.published_at.localeCompare(a.pub.published_at)) : filtered
  }, [bundle, hits, type, topic, sort])
  // subjects and investigations whose names match are offered too, beside the articles
  const matchedTopics = useMemo(() => (q.trim().length >= 2 ? names.topics.filter(t => `${t.name} ${t.summary ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())) : []), [names, q])
  const matchedInvs = useMemo(() => (q.trim().length >= 2 ? names.investigations.filter(i => `${i.title} ${i.summary ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())) : []), [names, q])
  const relatedSearches = useMemo(() => {
    const c = new Map<string, number>()
    for (const r of results) for (const t of r.pub.tags) c.set(t, (c.get(t) ?? 0) + 1)
    return [...c.entries()].filter(([t]) => t.toLowerCase() !== q.trim().toLowerCase()).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t]) => t)
  }, [results, q])
  const typesPresent = TYPES.filter(t => hits && bundle?.pubs.some(p => p.type === t.value && hits.some(h => h.slug === p.slug)))

  return (
    <div className='mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:py-16'>
      <h1 className='reader-display text-4xl font-bold sm:text-5xl'>Search</h1>
      <p className='text-r-muted mt-3'>Titles, summaries and the full text of everything published.</p>

      <form role='search' onSubmit={submit} className='relative mt-8'>
        <label htmlFor='r-q' className='sr-only'>Search SAIRE</label>
        <SearchIcon className='text-r-muted pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2' aria-hidden='true' />
        <input ref={input} id='r-q' type='search' value={text} autoComplete='off' placeholder='Try “water”, “municipal budget” or an investigation’s name' className={cn(inputCls, 'h-14 pr-24 pl-12 text-lg')}
          aria-expanded={sugg.length > 0} aria-controls='r-sugg' onChange={e => setText(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => window.setTimeout(() => setFocus(false), 150)} />
        {text && <button type='button' aria-label='Clear' onClick={() => { setText(''); set('q', ''); input.current?.focus() }} className='hover:bg-r-surface absolute top-1/2 right-[4.25rem] grid size-8 -translate-y-1/2 place-items-center rounded-md'><X className='size-4' /></button>}
        <button type='submit' className='bg-r-fg text-r-bg absolute top-1/2 right-2.5 h-9 -translate-y-1/2 rounded-md px-3 text-sm font-medium'>Search</button>
        {sugg.length > 0 && (
          <ul id='r-sugg' className='bg-r-bg border-r-line absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-xl border shadow-xl'>
            {sugg.map(s => <li key={s.href}><Link to={s.href} className='hover:bg-r-surface flex items-center justify-between gap-3 px-4 py-3 text-sm'><span className='truncate'>{s.label}</span><span className='text-r-muted shrink-0 text-xs capitalize'>{s.kind === 'topic' ? 'Subject' : s.kind}</span></Link></li>)}
          </ul>
        )}
      </form>

      {q.trim().length < 2 && (
        <div className='mt-10 space-y-10'>
          {hist.length > 0 && (
            <section>
              <div className='flex items-center justify-between'><h2 className='reader-kicker'>Recent searches</h2><button type='button' className='text-r-muted text-xs underline underline-offset-4' onClick={() => { setHist([]); try { localStorage.removeItem(HIST) } catch { /* blocked */ } }}>Clear</button></div>
              <ul className='mt-4 flex flex-wrap gap-2'>{hist.map(h => <li key={h}><button type='button' onClick={() => { setText(h); submit(undefined, h) }} className='border-r-line hover:bg-r-surface inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm'><Clock className='size-3.5' aria-hidden='true' />{h}</button></li>)}</ul>
              <p className='text-r-muted mt-3 text-xs'>Kept on this device only.</p>
            </section>
          )}
          {names.topics.length > 0 && (
            <section>
              <h2 className='reader-kicker'>Or start with a subject</h2>
              <ul className='mt-4 flex flex-wrap gap-2'>{names.topics.map(t => <li key={t.slug}><Link to={`/read/topics/${t.slug}`} className='border-r-line hover:bg-r-surface inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium'>{t.name}</Link></li>)}</ul>
            </section>
          )}
        </div>
      )}

      {q.trim().length >= 2 && (
        <div className='mt-8' aria-live='polite'>
          {state === 'busy' && <p className='text-r-muted text-sm'>Searching…</p>}
          {state === 'error' && <p role='alert' className='text-sm'>Search is not available right now. Please try again in a moment.</p>}
          {hits && state === 'idle' && (
            <>
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <p className='text-r-muted text-sm'>{results.length} {results.length === 1 ? 'result' : 'results'} for “{q}”</p>
                <div className='flex flex-wrap items-center gap-3 text-sm'>
                  {typesPresent.length > 1 && <select aria-label='Kind' value={type} onChange={e => set('type', e.target.value)} className='border-r-line bg-r-bg h-9 rounded-lg border px-2.5'><option value=''>All kinds</option>{typesPresent.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}</select>}
                  {names.topics.some(t => results.some(r => r.pub.topics.includes(t.slug))) && <select aria-label='Subject' value={topic} onChange={e => set('topic', e.target.value)} className='border-r-line bg-r-bg h-9 rounded-lg border px-2.5'><option value=''>All subjects</option>{names.topics.filter(t => hits.some(h => bundle?.pubs.find(p => p.slug === h.slug)?.topics.includes(t.slug))).map(t => <option key={t.slug} value={t.slug}>{t.name}</option>)}</select>}
                  <select aria-label='Order' value={sort} onChange={e => set('sort', e.target.value === 'new' ? 'new' : '')} className='border-r-line bg-r-bg h-9 rounded-lg border px-2.5'><option value='relevance'>Most relevant</option><option value='new'>Newest</option></select>
                </div>
              </div>

              {(matchedTopics.length > 0 || matchedInvs.length > 0) && (
                <ul className='mt-6 flex flex-wrap gap-2'>
                  {matchedTopics.map(t => <li key={t.slug}><Link to={`/read/topics/${t.slug}`} className='border-r-line hover:bg-r-surface inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium'><span className='text-r-accent text-xs'>Subject</span>{t.name}</Link></li>)}
                  {matchedInvs.map(i => <li key={i.slug}><Link to={`/read/investigations/${i.slug}`} className='border-r-line hover:bg-r-surface inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium'><span className='text-r-accent text-xs'>Investigation</span>{i.title}</Link></li>)}
                </ul>
              )}

              {results.length > 0 ? (
                <ol className='mt-4'>
                  {results.map(({ pub, hit }) => (
                    <li key={pub.id} className='border-r-line relative border-t py-6 first:border-t-0'>
                      <Meta pub={pub} />
                      <h2 className='mt-2 text-xl leading-snug font-semibold tracking-tight'><Link to={`/read/a/${pub.slug}`} className='hover:underline after:absolute after:inset-0'>{pub.title}</Link></h2>
                      <p className='text-r-muted mt-2 text-[0.95rem] leading-relaxed'>{hit.snippet ? <Snippet text={hit.snippet} /> : pub.summary}</p>
                      {pub.topics.length > 0 && <p className='text-r-muted mt-2 text-xs'>{pub.topics.map(t => topicNames[t]).filter(Boolean).join(' · ')}</p>}
                    </li>
                  ))}
                </ol>
              ) : (
                <div className='mt-6'><Empty title={`No published work matches “${q}”.`} action={<Link to='/read/topics' className={btnLine}>Browse by subject</Link>}>Check the spelling, try fewer or different words, or remove a filter. Only published work is searched.</Empty></div>
              )}

              {relatedSearches.length > 0 && (
                <section className='mt-10'>
                  <h2 className='reader-kicker'>Related searches</h2>
                  <ul className='mt-3 flex flex-wrap gap-2'>{relatedSearches.map(t => <li key={t}><button type='button' onClick={() => { setText(t); submit(undefined, t) }} className='border-r-line hover:bg-r-surface inline-flex h-9 items-center rounded-full border px-3.5 text-sm'>{t}</button></li>)}</ul>
                </section>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
