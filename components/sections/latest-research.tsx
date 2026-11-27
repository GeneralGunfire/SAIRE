import Image from 'next/image'

import { images, publications } from '@/lib/saire-content'
import { SectionHeading } from './heading'
import { Reveal } from './reveal'
import { SectionLabel } from './section-label'

/** A recent-publications index: one image for atmosphere, one clear list of what is new. */
export function LatestResearch() {
  return (
    <section id='research' aria-labelledby='research-title' className='bg-background py-20 sm:py-28 lg:py-32'>
      <div className='mx-auto max-w-7xl px-4 sm:px-6 lg:px-8'>
        <SectionLabel index='03' label='Latest research & publications' note='Placeholder entries' />

        <Reveal className='mt-12 lg:mt-16'>
          <SectionHeading id='research-title' className='max-w-2xl'>
            Latest research.
          </SectionHeading>
        </Reveal>

        <div className='mt-12 grid items-stretch gap-10 lg:mt-16 lg:grid-cols-12 lg:gap-16'>
          <Reveal className='lg:col-span-6'>
            <div className='relative aspect-[4/3] overflow-hidden rounded-[2rem] lg:aspect-auto lg:h-full lg:min-h-[28rem]'>
              <Image
                src={images.roads}
                alt='Aerial view of a highway interchange in Johannesburg, with suburbs and the city skyline in the distance'
                fill
                sizes='(max-width: 1024px) 100vw, 50vw'
                className='object-cover'
                style={{ objectPosition: '40% 50%' }}
              />
            </div>
          </Reveal>

          {/* All four entries in one list, evenly spaced to the height of the image */}
          <ol className='flex flex-col border-t lg:col-span-6'>
            {publications.map((p, i) => (
              <li key={p.title} className='flex flex-1 border-b'>
                <Reveal delay={i * 80} className='flex w-full'>
                  <article className='grid w-full grid-cols-[2.5rem_1fr] items-center py-6'>
                    <span className='text-muted-foreground text-sm tabular-nums'>
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <div>
                      <p className='text-muted-foreground text-sm font-medium'>{p.type}</p>
                      <h3 className='mt-1 text-xl font-semibold tracking-tight text-balance sm:text-2xl'>{p.title}</h3>
                    </div>
                  </article>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
