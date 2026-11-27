import Image from 'next/image'

import { images } from '@/lib/saire-content'
import { SectionHeading } from './heading'
import { Reveal } from './reveal'
import { SectionLabel } from './section-label'

const sources = [
  { ref: 'S-01', kind: 'Public record', note: 'Municipal budget document' },
  { ref: 'S-02', kind: 'Dataset', note: 'Service delivery figures' },
  { ref: 'S-03', kind: 'Report', note: 'Oversight body findings' },
  { ref: 'S-04', kind: 'Map', note: 'Spatial layout of the area' },
  { ref: 'S-05', kind: 'Field note', note: 'Observation, dated and located' }
]

const bars = [38, 52, 44, 67, 59, 81, 74]

const label = 'text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'

export function ResearchEvidence() {
  return (
    <section
      id='evidence'
      aria-labelledby='evidence-title'
      className='overflow-hidden bg-white py-20 sm:py-28 lg:py-32'
    >
      <div className='mx-auto max-w-7xl px-4 sm:px-6 lg:px-8'>
        <SectionLabel index='04' label='Research & evidence' />

        <div className='mt-12 grid items-center gap-14 lg:mt-16 lg:grid-cols-12 lg:gap-12'>
          <Reveal className='lg:col-span-5'>
            <SectionHeading id='evidence-title'>Every claim traces back to something.</SectionHeading>
            <p className='text-muted-foreground mt-6 max-w-md leading-relaxed'>
              Our work is built on records, data, documents and place. Each finding is meant to link to the sources
              behind it, so a reader can follow the reasoning and check it.
            </p>
            <ul className='mt-8 grid max-w-md grid-cols-2 gap-x-8 text-sm font-medium'>
              {['Public records', 'Data', 'Reports', 'Maps', 'Field observation', 'Contextual analysis'].map(t => (
                <li key={t} className='border-t py-3'>
                  {t}
                </li>
              ))}
            </ul>
          </Reveal>

          {/* Layered records, like pages on a desk */}
          <Reveal delay={120} className='lg:col-span-7'>
            <div
              role='img'
              aria-label='Diagram: a map of a study area, a research desk, a source index and a chart with a claim linked to its sources, layered like pages on a desk'
              className='relative mx-auto aspect-[5/4] w-full max-w-2xl sm:aspect-[7/5]'
            >
              {/* Map fragment with grid and pins */}
              <div className='bg-card absolute top-0 left-0 w-[58%] -rotate-2 border p-2'>
                <p className={`${label} mb-2 flex justify-between`}>
                  <span>Study area</span>
                  <span>S-04</span>
                </p>
                <div className='relative aspect-[4/3] overflow-hidden'>
                  <Image
                    src={images.geography}
                    alt=''
                    fill
                    sizes='(max-width: 1024px) 60vw, 30vw'
                    className='object-cover'
                    style={{ objectPosition: '55% 60%' }}
                  />
                  <div
                    aria-hidden='true'
                    className='absolute inset-0 opacity-60'
                    style={{
                      backgroundImage:
                        'linear-gradient(to right, rgba(255,255,255,.55) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,.55) 1px, transparent 1px)',
                      backgroundSize: '25% 25%'
                    }}
                  />
                  {[
                    ['32%', '40%', 'A'],
                    ['62%', '58%', 'B']
                  ].map(([x, y, l]) => (
                    <span
                      key={l}
                      aria-hidden='true'
                      className='bg-primary text-primary-foreground absolute grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-[10px] font-semibold'
                      style={{ left: x, top: y }}
                    >
                      {l}
                    </span>
                  ))}
                </div>
              </div>

              {/* Research desk, cropped to the laptop and maps */}
              <div className='absolute top-[6%] right-0 w-[36%] rotate-2 overflow-hidden border'>
                <div className='relative aspect-square'>
                  <Image
                    src={images.desk}
                    alt=''
                    fill
                    sizes='(max-width: 1024px) 36vw, 20vw'
                    className='object-cover'
                    style={{ objectPosition: '30% 18%' }}
                  />
                </div>
              </div>

              {/* Source index */}
              <div className='bg-card absolute bottom-0 left-[8%] w-[52%] border p-4 sm:p-5'>
                <p className={`${label} border-b pb-2`}>Source index</p>
                <ul className='mt-1 divide-y text-xs'>
                  {sources.map(s => (
                    <li key={s.ref} className='flex gap-3 py-1.5 sm:py-2'>
                      <span className='text-muted-foreground tabular-nums'>{s.ref}</span>
                      <span className='font-semibold'>{s.kind}</span>
                      <span className='text-muted-foreground max-sm:hidden'>{s.note}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Chart and linked claim */}
              <div className='bg-card absolute right-[2%] bottom-[2%] w-[40%] border p-4 sm:p-5'>
                <p className={label}>Series</p>
                <svg viewBox='0 0 140 60' className='mt-3 h-16 w-full sm:h-20' aria-hidden='true'>
                  {bars.map((h, i) => (
                    <rect key={i} x={i * 20 + 4} y={60 - h * 0.7} width='12' height={h * 0.7} className='fill-primary' />
                  ))}
                  <line x1='0' y1='59.5' x2='140' y2='59.5' className='stroke-border' />
                </svg>
                <p className='mt-3 border-l-2 border-current pl-3 text-xs leading-snug font-medium'>
                  Claim → S-02, S-04
                </p>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
