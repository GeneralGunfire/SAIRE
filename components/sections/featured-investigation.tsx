import Image from 'next/image'

import { images } from '@/lib/saire-content'
import { SectionHeading } from './heading'
import { Reveal } from './reveal'
import { SectionLabel } from './section-label'

export function FeaturedInvestigation() {
  return (
    <section id='investigations' aria-labelledby='featured-title' className='bg-background py-20 sm:py-28 lg:py-32'>
      <div className='mx-auto max-w-7xl px-4 sm:px-6 lg:px-8'>
        <SectionLabel index='01' label='Featured investigation' note='Illustrative content' />

        <div className='mt-12 grid items-center gap-10 lg:mt-16 lg:grid-cols-12 lg:gap-16'>
          <Reveal className='lg:col-span-7'>
            <div className='relative aspect-[4/3] overflow-hidden rounded-[2rem]'>
              <Image
                src={images.city}
                alt='Aerial view of Johannesburg at sunset, with a round residential tower in the foreground and the Hillbrow Tower on the horizon'
                fill
                sizes='(max-width: 1024px) 100vw, 58vw'
                className='object-cover'
                style={{ objectPosition: '60% 45%' }}
              />
            </div>
          </Reveal>

          <Reveal delay={120} className='lg:col-span-5'>
            <article>
              <p className='text-muted-foreground text-sm font-medium'>
                Infrastructure &amp; Public Services <span className='mx-2'>·</span> Placeholder date
              </p>
              <SectionHeading id='featured-title' className='mt-5'>
                Who is responsible for the buildings a city is made of?
              </SectionHeading>
              <p className='text-muted-foreground mt-5 max-w-md leading-relaxed'>
                A sample feature showing how SAIRE presents a lead investigation.
              </p>
              <a
                href='#research'
                className='group mt-8 inline-flex items-center gap-2 text-sm font-semibold underline decoration-1 underline-offset-8'
              >
                Explore the research index
                <span aria-hidden='true' className='transition-transform group-hover:translate-x-1'>
                  →
                </span>
              </a>
            </article>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
