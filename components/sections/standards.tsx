import Image from 'next/image'

import { images, principles } from '@/lib/saire-content'
import { SectionHeading } from './heading'
import { Reveal } from './reveal'
import { SectionLabel } from './section-label'

export function Standards() {
  return (
    <section id='standards' aria-labelledby='standards-title' className='bg-background py-20 sm:py-28 lg:py-32'>
      <div className='mx-auto max-w-7xl px-4 sm:px-6 lg:px-8'>
        <SectionLabel index='07' label='Methodology & editorial standards' />

        <div className='mt-12 grid gap-6 lg:mt-16 lg:grid-cols-12 lg:gap-16'>
          <Reveal className='lg:col-span-6'>
            <SectionHeading id='standards-title'>The standards we hold ourselves to.</SectionHeading>
          </Reveal>
          <Reveal delay={100} className='lg:col-span-5 lg:col-start-8 lg:self-end'>
            <p className='text-muted-foreground leading-relaxed'>
              The principles we intend to work by. A formal editorial policy is still being developed, and we will
              publish it when it is ready.
            </p>
          </Reveal>
        </div>

        {/* Wide image band */}
        <Reveal className='mt-12 lg:mt-16'>
          <div className='relative aspect-[16/9] overflow-hidden rounded-[2rem] sm:aspect-[2/1] lg:aspect-[21/9]'>
            <Image
              src={images.court}
              alt='The Constitutional Court building in Johannesburg, with its perforated concrete wall and glass tower'
              fill
              sizes='(max-width: 1280px) 100vw, 1216px'
              className='object-cover'
              style={{ objectPosition: '50% 38%' }}
            />
          </div>
        </Reveal>

        {/* Eight principles on a four-column grid */}
        <ol className='mt-12 grid gap-x-8 sm:grid-cols-2 lg:mt-16 lg:grid-cols-4'>
          {principles.map((p, i) => (
            <li key={p.title} className='border-t py-6'>
              <Reveal delay={(i % 4) * 70}>
                <p className='text-muted-foreground text-sm font-medium tabular-nums'>
                  {String(i + 1).padStart(2, '0')}
                </p>
                <h3 className='mt-3 font-semibold tracking-tight'>{p.title}</h3>
                <p className='text-muted-foreground mt-2 text-sm leading-relaxed'>{p.body}</p>
              </Reveal>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
