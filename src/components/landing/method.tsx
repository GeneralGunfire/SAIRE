import { Reveal } from '@/components/ui/reveal'
import { principles, stages } from '@/lib/saire-content'

/** The five stages as a single line with markers, then the eight standards in a plain grid. */
export function Method() {
  return (
    <>
      <section id='method' aria-labelledby='method-h' className='mx-auto max-w-7xl px-5 py-20 sm:px-8 md:py-28'>
        <p className='text-muted-foreground text-sm font-medium'>Method</p>
        <h2 id='method-h' className='mt-3 max-w-2xl text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-4xl'>
          Five stages, each one visible.
        </h2>

        <ol className='relative mt-14 grid gap-10 md:grid-cols-5 md:gap-6'>
          <span className='bg-border absolute top-[7px] right-0 left-0 hidden h-px md:block' aria-hidden='true' />
          {stages.map((s, i) => (
            <li key={s.n}>
              <Reveal delay={i * 70} className='relative'>
                <span className='bg-foreground relative block size-[15px] rounded-full ring-8 ring-[#f5f2ec]' aria-hidden='true' />
                <p className='text-muted-foreground mt-5 font-mono text-xs tabular-nums'>{s.n}</p>
                <h3 className='mt-1 text-lg font-semibold tracking-tight'>{s.title}</h3>
                <p className='text-muted-foreground mt-2 text-sm leading-relaxed'>{s.body}</p>
              </Reveal>
            </li>
          ))}
        </ol>
      </section>

      <section id='standards' aria-labelledby='standards-h' className='border-t'>
        <div className='mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-8 md:py-28 lg:grid-cols-12'>
          <div className='lg:col-span-4'>
            <p className='text-muted-foreground text-sm font-medium'>Standards</p>
            <h2 id='standards-h' className='mt-3 text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-4xl'>
              How we hold ourselves to account.
            </h2>
          </div>
          <dl className='grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:col-span-8'>
            {principles.map(p => (
              <Reveal key={p.title} className='border-t pt-4'>
                <dt className='font-semibold tracking-tight'>{p.title}</dt>
                <dd className='text-muted-foreground mt-1.5 text-sm leading-relaxed'>{p.body}</dd>
              </Reveal>
            ))}
          </dl>
        </div>
      </section>
    </>
  )
}
