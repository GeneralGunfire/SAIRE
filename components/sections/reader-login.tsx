import Link from 'next/link'

import { SectionHeading } from './heading'
import { Reveal } from './reveal'
import { SectionLabel } from './section-label'

/** Reader access: points to the reader login and registration pages. */
export function ReaderLogin() {
  return (
    <section id='login' aria-labelledby='login-title' className='bg-background py-20 sm:py-28 lg:py-32'>
      <div className='mx-auto max-w-7xl px-4 sm:px-6 lg:px-8'>
        <SectionLabel index='09' label='Reader access' />

        <div className='mt-12 grid items-center gap-12 lg:mt-16 lg:grid-cols-12 lg:gap-20'>
          <Reveal className='lg:col-span-6'>
            <SectionHeading id='login-title'>Log in to read our latest articles.</SectionHeading>
            <p className='text-muted-foreground mt-5 max-w-md leading-relaxed'>
              Reader accounts give you access to our latest articles, research and updates as they are published.
            </p>
          </Reveal>

          <Reveal delay={120} className='lg:col-span-5 lg:col-start-8'>
            <div className='flex flex-col gap-3 border bg-white p-6 sm:p-8'>
              <Link
                href='/login'
                className='bg-primary text-primary-foreground hover:bg-primary/85 inline-flex h-11 w-full items-center justify-center rounded-lg text-sm font-medium transition-colors'
              >
                Log in
              </Link>
              <Link
                href='/register'
                className='hover:bg-muted inline-flex h-11 w-full items-center justify-center rounded-lg border text-sm font-medium transition-colors'
              >
                Create account
              </Link>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
