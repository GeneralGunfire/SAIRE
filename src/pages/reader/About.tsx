import { useState } from 'react'

import { Link } from 'react-router-dom'

import { FeedbackDialog } from '@/components/reader/feedback'
import { btnLine, btnSolid, useMeta } from '@/components/reader/bits'
import type { FeedbackKind } from '@/lib/reader/api'

const H2 = 'reader-display text-2xl font-semibold sm:text-3xl'

/** How SAIRE works, in plain words: the editorial process, corrections, privacy and accessibility, and what is not offered. */
export default function About() {
  useMeta({ title: 'How we work — SAIRE', description: 'How SAIRE researches, checks and publishes its work, how corrections are handled, and what we keep about readers.' })
  const [open, setOpen] = useState<FeedbackKind | null>(null)
  return (
    <div className='mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16'>
      <p className='reader-kicker'>The South African Institute for Research & Examination</p>
      <h1 className='reader-display mt-4 text-4xl font-bold sm:text-5xl'>How we work.</h1>
      <p className='text-r-muted mt-6 text-xl leading-relaxed'>SAIRE examines public institutions, public money, public services and the infrastructure South Africans depend on. Accuracy and fairness matter more to us than speed, and more than sounding sure.</p>

      <section className='mt-16' aria-labelledby='how'>
        <h2 id='how' className={H2}>From question to publication</h2>
        <ol className='mt-8 space-y-7 text-[1.02rem] leading-relaxed'>
          <li><h3 className='font-semibold'>1. It starts with a question.</h3><p className='text-r-muted mt-1'>An investigation collects sources, asks smaller questions, records findings, analyses data and keeps notes before anyone writes an article. A source is not treated as a fact: a report saying something is a claim by that report.</p></li>
          <li><h3 className='font-semibold'>2. The claims are listed.</h3><p className='text-r-muted mt-1'>Each factual claim in a piece is written down with the evidence for it, and marked supported, partly supported, disputed or not supported by a person.</p></li>
          <li><h3 className='font-semibold'>3. Someone else reviews it.</h3><p className='text-r-muted mt-1'>An editor who did not write the piece reads it. Their approval covers the exact words and layout they saw. If anything changes afterwards, it needs a new review.</p></li>
          <li><h3 className='font-semibold'>4. An editor publishes it.</h3><p className='text-r-muted mt-1'>Publishing is a deliberate act by a named editor. Drafts, review copies and the team’s notes are never public. Software can help with drafting, but nothing is published because software wrote or suggested it.</p></li>
        </ol>
      </section>

      <section id='corrections' className='mt-16 scroll-mt-24' aria-labelledby='corr'>
        <h2 id='corr' className={H2}>Corrections and feedback</h2>
        <p className='text-r-muted mt-5 text-[1.02rem] leading-relaxed'>If something we have published is wrong, out of date or unclear, we want to know. Tell us what you read, what you believe is wrong and how you know. An editor reads every message. Confirmed corrections are written on the piece itself under “Updates and corrections”, with the date. If a piece cannot stand, it is withdrawn and the page says why.</p>
        <p className='text-r-muted mt-4 text-[1.02rem] leading-relaxed'>We do not run public comment threads. They need round-the-clock moderation that a small research team cannot do well, and a message sent privately to the editors is more likely to be read and acted on.</p>
        <div className='mt-7 flex flex-wrap gap-3'>
          <button type='button' className={btnSolid} onClick={() => setOpen('correction')}>Report an error</button>
          <button type='button' className={btnLine} onClick={() => setOpen('topic_request')}>Suggest a subject</button>
          <button type='button' className={btnLine} onClick={() => setOpen('question')}>Ask a question</button>
        </div>
      </section>

      <section id='privacy' className='mt-16 scroll-mt-24' aria-labelledby='priv'>
        <h2 id='priv' className={H2}>Privacy</h2>
        <ul className='text-r-muted mt-5 list-disc space-y-2 pl-5 text-[1.02rem] leading-relaxed'>
          <li>You can read everything without an account or any sign-in.</li>
          <li>Without an account, your saved pieces, lists, follows, reading history, search history and reading settings are stored in your own browser and never sent to us.</li>
          <li>With an account, they are stored under your account and only you can read them. You can switch personalisation and history off, download your data, or delete it, from your account page.</li>
          <li>We do not count which pieces you read, show advertising, or track you across other sites.</li>
          <li>A message to the team is kept so editors can act on it. An email address is stored only if you choose to give one, and only editors can see it.</li>
        </ul>
        <h2 className={`${H2} mt-14`}>Accessibility</h2>
        <p className='text-r-muted mt-5 text-[1.02rem] leading-relaxed'>The reader site is built to be used with a keyboard and a screen reader, with real headings and landmarks, visible focus, and layouts that work on phones, tablets and desktops. You can change the background, typeface, text size, line spacing and column width, switch off the progress bar, and have an article read aloud by your browser. Visual stories can be read as plain text. If something is hard to use, <button type='button' className='underline underline-offset-4' onClick={() => setOpen('other')}>tell us</button>.</p>
      </section>

      <section className='mt-16' aria-labelledby='not'>
        <h2 id='not' className={H2}>What we do not offer (yet)</h2>
        <ul className='text-r-muted mt-5 list-disc space-y-2 pl-5 text-[1.02rem] leading-relaxed'>
          <li><strong className='text-r-fg'>A newsletter or email alerts.</strong> There is no email service behind this site, so we do not pretend to send one. Follow a subject and check your library instead.</li>
          <li><strong className='text-r-fg'>Popularity or “trending” lists.</strong> We do not measure readership, so we do not claim any.</li>
        </ul>
        <p className='mt-10 text-sm'><Link to='/' className='underline underline-offset-4'>About the institute</Link> · <Link to='/read' className='underline underline-offset-4'>Back to reading</Link></p>
      </section>
      <FeedbackDialog open={open !== null} onClose={() => setOpen(null)} slug={null} initialKind={open ?? 'other'} />
    </div>
  )
}
