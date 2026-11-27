import Image from 'next/image'

import { images } from '@/lib/saire-content'
import { SectionHeading } from './heading'
import { Reveal } from './reveal'
import { SectionLabel } from './section-label'

export function AboutSaire() {
  return (
    <section id='about' aria-labelledby='about-title' className='bg-card border-y py-20 sm:py-28 lg:py-32'>
      <div className='mx-auto max-w-7xl px-4 sm:px-6 lg:px-8'>
        <SectionLabel index='06' label='About SAIRE' />

        <div className='mt-12 grid items-center gap-12 lg:mt-16 lg:grid-cols-12 lg:gap-20'>
          <Reveal className='lg:col-span-5'>
            <SectionHeading id='about-title'>
              We are not publishing news or opinion.{' '}
              <span className='text-muted-foreground'>We are examining and understanding.</span>
            </SectionHeading>

            <p className='mt-8 leading-relaxed'>
              SAIRE &mdash; the South African Institute for Research &amp; Examination &mdash; is an independent
              research and investigative organisation. We look at South Africa&rsquo;s issues, systems, institutions
              and structures through research, evidence, investigation and analysis.
            </p>
            <p className='text-muted-foreground mt-4 leading-relaxed'>
              We investigate problems, examine their underlying causes, and present findings that help readers see
              beyond surface-level reporting.
            </p>
            <p className='mt-8 border-l-2 border-current pl-4 text-sm font-medium'>
              SAIRE is a developing organisation. We will say what we have done, and what we have not yet done.
            </p>
          </Reveal>

          <Reveal delay={120} className='lg:col-span-7'>
            <figure>
              <div className='relative aspect-[4/3] overflow-hidden rounded-[2rem]'>
                <Image
                  src={images.about}
                  alt='A busy pedestrian plaza in central Johannesburg beneath tall office towers'
                  fill
                  sizes='(max-width: 1024px) 100vw, 58vw'
                  className='object-cover'
                  style={{ objectPosition: '30% 45%' }}
                />
              </div>
              <figcaption className='text-muted-foreground mt-3 text-sm'>Central Johannesburg</figcaption>
            </figure>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
