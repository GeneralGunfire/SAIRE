import Image from '@/components/ui/image'
import { Link } from 'react-router-dom'

import { Logo } from '@/components/brand/logo'
import { authImage } from '@/lib/auth-config'

/**
 * Split sign-in layout shared by every auth page: content on the left, the photograph on the right
 * (hidden on small screens). The charcoal panel behind the photograph shows until the image has loaded.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className='bg-background text-foreground min-h-dvh lg:grid lg:grid-cols-2'>
      <main className='flex min-h-dvh flex-col px-6 py-8 sm:px-12 lg:px-[12%]'>
        <header className='flex items-center justify-between'>
          <Link to='/' aria-label='SAIRE home'>
            <Logo className='h-6' priority />
          </Link>
          <Link
            to='/'
            className='text-muted-foreground hover:text-foreground inline-flex items-center gap-2 text-sm transition-colors'
          >
            <span aria-hidden='true'>←</span> Back to site
          </Link>
        </header>

        <div className='flex flex-1 flex-col justify-center py-10'>
          <div className='mx-auto w-full max-w-md'>{children}</div>
        </div>
      </main>

      <aside className='auth-art-in hidden p-3 lg:block' aria-hidden='true'>
        <div className='auth-art-placeholder relative h-full min-h-96 overflow-hidden rounded-3xl'>
          <Image
            src={authImage.src}
            alt=''
            fill
            priority
            quality={92}
            sizes='(min-width: 1024px) 50vw, 0px'
            className='object-cover'
            style={{ objectPosition: authImage.position }}
          />
        </div>
      </aside>
    </div>
  )
}
