import { useMemo } from 'react'

import { Link, useParams } from 'react-router-dom'

import { Empty, FollowButton, Loading, Problem, PubRow, SectionHead, StatusChip, useBundle, useMeta } from '@/components/reader/bits'
import { ShareMenu } from '@/components/reader/share'
import { editorialOrder, relatedTopics } from '@/lib/reader/recommend'

import NotFound from '../NotFound'

export function TopicsIndex() {
  useMeta({ title: 'Subjects — SAIRE', description: 'The subjects SAIRE examines.' })
  const { bundle, loading, error, err, reload } = useBundle()
  return (
    <div className='mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16'>
      <SectionHead kicker='What we examine' title='Subjects'>Each subject gathers the published work and investigations on it. Follow one to hear when something new appears.</SectionHead>
      {loading && <Loading />}
      {error && <Problem err={err} onRetry={reload} />}
      {bundle && (bundle.topics.length === 0 ? <Empty title='No subjects have been set up yet.' /> : (
        <ul className='grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3'>
          {bundle.topics.map(t => (
            <li key={t.slug} className='group relative'>
              {t.image ? <img src={t.image} alt='' loading='lazy' decoding='async' className='aspect-[16/10] w-full rounded-xl object-cover transition-transform duration-500 group-hover:scale-[1.01]' /> : <div className='bg-r-surface aspect-[16/10] rounded-xl' />}
              <h2 className='mt-4 text-xl font-semibold tracking-tight'><Link to={`/read/topics/${t.slug}`} className='hover:underline after:absolute after:inset-0'>{t.name}</Link></h2>
              {t.summary && <p className='text-r-muted mt-1.5 text-[0.95rem] leading-relaxed'>{t.summary}</p>}
              <p className='text-r-muted mt-2 text-xs'>{t.count === 0 ? 'Nothing published yet' : `${t.count} published piece${t.count === 1 ? '' : 's'}`}</p>
            </li>
          ))}
        </ul>
      ))}
    </div>
  )
}

/** A subject: what it is, the investigations under it, then the published work, featured first. */
export function TopicPage() {
  const { slug = '' } = useParams()
  const { bundle, loading, error, err, reload } = useBundle()
  const topic = bundle?.topics.find(t => t.slug === slug)
  useMeta({ title: topic ? `${topic.name} — SAIRE` : 'Subject — SAIRE', description: topic?.summary, image: topic?.image, noindex: !!bundle && !topic })

  const view = useMemo(() => {
    if (!bundle || !topic) return null
    const pubs = bundle.pubs.filter(p => p.topics.includes(slug))
    return { pubs: editorialOrder(pubs), invs: bundle.investigations.filter(i => i.topics.includes(slug) || pubs.some(p => p.investigation === i.slug)), more: relatedTopics(slug, bundle.pubs, bundle.topics) }
  }, [bundle, topic, slug])

  if (loading) return <div className='mx-auto max-w-5xl px-4'><Loading rows={4} /></div>
  if (error) return <div className='mx-auto max-w-5xl px-4'><Problem err={err} onRetry={reload} /></div>
  if (!topic || !view) return <NotFound />
  const names = Object.fromEntries((bundle?.topics ?? []).map(t => [t.slug, t.name]))

  return (
    <>
      <header className='relative isolate overflow-hidden'>
        {topic.image && <img src={topic.image} alt='' className='absolute inset-0 -z-10 h-full w-full object-cover' />}
        <div className={topic.image ? 'bg-gradient-to-t from-black/80 via-black/50 to-black/30 text-white' : 'border-r-line border-b'}>
          <div className='mx-auto max-w-7xl px-4 pt-24 pb-12 sm:px-6 lg:px-8 lg:pt-32 lg:pb-16'>
            <p className={topic.image ? 'text-xs font-semibold tracking-[0.14em] text-white/80 uppercase' : 'reader-kicker'}>Subject</p>
            <h1 className='reader-display mt-3 max-w-3xl text-4xl font-bold sm:text-5xl lg:text-6xl'>{topic.name}</h1>
            {topic.summary && <p className={`mt-5 max-w-2xl text-lg leading-relaxed ${topic.image ? 'text-white/85' : 'text-r-muted'}`}>{topic.summary}</p>}
            <div className='mt-7 flex flex-wrap gap-2 [&_button]:bg-r-bg [&_button]:text-r-fg'>
              <FollowButton kind='topic' slug={topic.slug} label={topic.name} />
              <ShareMenu title={`${topic.name} — SAIRE`} path={`/read/topics/${topic.slug}`} />
            </div>
          </div>
        </div>
      </header>

      <div className='mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8'>
        {topic.intro && (
          <section className='mb-14 max-w-3xl'>
            <h2 className='reader-kicker'>Why it matters</h2>
            <div className='mt-4 space-y-4 text-lg leading-relaxed'>{topic.intro.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}</div>
          </section>
        )}

        {view.invs.length > 0 && (
          <section className='mb-14'>
            <SectionHead kicker='Ongoing work' title={`Investigations on ${topic.name.toLowerCase()}`} />
            <ul className='grid gap-6 md:grid-cols-2'>
              {view.invs.map(i => (
                <li key={i.slug} className='border-r-line hover:bg-r-surface relative rounded-xl border p-5 transition-colors'>
                  <StatusChip status={i.status} />
                  <h3 className='mt-3 text-lg font-semibold tracking-tight'><Link to={`/read/investigations/${i.slug}`} className='hover:underline after:absolute after:inset-0'>{i.title}</Link></h3>
                  {i.summary && <p className='text-r-muted mt-1.5 line-clamp-2 text-sm'>{i.summary}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <SectionHead kicker='Published work' title={view.pubs.length ? `Everything on ${topic.name.toLowerCase()}` : 'Published work'} />
          <div className='max-w-4xl'>
            {view.pubs.length ? view.pubs.map(p => <PubRow key={p.id} pub={p} topicNames={names} />) : (
              <Empty title='Nothing has been published on this subject yet.' action={<Link to='/read/latest' className='underline underline-offset-4'>See the latest publications</Link>}>
                You can still follow it, and it will appear in your library when the first piece is published.
              </Empty>
            )}
          </div>
        </section>

        {view.more.length > 0 && (
          <section className='mt-14'>
            <h2 className='reader-kicker'>Often covered alongside</h2>
            <ul className='mt-4 flex flex-wrap gap-2'>{view.more.slice(0, 6).map(t => <li key={t.slug}><Link to={`/read/topics/${t.slug}`} className='border-r-line hover:bg-r-surface inline-flex h-9 items-center rounded-full border px-4 text-sm font-medium'>{t.name}</Link></li>)}</ul>
          </section>
        )}
      </div>
    </>
  )
}
