import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { Link, useParams } from 'react-router-dom'
import { Flag, Headphones, Pause, Play, Square } from 'lucide-react'

import { DocView } from '@/components/reader/doc-view'
import { FeedbackDialog } from '@/components/reader/feedback'
import { btnLine, Cover, FollowButton, Loading, Problem, PubRow, SaveButton, SectionHead, StatusChip, useBundle, useMeta } from '@/components/reader/bits'
import { ShareMenu } from '@/components/reader/share'
import { StoryView } from '@/components/reader/story-view'
import { docToText } from '@/lib/notes/doc'
import { fmtDate, getPublication, imageUrl, readingMinutes, typeLabel, type PubFull } from '@/lib/reader/api'
import { useReader } from '@/lib/reader/library'
import { numberRefs, outline, safeHref } from '@/lib/reader/outline'
import { related } from '@/lib/reader/recommend'
import { useAsync } from '@/lib/use-async'
import { cn } from '@/lib/utils'

import NotFound from '../NotFound'

/* ---------- read aloud, using the browser's own voice (nothing is sent anywhere) ---------- */

function chunkText(text: string): string[] {
  const out: string[] = []
  for (const para of text.split(/\n+/)) {
    let cur = ''
    for (const s of para.match(/[^.!?]+[.!?]*\s*/g) ?? [para]) {
      if ((cur + s).length > 220 && cur) { out.push(cur); cur = s } else cur += s
    }
    if (cur.trim()) out.push(cur)
  }
  return out
}

function useSpeech(text: string) {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window
  const [state, setState] = useState<'idle' | 'playing' | 'paused'>('idle')
  const run = useRef(0)
  const stop = useCallback(() => { run.current++; if (supported) window.speechSynthesis.cancel(); setState('idle') }, [supported])
  const play = useCallback(() => {
    if (!supported) return
    window.speechSynthesis.cancel()
    const my = ++run.current
    const parts = chunkText(text)
    let i = 0
    const next = () => {
      if (my !== run.current) return
      if (i >= parts.length) { setState('idle'); return }
      const u = new SpeechSynthesisUtterance(parts[i++])
      u.lang = 'en-ZA'
      u.onend = next
      u.onerror = () => { if (my === run.current) setState('idle') }
      window.speechSynthesis.speak(u)
    }
    setState('playing')
    next()
  }, [supported, text])
  const toggle = useCallback(() => {
    if (!supported) return
    if (state === 'playing') { window.speechSynthesis.pause(); setState('paused') } else if (state === 'paused') { window.speechSynthesis.resume(); setState('playing') } else play()
  }, [supported, state, play])
  useEffect(() => stop, [stop, text])
  return { supported, state, toggle, stop }
}

/* ---------- the page ---------- */

export default function Article() {
  const { slug = '' } = useParams()
  const q = useAsync(() => getPublication(slug), [slug])
  const { bundle } = useBundle()
  const { prefs, recordProgress, lib } = useReader()
  const data = q.data
  const pub = data && data.state === 'published' ? data : null
  const listed = bundle?.pubs.find(p => p.slug === slug)
  const [feedback, setFeedback] = useState<'closed' | 'open'>('closed')
  const [progress, setProgress] = useState(0)
  const [active, setActive] = useState('')
  const body = useRef<HTMLDivElement>(null)
  const lastSaved = useRef(0)

  const cover = pub ? imageUrl(pub.cover) : null
  useMeta({
    title: pub ? `${pub.title} — SAIRE` : data?.state === 'retracted' ? `Withdrawn: ${data.title} — SAIRE` : 'SAIRE',
    description: pub?.summary || pub?.subtitle || null, image: cover, type: 'article', noindex: !q.loading && !pub,
  })

  const headings = useMemo(() => (pub?.format === 'document' ? outline(pub.content) : []), [pub])
  const refs = useMemo(() => (pub?.format === 'document' ? numberRefs(pub.content, pub.refs) : { numbers: new Map<string, number>(), cited: [], other: [] }), [pub])
  const text = useMemo(() => (pub?.format === 'document' ? docToText(pub.content) : ''), [pub])
  const speech = useSpeech(text)
  const names = useMemo(() => ({ topics: bundle?.topics ?? [], investigations: bundle?.investigations ?? [] }), [bundle])
  const more = useMemo(() => (listed && bundle ? related(listed, bundle.pubs, names, 4) : []), [listed, bundle, names])
  const inv = pub?.investigation ? bundle?.investigations.find(i => i.slug === pub.investigation) : undefined
  const topicList = (bundle?.topics ?? []).filter(t => pub?.topics.includes(t.slug))
  const resume = pub ? lib.history.find(h => h.pubId === pub.id && h.progress >= 0.05 && h.progress < 0.95) : undefined

  // how far through the piece the reader is, from where its text sits on screen
  useEffect(() => {
    if (!pub || pub.format !== 'document') return
    let raf = 0
    const measure = () => {
      raf = 0
      const el = body.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const p = Math.max(0, Math.min(1, (window.innerHeight * 0.6 - r.top) / Math.max(1, r.height)))
      setProgress(p)
      if (p > 0.02 && Date.now() - lastSaved.current > 3000) { lastSaved.current = Date.now(); recordProgress(pub.id, p) }
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(measure) }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    measure()
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (raf) cancelAnimationFrame(raf) }
  }, [pub, recordProgress])
  // opening a piece counts as having started it
  useEffect(() => { if (pub) recordProgress(pub.id, 0.01) }, [pub?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const storyProgress = useCallback((p: number) => { setProgress(p); if (pub && Date.now() - lastSaved.current > 3000) { lastSaved.current = Date.now(); recordProgress(pub.id, Math.max(0.02, p)) } }, [pub, recordProgress])

  // which heading is in view, for the contents list
  useEffect(() => {
    if (!headings.length) return
    const els = headings.map(h => document.getElementById(h.id)).filter((e): e is HTMLElement => !!e)
    const io = new IntersectionObserver(es => { const v = es.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setActive(v.target.id) }, { rootMargin: '-15% 0px -70% 0px' })
    els.forEach(e => io.observe(e))
    return () => io.disconnect()
  }, [headings])
  // a link to a section opens at that section
  useEffect(() => { if (pub && window.location.hash) window.setTimeout(() => document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView(), 60) }, [pub?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (q.loading) return <div className='mx-auto max-w-3xl px-4'><Loading rows={6} /></div>
  if (q.error) return <div className='mx-auto max-w-3xl px-4'><Problem err={q.err} onRetry={q.reload} /></div>
  if (!data) return <NotFound />
  if (data.state === 'retracted') {
    return (
      <div className='mx-auto max-w-2xl px-4 py-20'>
        <p className='reader-kicker'>Withdrawn</p>
        <h1 className='reader-display mt-4 text-3xl font-bold sm:text-4xl'>{data.title}</h1>
        <p className='text-r-muted mt-4 text-sm'>Originally published {fmtDate(data.published_at)}. Withdrawn {fmtDate(data.updated_at)}.</p>
        <div className='border-r-line mt-8 rounded-xl border p-6'><h2 className='font-semibold'>Why it was withdrawn</h2><p className='mt-2 leading-relaxed'>{data.note || 'SAIRE has withdrawn this piece. The full text is no longer available.'}</p></div>
        <div className='mt-8 flex gap-3'><Link to='/read/latest' className={btnLine}>See other publications</Link><button type='button' className={btnLine} onClick={() => setFeedback('open')}>Contact the team</button></div>
        <FeedbackDialog open={feedback === 'open'} onClose={() => setFeedback('closed')} slug={data.slug} title={data.title} initialKind='question' />
      </div>
    )
  }
  const p = pub as PubFull
  const story = p.format === 'story'
  const portrait = story && p.design?.size === 'A4'
  const path = `/read/a/${p.slug}`
  const mins = readingMinutes(p.words)

  return (
    <>
      {prefs.progress && <div className='r-noprint fixed inset-x-0 top-0 z-50 h-[3px]' role='progressbar' aria-label='Reading progress' aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}><div className='bg-r-accent h-full transition-[width] duration-150 motion-reduce:transition-none' style={{ width: `${progress * 100}%` }} /></div>}

      <article aria-labelledby='r-title' lang='en-ZA'>
        <header className='mx-auto max-w-3xl px-4 pt-12 pb-8 sm:px-6 lg:pt-16'>
          <p className='flex flex-wrap items-center gap-x-3 gap-y-1'>
            <span className='reader-kicker'>{typeLabel(p.type)}</span>
            {topicList.map(t => <Link key={t.slug} to={`/read/topics/${t.slug}`} className='text-r-muted hover:text-r-fg text-xs font-medium underline-offset-4 hover:underline'>{t.name}</Link>)}
          </p>
          <h1 id='r-title' className='reader-display mt-4 text-4xl font-bold sm:text-5xl lg:text-[3.4rem]'>{p.title}</h1>
          {p.subtitle && <p className='text-r-muted mt-5 text-xl leading-snug text-balance sm:text-2xl'>{p.subtitle}</p>}
          {p.summary && <p className='mt-6 text-lg leading-relaxed'>{p.summary}</p>}
          <div className='border-r-line mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-y py-4 text-sm'>
            <p><span className='text-r-muted'>By</span> <strong className='font-semibold'>{p.byline}</strong></p>
            <p className='text-r-muted'><time dateTime={p.published_at}>{fmtDate(p.published_at)}</time>{p.updates.length > 0 && <> · Updated <time dateTime={p.updated_at}>{fmtDate(p.updated_at)}</time></>}</p>
            <p className='text-r-muted'>{story ? `${p.pages?.length ?? 0} pages` : `${mins} min read`}</p>
          </div>
          <div className='r-noprint mt-5 flex flex-wrap items-center gap-2'>
            <SaveButton pubId={p.id} />
            <ShareMenu title={p.title} path={path} text={p.summary} />
            {!story && speech.supported && (
              <span className='inline-flex gap-1.5'>
                <button type='button' onClick={speech.toggle} aria-pressed={speech.state === 'playing'} className='border-r-line hover:bg-r-surface inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium'>
                  {speech.state === 'playing' ? <Pause className='size-4' aria-hidden='true' /> : speech.state === 'paused' ? <Play className='size-4' aria-hidden='true' /> : <Headphones className='size-4' aria-hidden='true' />}
                  {speech.state === 'playing' ? 'Pause' : speech.state === 'paused' ? 'Resume' : 'Listen'}
                </button>
                {speech.state !== 'idle' && <button type='button' aria-label='Stop listening' onClick={speech.stop} className='border-r-line hover:bg-r-surface grid size-10 place-items-center rounded-lg border'><Square className='size-3.5' /></button>}
              </span>
            )}
            <button type='button' onClick={() => setFeedback('open')} className='text-r-muted hover:text-r-fg ml-auto inline-flex h-10 items-center gap-2 px-2 text-sm font-medium'><Flag className='size-4' aria-hidden='true' /> Report a problem</button>
          </div>
          {resume && <button type='button' onClick={() => { const el = body.current; if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + el.offsetHeight * resume.progress - window.innerHeight * 0.3, behavior: 'smooth' }) }} className='bg-r-surface hover:opacity-80 mt-5 rounded-lg px-4 py-2.5 text-sm font-medium'>Continue where you left off ({Math.round(resume.progress * 100)}%)</button>}
        </header>

        {p.updates.length > 0 && (
          <aside aria-labelledby='r-upd' className='mx-auto mb-10 max-w-3xl px-4 sm:px-6'>
            <div className='border-r-accent bg-r-surface rounded-xl border-l-4 p-5'>
              <h2 id='r-upd' className='text-sm font-semibold'>Updates and corrections</h2>
              <ul className='mt-3 space-y-2 text-sm leading-relaxed'>{[...p.updates].reverse().map((u, i) => <li key={i}><time className='text-r-muted font-medium' dateTime={u.at}>{fmtDate(u.at)}</time>: {u.note}</li>)}</ul>
            </div>
          </aside>
        )}

        {story ? (
          <div className={cn('mx-auto px-4 sm:px-6', portrait ? 'max-w-3xl' : 'max-w-5xl')}>
            <StoryView pub={p} onProgress={storyProgress} />
          </div>
        ) : (
          <>
            {cover && <div className='mx-auto mb-12 max-w-5xl px-4 sm:px-6'><Cover pub={p} eager ratio='aspect-[16/8]' /></div>}
            <div className='mx-auto px-4 sm:px-6 xl:grid xl:max-w-[88rem] xl:grid-cols-[15rem_minmax(0,1fr)_15rem] xl:gap-10'>
              <aside className='r-noprint hidden xl:block'>
                {headings.length >= 3 && (
                  <nav aria-label='In this article' className='sticky top-24 max-h-[calc(100dvh-8rem)] overflow-y-auto pr-2 text-sm'>
                    <p className='reader-kicker mb-3'>In this article</p>
                    <ol className='border-r-line space-y-0.5 border-l'>
                      {headings.map(h => (
                        <li key={h.id}><a href={`#${h.id}`} aria-current={active === h.id ? 'location' : undefined} className={cn('-ml-px block border-l py-1.5 leading-snug transition-colors', h.level > 2 ? 'pl-7' : 'pl-4', active === h.id ? 'border-r-accent text-r-fg font-medium' : 'text-r-muted hover:text-r-fg border-transparent')}>{h.text}</a></li>
                      ))}
                    </ol>
                  </nav>
                )}
              </aside>
              <div className='min-w-0'>
                {headings.length >= 3 && (
                  <details className='border-r-line r-noprint mx-auto mb-8 rounded-xl border p-4 xl:hidden' style={{ maxWidth: 'var(--r-measure)' }}>
                    <summary className='cursor-pointer text-sm font-semibold'>In this article</summary>
                    <ol className='mt-3 space-y-2 text-sm'>{headings.map(h => <li key={h.id} className={h.level > 2 ? 'pl-4' : ''}><a href={`#${h.id}`} className='underline-offset-4 hover:underline'>{h.text}</a></li>)}</ol>
                  </details>
                )}
                <div ref={body} className='mx-auto' style={{ maxWidth: 'var(--r-measure)' }}>
                  {p.content && <DocView doc={p.content} headings={headings} numbers={refs.numbers} hyphens={prefs.hyphens} />}
                </div>

                {(refs.cited.length > 0 || refs.other.length > 0) && (
                  <section id='references' aria-labelledby='r-refs' className='border-r-line mx-auto mt-16 border-t pt-8' style={{ maxWidth: 'var(--r-measure)' }}>
                    <h2 id='r-refs' className='text-xl font-semibold tracking-tight'>Sources</h2>
                    {refs.cited.length > 0 && (
                      <ol className='mt-5 space-y-4 text-[0.92rem] leading-relaxed'>
                        {refs.cited.map((r, i) => <li key={r.id} id={`ref-${i + 1}`} className='target:bg-r-surface grid grid-cols-[2rem_1fr] scroll-mt-24 rounded-md'><span className='text-r-muted tabular-nums'>[{i + 1}]</span><RefLine r={r} /></li>)}
                      </ol>
                    )}
                    {refs.other.length > 0 && (
                      <>
                        <h3 className='text-r-muted mt-8 text-xs font-semibold tracking-[0.14em] uppercase'>Also consulted</h3>
                        <ul className='mt-3 space-y-3 text-[0.92rem] leading-relaxed'>{refs.other.map(r => <li key={r.id}><RefLine r={r} /></li>)}</ul>
                      </>
                    )}
                  </section>
                )}
              </div>
              <div className='hidden xl:block' />
            </div>
          </>
        )}

        <footer className='mx-auto mt-16 max-w-3xl px-4 sm:px-6'>
          <div className='border-r-line border-t pt-8'>
            <div className='flex flex-wrap items-center justify-between gap-4'>
              <p className='text-r-muted text-sm'>Published {fmtDate(p.published_at)} by {p.byline}.{p.updates.length > 0 ? ` Last updated ${fmtDate(p.updated_at)}.` : ''}</p>
              <div className='r-noprint flex gap-2'><SaveButton pubId={p.id} /><ShareMenu title={p.title} path={path} text={p.summary} /></div>
            </div>
            {(topicList.length > 0 || inv) && (
              <div className='r-noprint mt-8 grid gap-4 sm:grid-cols-2'>
                {inv && (
                  <div className='border-r-line rounded-xl border p-5'>
                    <p className='reader-kicker'>Part of an investigation</p>
                    <p className='mt-2 flex items-center gap-2 font-semibold tracking-tight'><Link to={`/read/investigations/${inv.slug}`} className='hover:underline'>{inv.title}</Link></p>
                    <div className='mt-2'><StatusChip status={inv.status} /></div>
                    <div className='mt-4'><FollowButton kind='investigation' slug={inv.slug} label={inv.title} /></div>
                  </div>
                )}
                {topicList.length > 0 && (
                  <div className='border-r-line rounded-xl border p-5'>
                    <p className='reader-kicker'>Follow the subject</p>
                    <ul className='mt-3 space-y-2'>{topicList.slice(0, 3).map(t => <li key={t.slug} className='flex items-center justify-between gap-3 text-sm'><Link to={`/read/topics/${t.slug}`} className='font-medium hover:underline'>{t.name}</Link><FollowButton kind='topic' slug={t.slug} label={t.name} /></li>)}</ul>
                  </div>
                )}
              </div>
            )}
            <div className='bg-r-surface r-noprint mt-8 flex flex-wrap items-center justify-between gap-4 rounded-xl p-5'>
              <div><p className='font-semibold'>Spotted a mistake, or want to ask something?</p><p className='text-r-muted mt-1 text-sm'>Corrections are checked by an editor and noted on the piece.</p></div>
              <button type='button' className={btnLine} onClick={() => setFeedback('open')}>Tell the research team</button>
            </div>
          </div>
        </footer>
      </article>

      {more.length > 0 && (
        <section aria-labelledby='r-more' className='r-noprint mx-auto mt-20 max-w-4xl px-4 sm:px-6'>
          <SectionHead kicker='Keep reading' title='Related work' />
          <div>{more.map(w => <PubRow key={w.pub.id} pub={w.pub} why={w.reason} topicNames={Object.fromEntries((bundle?.topics ?? []).map(t => [t.slug, t.name]))} />)}</div>
        </section>
      )}
      <FeedbackDialog open={feedback === 'open'} onClose={() => setFeedback('closed')} slug={p.slug} title={p.title} />
    </>
  )
}

function RefLine({ r }: { r: { title: string | null; publisher: string | null; url: string | null; date: string | null } }) {
  const href = safeHref(r.url)
  return (
    <span>
      <span className='font-medium'>{r.title || r.publisher || 'Source'}</span>
      {r.title && r.publisher ? `. ${r.publisher}` : ''}{r.date ? `, ${r.date}` : ''}.{' '}
      {href && <a href={href} target='_blank' rel='noopener noreferrer nofollow' className='text-r-accent break-all underline underline-offset-3'>{href.replace(/^https?:\/\//, '').slice(0, 70)}</a>}
    </span>
  )
}
