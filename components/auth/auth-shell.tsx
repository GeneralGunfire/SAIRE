import Image from 'next/image'
import Link from 'next/link'

import { Logo } from '@/components/brand/logo'
import { authImage } from '@/lib/auth-config'

/**
 * Frame shared by every auth page: logo and back link above a centred card,
 * with the photograph on the left of the card and the page content on the right.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className='bg-background text-foreground flex min-h-dvh flex-col items-center justify-center px-4 py-8 sm:px-6'>
      <div className='w-full max-w-5xl'>
        <header className='mb-6 flex items-center justify-between'>
          <Link href='/' aria-label='SAIRE home'>
            <Logo className='h-6' priority />
          </Link>
          <Link
            href='/'
            className='text-muted-foreground hover:text-foreground inline-flex items-center gap-2 text-sm transition-colors'
          >
            <span aria-hidden='true'>←</span> Back to site
          </Link>
        </header>

        <main className='bg-card grid overflow-hidden rounded-3xl border md:grid-cols-2'>
          <aside className='relative hidden min-h-[39rem] md:block' aria-hidden='true'>
            <Image
              src={authImage.src}
              alt=''
              fill
              priority
              quality={92}
              sizes='(min-width: 1024px) 512px, 50vw'
              className='object-cover'
              style={{ objectPosition: authImage.position }}
            />
          </aside>

          <div className='flex flex-col justify-center p-6 sm:p-10 lg:p-12'>{children}</div>
        </main>
      </div>
    </div>
  )
}
