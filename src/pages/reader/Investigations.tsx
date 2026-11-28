import { useMemo } from 'react'

import { Link, useParams } from 'react-router-dom'

import { Empty, FollowButton, Loading, Problem, PubRow, SectionHead, StatusChip, useBundle, useMeta } from '@/components/reader/bits'
import { ShareMenu } from '@/components/reader/share'
import { fmtDate, fmtShort, getInvestigation, imageUrl, type TimelineEntry } from '@/lib/reader/api'
import { useAsync } from '@/lib/use-async'

import NotFound from '../NotFound'

export function InvestigationsIndex() {
  useMeta({ title: 'Investigations — SAIRE', description: 'Ongoing bodies of work from SAIRE, with every development in one place.' })
  const { bundle, loading, error, err, reload } = useBundle()
  return (
    <div className='mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16'>
      <SectionHead kicker='Ongoing work' title='Investigations'>An investigation can run for months and produce several pieces. Each page here follows one from the first question to the latest development.</SectionHead>
      {loading && <Loading />}
      {error && <Problem err={err} onRetry={reload} />}
      {bundle && (bundle.investigations.length === 0 ? <Empty title='No investigations are public yet.'>When SAIRE opens an investigation to readers it will appear here, with its published work and a timeline.</Empty> : (
        <ul className='grid gap-x-10 gap-y-12 md:grid-cols-2 lg:grid-cols-3'>
          {bundle.investigations.map(i => (
            <li key={i.slug} className='group relative'>
              {i.image && <img src={imageUrl({ kind: 'stock', ref: i.image }) ?? ''} alt='' loading='lazy' decoding='async' className='bg-r-surface mb-4 aspect-[16/10] w-full rounded-xl object-cover' />}
              <StatusChip status={i.status} />
              <h2 className='mt-3 text-xl leading-snug font-semibold tracking-tight text-balance'><Link to={`/read/investigations/${i.slug}`} className='hover:underline after:absolute after:inset-0'>{i.title}</Link></h2>
              {i.summary && <p className='text-r-muted mt-2 line-clamp-3 leading-relaxed'>{i.summary}</p>}
              <p className='text-r-muted mt-3 text-xs'>{i.count} published piece{i.count === 1 ? '' : 's'}{i.latest ? ` · latest ${fmtShort(i.latest)}` : ''}</p>
            </li>
          ))}
        </ul>
      ))}
    </div>
  )
}

type Event = { at: string; title: string; note?: string; href?: string }

export function InvestigationPage() {
  const { slug = '' } = useParams()
  const { bundle, loading: l1, error: e1, err, reload } = useBundle()
  const inv = useAsync(() => getInvestigation(slug), [slug])
  const data = inv.data
  useMeta({ title: data ? `${data.title} — SAIRE` : 'Investigation — SAIRE', description: data?.summary, image: data?.image, noindex: !inv.loading && !data })

  const view = useMemo(() => {
    if (!bundle || !data) return null
    const pubs = bundle.pubs.filter(p => p.investigation === slug).sort((a, b) => b.published_at.localeCompare(a.published_at))
    const events: Event[] = [
      ...(data.timeline ?? []).filter((t: TimelineEntry) => t && t.title).map((t: TimelineEntry) => ({ at: t.date, title: t.title, note: t.note })),
      ...pubs.map(p => ({ at: p.published_at, title: `Published: ${p.title}`, href: `/read/a/${p.slug}` })),
    ].sort((a, b) => b.at.localeCompare(a.at))
    return { pubs, events, topics: bundle.topics.filter(t => data.topics.includes(t.slug) || pubs.some(p => p.topics.includes(t.slug))), names: Object.fromEntries(bundle.topics.map(t => [t.slug, t.name])) }
  }, [bundle, data, slug])

  if (l1 || inv.loading) return <div className='mx-auto max-w-5xl px-4'><Loading rows={4} /></div>
  if (e1 || inv.error) return <div className='mx-auto max-w-5xl px-4'><Problem err={err ?? inv.err} onRetry={() => { reload(); inv.reload() }} /></div>
  if (!data || !view) return <NotFound />
  const img = imageUrl(data.image ? { kind: 'stock', ref: data.image } : null)

  return (
    <div className='mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16'>
      <header className='grid gap-10 lg:grid-cols-12'>
        <div className='lg:col-span-7'>
          <p className='reader-kicker'>Investigation</p>
          <h1 className='reader-display mt-4 text-4xl font-bold sm:text-5xl'>{data.title}</h1>
          <div className='mt-5 flex flex-wrap items-center gap-3'><StatusChip status={data.status} /><span className='text-r-muted text-sm'>Last updated {fmtDate(view.pubs[0]?.updated_at ?? data.updated_at)}</span></div>
          {data.summary && <p className='mt-6 max-w-2xl text-xl leading-relaxed'>{data.summary}</p>}
          <div className='mt-7 flex flex-wrap gap-2'><FollowButton kind='investigation' slug={data.slug} label={data.title} /><ShareMenu title={`${data.title} — SAIRE`} path={`/read/investigations/${data.slug}`} text={data.summary} /></div>
        </div>
        {img && <div className='lg:col-span-5'><img src={img} alt='' className='bg-r-surface aspect-[4/3] w-full rounded-2xl object-cover' /></div>}
      </header>

      <div className='mt-16 grid gap-14 lg:grid-cols-12'>
        <div className='space-y-14 lg:col-span-7'>
          {data.background && (
            <section aria-labelledby='i-bg'>
              <h2 id='i-bg' className='reader-kicker'>Background</h2>
              <div className='mt-4 space-y-4 text-[1.05rem] leading-[1.75]'>{data.background.split(/\n{2,}/).map((p, i) => <p key={i} className='whitespace-pre-line'>{p}</p>)}</div>
            </section>
          )}
          <section aria-labelledby='i-pubs'>
            <h2 id='i-pubs' className='reader-kicker border-r-line border-b pb-3'>Published work ({view.pubs.length})</h2>
            {view.pubs.length ? view.pubs.map(p => <PubRow key={p.id} pub={p} topicNames={view.names} />) : <p className='text-r-muted mt-5 text-sm'>Nothing from this investigation has been published yet. Follow it to see the first piece in your library.</p>}
          </section>
        </div>
        <aside className='space-y-10 lg:col-span-5'>
          <section aria-labelledby='i-tl'>
            <h2 id='i-tl' className='reader-kicker border-r-line border-b pb-3'>Timeline</h2>
            {view.events.length === 0 ? <p className='text-r-muted mt-5 text-sm'>No developments have been recorded yet.</p> : (
              <ol className='border-r-line mt-6 space-y-6 border-l pl-6'>
                {view.events.map((e, i) => (
                  <li key={i} className='relative'>
                    <span aria-hidden='true' className='bg-r-accent absolute top-1.5 -left-[1.9rem] size-2.5 rounded-full' />
                    <time className='text-r-muted text-xs font-medium' dateTime={e.at}>{/^\d{4}-\d{2}-\d{2}/.test(e.at) ? fmtDate(e.at) : e.at}</time>
                    <p className='mt-1 font-semibold tracking-tight'>{e.href ? <Link to={e.href} className='hover:underline'>{e.title}</Link> : e.title}</p>
                    {e.note && <p className='text-r-muted mt-1 text-sm leading-relaxed'>{e.note}</p>}
                  </li>
                ))}
              </ol>
            )}
          </section>
          {view.topics.length > 0 && (
            <section aria-labelledby='i-tp'>
              <h2 id='i-tp' className='reader-kicker'>Related subjects</h2>
              <ul className='mt-4 flex flex-wrap gap-2'>{view.topics.map(t => <li key={t.slug}><Link to={`/read/topics/${t.slug}`} className='border-r-line hover:bg-r-surface inline-flex h-9 items-center rounded-full border px-4 text-sm font-medium'>{t.name}</Link></li>)}</ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}
