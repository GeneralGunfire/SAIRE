'use client'

import { useEffect, useRef, useState } from 'react'

import { stages } from '@/lib/saire-content'
import { SectionHeading } from './heading'
import { Reveal } from './reveal'
import { SectionLabel } from './section-label'

export function HowItWorks() {
  const [active, setActive] = useState(0)
  const refs = useRef<(HTMLLIElement | null)[]>([])

  // The stage nearest the middle of the viewport becomes the active one
  useEffect(() => {
    const io = new IntersectionObserver(
      entries => {
        entries.forEach(e => {
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.index))
        })
      },
      { rootMargin: '-45% 0px -50% 0px' }
    )
    refs.current.forEach(el => el && io.observe(el))
    return () => io.disconnect()
  }, [])

  return (
    <section id='process' aria-labelledby='process-title' className='bg-background py-20 sm:py-28 lg:py-32'>
      <div className='mx-auto max-w-7xl px-4 sm:px-6 lg:px-8'>
        <SectionLabel index='05' label='How SAIRE works' />

        <div className='mt-12 grid gap-12 lg:mt-16 lg:grid-cols-12 lg:gap-20'>
          {/* Left: heading plus a stage index that follows your scroll and works as navigation */}
          <div className='lg:col-span-5'>
            <div className='lg:sticky lg:top-16 lg:flex lg:h-[calc(100vh-4rem)] lg:flex-col lg:justify-center'>
              <Reveal>
                <SectionHeading id='process-title'>From a question to a published finding.</SectionHeading>
              </Reveal>

              <ol className='mt-10 hidden lg:block' aria-label='Stages'>
                {stages.map((s, i) => (
                  <li key={s.n}>
                    <a
                      href={`#stage-${s.n}`}
                      aria-current={i === active ? 'step' : undefined}
                      className={`flex items-center gap-4 border-t py-3 text-sm font-medium transition-colors motion-reduce:transition-none ${i === active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                    >
                      <span className='tabular-nums'>{s.n}</span>
                      <span className={`h-px transition-all duration-500 motion-reduce:transition-none ${i === active ? 'bg-foreground w-10' : 'bg-border w-4'}`} />
                      {s.title}
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          {/* Right: five stages, the active one at full strength */}
          <ol className='lg:col-span-7'>
            {stages.map((s, i) => (
              <li
                key={s.n}
                id={`stage-${s.n}`}
                data-index={i}
                ref={el => {
                  refs.current[i] = el
                }}
                className='border-t py-10 last:border-b lg:flex lg:min-h-[50vh] lg:flex-col lg:justify-center lg:py-16'
              >
                <div
                  className={`transition-opacity duration-500 motion-reduce:transition-none ${i === active ? 'lg:opacity-100' : 'lg:opacity-45'}`}
                >
                  <p className='text-muted-foreground text-sm font-medium tabular-nums'>{s.n}</p>
                  <h3 className='mt-3 text-5xl font-bold tracking-[-0.03em] sm:text-6xl lg:text-7xl'>{s.title}</h3>
                  <p className='text-muted-foreground mt-5 max-w-md leading-relaxed'>{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
