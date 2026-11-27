import Image from 'next/image'

import { images } from '@/lib/saire-content'
import { SectionHeading } from './heading'
import { Reveal } from './reveal'
import { SectionLabel } from './section-label'

const paths = [
  { label: 'Explore SAIRE’s work', href: '#investigations' },
  { label: 'Read published research', href: '#research' },
  { label: 'Learn about the organisation', href: '#about' }
]

export function FinalEngagement() {
  return (
    <section id='engage' aria-labelledby='engage-title' className='bg-background py-20 sm:py-28 lg:py-32'>
      <div className='mx-auto max-w-7xl px-4 sm:px-6 lg:px-8'>
        <SectionLabel index='08' label='Engage' />

        <div className='mt-12 grid items-center gap-12 lg:mt-16 lg:grid-cols-12 lg:gap-20'>
          {/* Image first on large screens, mirroring the About section */}
          <Reveal className='lg:order-1 lg:col-span-7'>
            <div className='relative aspect-[4/3] overflow-hidden rounded-[2rem] lg:aspect-[5/4]'>
              <Image
                src={images.closing}
                alt='Wheat fields beneath a mountain range and large clouds in the Western Cape'
                fill
                sizes='(max-width: 1024px) 100vw, 58vw'
                className='object-cover'
                style={{ objectPosition: '50% 55%' }}
              />
            </div>
          </Reveal>

          <Reveal delay={120} className='lg:order-2 lg:col-span-5'>
            <SectionHeading id='engage-title'>Look closer.</SectionHeading>
            <p className='text-muted-foreground mt-5 max-w-md leading-relaxed'>
              Follow how SAIRE examines the issues shaping South Africa, from the questions we ask to the evidence
              behind what we publish.
            </p>

            <ul className='mt-8 border-t'>
              {paths.map(p => (
                <li key={p.href} className='border-b'>
                  <a href={p.href} className='group flex items-center justify-between py-4 font-medium'>
                    {p.label}
                    <span aria-hidden='true' className='transition-transform group-hover:translate-x-1'>
                      →
                    </span>
                  </a>
                </li>
              ))}
              <li className='border-b'>
                <p className='text-muted-foreground flex items-center justify-between py-4 text-sm'>
                  <span>Share information with our research</span>
                  <span>Not yet open</span>
                </p>
              </li>
            </ul>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
