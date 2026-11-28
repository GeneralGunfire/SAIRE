import { useMemo } from 'react'

import { Link } from 'react-router-dom'
import { ArrowRight, ShieldCheck } from 'lucide-react'

import { btnLine, btnSolid, Cover, Empty, Loading, Meta, Problem, PubRow, SectionHead, StatusChip, useBundle, useMeta } from '@/components/reader/bits'
import { useViewer } from '@/lib/auth/auth'
import { fmtShort, imageUrl, readingMinutes, type Pub } from '@/lib/reader/api'
import { useReader } from '@/lib/reader/library'
import { editorialOrder, forYou } from '@/lib/reader/recommend'

const FRAMES = [
  { src: '/images/society.webp', alt: 'A crowd of South Africans gathered together, photographed in black and white', cls: 'h-44 sm:h-56 lg:h-72', pos: '50% 40%' },
  { src: '/images/urban.webp', alt: 'The Johannesburg skyline at golden hour', cls: 'h-60 sm:h-72 lg:h-96', pos: '35% 55%' },
  { src: '/images/infrastructure.webp', alt: 'The painted Orlando cooling towers in Soweto', cls: 'hidden h-52 sm:block sm:h-64 lg:h-80', pos: '50% 45%' },
]

export default function Home() {
  useMeta({ title: 'SAIRE — Research and investigation on how South Africa works', description: 'Independent, evidence-led research into public institutions, public money, public services and infrastructure in South Africa.' })
  const { bundle, loading, error, err, reload } = useBundle()
  const { lib } = useReader()
  const viewer = useViewer()

  const view = useMemo(() => {
    if (!bundle) return null
    const names = { topics: bundle.topics, investigations: bundle.investigations }
    const ordered = editorialOrder(bundle.pubs)
    const lead = ordered[0]
    const side = ordered.slice(1, 4)
    const shown = new Set([lead?.id, ...side.map(p => p.id)])
    const latest = [...bundle.pubs].filter(p => !shown.has(p.id)).sort((a, b) => b.published_at.localeCompare(a.published_at)).slice(0, 6)
    const resume = lib.history.filter(h => h.progress >= 0.03 && h.progress < 0.95).map(h => ({ h, pub: bundle.pubs.find(p => p.id === h.pubId) })).filter((x): x is { h: typeof x.h; pub: Pub } => !!x.pub).slice(0, 3)
    const picks = forYou(bundle.pubs, {
      followedTopics: lib.follows.filter(f => f.kind === 'topic').map(f => f.slug), followedInvestigations: lib.follows.filter(f => f.kind === 'investigation').map(f => f.slug),
      savedIds: lib.saves.map(s => s.pubId), readIds: lib.history.map(h => h.pubId), finishedIds: lib.history.filter(h => h.progress >= 0.9).map(h => h.pubId), personalise: lib.settings.personalise,
    }, names, 3)
    return { lead, side, latest, resume, picks }
  }, [bundle, lib])

  const topicNames = useMemo(() => Object.fromEntries((bundle?.topics ?? []).map(t => [t.slug, t.name])), [bundle])
  const empty = !!bundle && bundle.pubs.length === 0

  return (
    <>
      {/* masthead: the same photographs and voice as the SAIRE site, set as the front page of a publication */}
      <section aria-labelledby='r-hero' className='border-r-line border-b'>
        <div className='mx-auto grid max-w-7xl items-end gap-10 px-4 pt-12 pb-14 sm:px-6 md:grid-cols-12 md:pt-16 lg:px-8 lg:pb-20'>
          <div className='md:col-span-6'>
            <p className='reader-kicker'>Research & examination</p>
            <h1 id='r-hero' className='reader-display mt-5 text-[2.5rem] font-bold sm:text-5xl lg:text-6xl'>Understanding South Africa beyond the headlines.</h1>
            <p className='text-r-muted mt-6 max-w-xl text-lg leading-relaxed'>Careful, evidence-led research into public institutions, public money, public services and the infrastructure everyone depends on. Every piece shows its sources and what it cannot say.</p>
            <div className='mt-8 flex flex-wrap gap-3'>
              <Link to='/read/latest' className={btnSolid}>Start reading <ArrowRight className='size-4' aria-hidden='true' /></Link>
              <Link to='/read/topics' className={btnLine}>Browse by subject</Link>
            </div>
          </div>
          <div className='grid grid-cols-[1fr_1.15fr] items-end gap-3 sm:gap-4 md:col-span-6 lg:grid-cols-[1fr_1.2fr_0.9fr]' aria-hidden={false}>
            {FRAMES.map((f, i) => <img key={f.src} src={f.src} alt={f.alt} loading={i < 2 ? 'eager' : 'lazy'} decoding='async' style={{ objectPosition: f.pos }} className={`bg-r-surface w-full rounded-xl object-cover ${f.cls}`} />)}
          </div>
        </div>
      </section>

      <div className='mx-auto max-w-7xl px-4 sm:px-6 lg:px-8'>
        {loading && <Loading rows={5} />}
        {error && <Problem err={err} onRetry={reload} />}

        {empty && (
          <section className='py-16'>
            <Empty title='Nothing has been published yet.'>
              SAIRE’s first pieces are still being researched and checked. Each is reviewed by an editor who did not write it before it appears here, so nothing is rushed out. Until then, you can see the subjects we examine and how we work.
            </Empty>
          </section>
        )}

        {view?.lead && (
          <section aria-labelledby='r-lead' className='py-14 lg:py-20'>
            <h2 id='r-lead' className='sr-only'>Lead story and highlights</h2>
            <div className='grid gap-10 lg:grid-cols-12 lg:gap-14'>
              <article className='group relative lg:col-span-7'>
                <Link to={`/read/a/${view.lead.slug}`} className='block' aria-label={view.lead.title}>
                  <Cover pub={view.lead} eager ratio={view.lead.size === 'A4' ? 'aspect-[4/3]' : 'aspect-[16/10]'} className='transition-transform duration-500 group-hover:scale-[1.01]' />
                </Link>
                <Meta pub={view.lead} className='mt-5' />
                <h3 className='reader-display mt-3 text-3xl font-bold sm:text-4xl'><Link to={`/read/a/${view.lead.slug}`} className='hover:underline decoration-1 underline-offset-4'>{view.lead.title}</Link></h3>
                {(view.lead.summary || view.lead.subtitle) && <p className='text-r-muted mt-4 max-w-2xl text-lg leading-relaxed'>{view.lead.summary || view.lead.subtitle}</p>}
                <p className='text-r-muted mt-4 text-sm'>By {view.lead.byline}</p>
              </article>
              <div className='lg:col-span-5'>
                {view.side.length > 0 && <p className='reader-kicker border-r-line border-b pb-3'>Also in focus</p>}
                <ul>
                  {view.side.map(p => (
                    <li key={p.id} className='border-r-line group relative border-b py-5 last:border-b-0'>
                      <Meta pub={p} />
                      <h3 className='mt-2 text-xl leading-snug font-semibold tracking-tight text-balance'><Link to={`/read/a/${p.slug}`} className='hover:underline decoration-1 underline-offset-4 after:absolute after:inset-0'>{p.title}</Link></h3>
                      {p.summary && <p className='text-r-muted mt-2 line-clamp-2 text-[0.95rem] leading-relaxed'>{p.summary}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        )}

        {view && view.resume.length > 0 && (
          <section aria-labelledby='r-resume' className='border-r-line border-t py-12'>
            <SectionHead kicker='Pick up where you left off' title='Continue reading' />
            <ul className='grid gap-6 md:grid-cols-3'>
              {view.resume.map(({ h, pub }) => (
                <li key={pub.id} className='relative'>
                  <Meta pub={pub} />
                  <p className='mt-2 font-semibold tracking-tight text-balance'><Link to={`/read/a/${pub.slug}`} className='hover:underline after:absolute after:inset-0'>{pub.title}</Link></p>
                  <div className='bg-r-line mt-3 h-1 overflow-hidden rounded-full' role='progressbar' aria-label='Read so far' aria-valuenow={Math.round(h.progress * 100)} aria-valuemin={0} aria-valuemax={100}><div className='bg-r-accent h-full' style={{ width: `${Math.round(h.progress * 100)}%` }} /></div>
                  <p className='text-r-muted mt-1.5 text-xs'>{Math.round(h.progress * 100)}% read · {readingMinutes(Math.round(pub.words * (1 - h.progress)))} min left</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {view && view.picks.length > 0 && (
          <section aria-labelledby='r-picks' className='border-r-line border-t py-12'>
            <SectionHead kicker={viewer ? 'For you' : 'From what you follow'} title='Suggested reading'>Chosen from the subjects and investigations you follow and what you have saved. Each says why. You can switch this off in your account.</SectionHead>
            <div>{view.picks.map(w => <PubRow key={w.pub.id} pub={w.pub} why={w.reason} topicNames={topicNames} />)}</div>
          </section>
        )}

        {view && view.latest.length > 0 && (
          <section aria-labelledby='r-latest' className='border-r-line border-t py-12 lg:py-16'>
            <SectionHead kicker='Newest first' title='Latest publications' to='/read/latest' toLabel='All publications' />
            <div className='max-w-4xl'>{view.latest.map(p => <PubRow key={p.id} pub={p} topicNames={topicNames} />)}</div>
          </section>
        )}
      </div>

      {bundle && bundle.investigations.length > 0 && (
        <section aria-labelledby='r-inv' className='bg-r-surface border-r-line my-8 border-y'>
          <div className='mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20'>
            <SectionHead kicker='Ongoing work' title='Investigations' to='/read/investigations' toLabel='All investigations'>An investigation is a body of work, not one article. Follow one to see each new development.</SectionHead>
            <ul className='grid gap-x-10 gap-y-8 md:grid-cols-3'>
              {bundle.investigations.slice(0, 3).map(i => (
                <li key={i.slug} className='group relative'>
                  {i.image && <img src={imageUrl({ kind: 'stock', ref: i.image }) ?? ''} alt='' loading='lazy' decoding='async' className='bg-r-bg mb-4 aspect-[16/10] w-full rounded-xl object-cover' />}
                  <StatusChip status={i.status} />
                  <h3 className='mt-3 text-xl leading-snug font-semibold tracking-tight text-balance'><Link to={`/read/investigations/${i.slug}`} className='hover:underline after:absolute after:inset-0'>{i.title}</Link></h3>
                  {i.summary && <p className='text-r-muted mt-2 line-clamp-3 text-[0.95rem] leading-relaxed'>{i.summary}</p>}
                  <p className='text-r-muted mt-3 text-xs'>{i.count} published piece{i.count === 1 ? '' : 's'}{i.latest ? ` · latest ${fmtShort(i.latest)}` : ''}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {bundle && bundle.topics.length > 0 && (
        <section aria-labelledby='r-topics' className='mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20'>
          <SectionHead kicker='What we examine' title='Browse by subject' to='/read/topics' toLabel='All subjects' />
          <ul className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
            {bundle.topics.map(t => (
              <li key={t.slug} className='group relative overflow-hidden rounded-xl'>
                {t.image ? <img src={t.image} alt='' loading='lazy' decoding='async' className='aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] sm:aspect-[16/10]' /> : <div className='bg-r-surface aspect-[16/10]' />}
                <div className='absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent' />
                <div className='absolute inset-x-0 bottom-0 p-5 text-white'>
                  <h3 className='text-lg leading-tight font-semibold tracking-tight'><Link to={`/read/topics/${t.slug}`} className='after:absolute after:inset-0'>{t.name}</Link></h3>
                  <p className='mt-1 text-xs text-white/80'>{t.count === 0 ? 'Nothing published yet' : `${t.count} piece${t.count === 1 ? '' : 's'}`}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby='r-method' className='mx-auto max-w-7xl px-4 pb-6 sm:px-6 lg:px-8'>
        <div className='border-r-line grid gap-8 rounded-2xl border p-8 md:grid-cols-12 md:p-12'>
          <div className='md:col-span-5'>
            <ShieldCheck className='text-r-accent size-7' aria-hidden='true' />
            <h2 id='r-method' className='reader-display mt-4 text-2xl font-semibold sm:text-3xl'>How a piece gets here.</h2>
          </div>
          <ol className='text-r-muted space-y-4 text-[0.97rem] leading-relaxed md:col-span-7'>
            <li><strong className='text-r-fg'>Researched from sources.</strong> Claims are listed with the evidence behind each one.</li>
            <li><strong className='text-r-fg'>Reviewed by someone else.</strong> An editor who did not write it reads it, and approves the exact words and layout they saw.</li>
            <li><strong className='text-r-fg'>Published on purpose.</strong> An editor publishes it. Nothing appears because it was drafted or suggested by software.</li>
            <li><strong className='text-r-fg'>Corrected in the open.</strong> Changes after publication are listed on the piece. <Link to='/read/about' className='text-r-fg underline underline-offset-4'>Read more</Link></li>
          </ol>
        </div>
      </section>
    </>
  )
}
