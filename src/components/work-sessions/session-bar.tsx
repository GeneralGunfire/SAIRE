import { Link, useLocation } from 'react-router-dom'

import { useActiveSession } from '@/lib/work-sessions/active'
import { STATUS_LABEL } from '@/lib/work-sessions/link-status'

/**
 * Shown on every team page except the session itself while a session is live. It is the reminder that your
 * screen is still being shared (with a Stop button), and the way back.
 */
export function SessionBar() {
  const { session, snap, stopSharing, leave } = useActiveSession()
  const { pathname } = useLocation()
  if (!session || pathname === `/team/work-sessions/${session.id}`) return null

  return (
    <div role='region' aria-label='Live work session' className='bg-background sticky top-0 z-30 border-b'>
      <div className='mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-2 sm:px-8 lg:px-12'>
        <p className='flex min-w-0 items-center gap-2 text-sm'>
          <span aria-hidden className={snap.sharing ? 'size-2.5 shrink-0 animate-pulse rounded-full bg-amber-500 motion-reduce:animate-none' : 'bg-foreground size-2 shrink-0 rounded-full'} />
          <span className='truncate'>
            {snap.sharing ? <strong className='font-semibold'>You are sharing your screen. </strong> : null}
            <span className='text-muted-foreground'>
              {session.title} · {STATUS_LABEL[snap.status]}
            </span>
          </span>
        </p>
        <div className='flex items-center gap-2'>
          {snap.sharing && (
            <button type='button' className='bg-primary text-primary-foreground hover:bg-primary/85 h-8 rounded-lg px-3 text-sm font-medium' onClick={stopSharing}>
              Stop sharing
            </button>
          )}
          <Link to={`/team/work-sessions/${session.id}`} className='hover:bg-muted inline-flex h-8 items-center rounded-lg border px-3 text-sm'>
            Return to session
          </Link>
          <button type='button' className='hover:bg-muted h-8 rounded-lg border px-3 text-sm' onClick={leave}>
            Leave
          </button>
        </div>
      </div>
    </div>
  )
}
