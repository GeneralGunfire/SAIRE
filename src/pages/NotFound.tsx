import { Link } from 'react-router-dom'

import { useTitle } from '@/lib/use-title'

/** `inApp` renders inside the workspace frame; otherwise it is a full page. */
export default function NotFound({ inApp = false }: { inApp?: boolean }) {
  useTitle('Page not found — SAIRE')
  const body = (
    <div className='max-w-lg'>
      <p className='text-muted-foreground text-sm font-medium'>404</p>
      <h1 className='mt-2 text-4xl font-semibold tracking-[-0.03em]'>Page not found.</h1>
      <p className='text-muted-foreground mt-3'>It may have moved, or you may not have access to it.</p>
      <div className='mt-6 flex gap-3'>
        <Link to={inApp ? '/team' : '/'} className='bg-primary text-primary-foreground hover:bg-primary/85 inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium transition-colors'>
          {inApp ? 'Back to dashboard' : 'Back to site'}
        </Link>
      </div>
    </div>
  )
  return inApp ? body : <div className='bg-background text-foreground grid min-h-dvh place-items-center px-6'>{body}</div>
}
