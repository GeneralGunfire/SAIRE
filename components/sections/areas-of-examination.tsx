'use client'

import { useState } from 'react'

import Image from 'next/image'

import { areas } from '@/lib/saire-content'
import { SectionHeading } from './heading'
import { Reveal } from './reveal'
import { SectionLabel } from './section-label'

export function AreasOfExamination() {
  const [active, setActive] = useState(0)

  return (
    <section id='areas' aria-labelledby='areas-title' className='bg-card border-y py-20 sm:py-28 lg:py-32'>
      <div className='mx-auto max-w-7xl px-4 sm:px-6 lg:px-8'>
        <SectionLabel index='02' label='Areas of examination' />

        <Reveal className='mt-12 lg:mt-16'>
          <SectionHeading id='areas-title' className='max-w-2xl'>
            Where we look.
          </SectionHeading>
        </Reveal>

        <div className='mt-12 grid gap-10 lg:mt-16 lg:grid-cols-2 lg:gap-20'>
          {/* The index: six numbered rows. Only the active row shows its one-line description. */}
          <ol className='border-t'>
            {areas.map((a, i) => {
              const open = i === active
              return (
                <li key={a.n} className='border-b'>
                  <button
                    type='button'
                    aria-expanded={open}
                    aria-controls={`area-${a.n}`}
                    onClick={() => setActive(i)}
                    onMouseEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    className='group grid w-full grid-cols-[2.5rem_1fr] items-baseline py-5 text-left'
                  >
                    <span className='text-muted-foreground text-sm tabular-nums'>{a.n}</span>
                    <span
                      className={`text-xl font-semibold tracking-tight transition-colors sm:text-2xl ${open ? 'text-foreground' : 'text-muted-foreground group-hover:text-foreground'}`}
                    >
                      {a.title}
                    </span>
                  </button>

                  <div
                    id={`area-${a.n}`}
                    className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
                  >
                    <div className='overflow-hidden'>
                      <p className='text-muted-foreground max-w-md pb-5 pl-10 leading-relaxed'>{a.summary}</p>
                      {/* Smaller screens: the image lives inside the open row */}
                      <div className='relative mb-5 ml-10 aspect-[16/10] overflow-hidden rounded-2xl lg:hidden'>
                        <Image
                          src={a.image}
                          alt={a.alt}
                          fill
                          sizes='100vw'
                          className='object-cover'
                          style={{ objectPosition: a.position }}
                        />
                      </div>
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>

          {/* Large screens: one image, swapped as you move down the list */}
          <div className='relative hidden lg:block'>
            <div className='sticky top-24 aspect-[5/6] overflow-hidden rounded-[2rem]'>
              {areas.map((a, i) => (
                <Image
                  key={a.n}
                  src={a.image}
                  alt={i === active ? a.alt : ''}
                  aria-hidden={i !== active}
                  fill
                  sizes='45vw'
                  className={`object-cover transition-opacity duration-500 motion-reduce:transition-none ${i === active ? 'opacity-100' : 'opacity-0'}`}
                  style={{ objectPosition: a.position }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
