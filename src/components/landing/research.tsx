import Image from '@/components/ui/image'
import { Reveal } from '@/components/ui/reveal'
import { featuredPublication, images, publications } from '@/lib/saire-content'

/** Layout for how published work will appear. SAIRE has not published yet, so every entry is labelled as an example. */
export function Research() {
  return (
    <section id='research' aria-labelledby='research-h' className='bg-secondary/60 border-y'>
      <div className='mx-auto max-w-7xl px-5 py-20 sm:px-8 md:py-28'>
        <div className='flex flex-wrap items-end justify-between gap-4'>
          <div>
            <p className='text-muted-foreground text-sm font-medium'>Research</p>
            <h2 id='research-h' className='mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl'>
              Reports, investigations and analysis.
            </h2>
          </div>
          <p className='text-muted-foreground max-w-xs text-sm'>
            Nothing has been published yet. These entries show how published work will be listed.
          </p>
        </div>

        <div className='mt-12 grid gap-10 lg:grid-cols-12'>
          <Reveal className='lg:col-span-7'>
            <article>
              <div className='aspect-[16/9] overflow-hidden rounded-xl'>
                <Image src={images.city} alt='Aerial view of central Johannesburg' className='size-full object-cover' />
              </div>
              <p className='text-muted-foreground mt-5 text-sm'>
                {featuredPublication.type} · Example entry · {featuredPublication.reading}
              </p>
              <h3 className='mt-2 max-w-xl text-2xl font-semibold tracking-[-0.02em] text-balance'>{featuredPublication.title}</h3>
              <p className='text-muted-foreground mt-3 max-w-xl leading-relaxed'>{featuredPublication.description}</p>
            </article>
          </Reveal>

          <ul className='lg:col-span-5'>
            {publications.map(p => (
              <li key={p.title}>
                <Reveal className='border-t py-5 first:border-t-0 first:pt-0'>
                  <p className='text-muted-foreground text-xs'>
                    {p.type} · Example entry · {p.reading}
                  </p>
                  <h3 className='mt-1.5 text-lg leading-snug font-semibold tracking-tight'>{p.title}</h3>
                  <p className='text-muted-foreground mt-1.5 text-sm leading-relaxed'>{p.description}</p>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
