import Image from '@/components/ui/image'
import { Reveal } from '@/components/ui/reveal'
import { areas } from '@/lib/saire-content'

/** The six areas as a numbered index: a plain row each, with the question it asks and a small photograph. */
export function Areas() {
  return (
    <section id='examine' aria-labelledby='examine-h' className='border-t'>
      <div className='mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-8 md:py-28 lg:grid-cols-12'>
        <div className='lg:col-span-4'>
          <div className='lg:sticky lg:top-28'>
            <p className='text-muted-foreground text-sm font-medium'>What we examine</p>
            <h2 id='examine-h' className='mt-3 text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-4xl'>
              Six areas where public life is decided.
            </h2>
            <p className='text-muted-foreground mt-4 max-w-sm leading-relaxed'>
              Each one starts from a question, not a conclusion.
            </p>
          </div>
        </div>

        <ol className='lg:col-span-8'>
          {areas.map(a => (
            <li key={a.n}>
              <Reveal className='group grid grid-cols-[2.5rem_1fr] gap-x-4 border-t py-7 sm:grid-cols-[3rem_1fr_9rem] sm:gap-x-6'>
                <span className='text-muted-foreground pt-1 font-mono text-xs tabular-nums'>{a.n}</span>
                <div>
                  <h3 className='text-xl font-semibold tracking-tight'>{a.title}</h3>
                  <p className='text-muted-foreground mt-1.5 leading-relaxed'>{a.summary}</p>
                  <p className='mt-3 text-sm'>
                    <span className='text-muted-foreground'>Asks: </span>
                    {a.asks}
                  </p>
                </div>
                <div className='relative col-span-2 mt-5 h-36 overflow-hidden rounded-xl sm:col-span-1 sm:mt-0 sm:h-24'>
                  <Image
                    src={a.image}
                    alt={a.alt}
                    className='size-full object-cover grayscale transition duration-500 group-hover:scale-105 group-hover:grayscale-0'
                    style={{ objectPosition: a.position }}
                  />
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
