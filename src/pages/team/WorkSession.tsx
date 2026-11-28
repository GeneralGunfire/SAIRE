import { useCallback, useEffect, useRef, useState } from 'react'

import { Link, useParams } from 'react-router-dom'

import { InlineLoading } from '@/components/ui/loading'
import { InvitePanel } from '@/components/work-sessions/invite-panel'
import { useMe } from '@/lib/auth/auth'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { cn } from '@/lib/utils'
import { endSession, getSession, type WorkSession } from '@/lib/work-sessions/api'
import { STATUS_LABEL } from '@/lib/work-sessions/link-status'
import { PeerLink, type ShareResult, type Snapshot } from '@/lib/work-sessions/peer'

const primary =
  'bg-primary text-primary-foreground hover:bg-primary/85 inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium transition-colors disabled:opacity-50'
const quiet = 'hover:bg-muted inline-flex h-9 items-center rounded-lg border px-3 text-sm transition-colors'

const SHARE_ERRORS: Record<Exclude<ShareResult, { ok: true }>['reason'], string | null> = {
  cancelled: null,
  unsupported: 'This browser cannot share a screen. Use Chrome or Edge on a computer.',
  blocked: 'The browser would not share that screen. Try again, or pick a different window.',
}

function StatusPill({ status }: { status: Snapshot['status'] }) {
  const bad = status === 'failed'
  const warn = status === 'reconnecting' || status === 'peer-away'
  return (
    <p role='status' aria-live='polite' className={cn('flex items-center gap-2 text-sm', bad ? 'text-destructive' : 'text-muted-foreground')}>
      <span aria-hidden className={cn('size-2 rounded-full', status === 'connected' ? 'bg-foreground' : warn ? 'bg-amber-500' : bad ? 'bg-destructive' : 'bg-border')} />
      {STATUS_LABEL[status]}
    </p>
  )
}

function Room({ session, reload }: { session: WorkSession; reload: () => void }) {
  const me = useMe()
  const isOwner = session.owner_id === me.id
  const [snap, setSnap] = useState<Snapshot>({ status: 'joining', peer: null, remote: null, sharing: false, error: null })
  const [shareError, setShareError] = useState<string | null>(null)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [ending, setEnding] = useState(false)
  const [endError, setEndError] = useState<string | null>(null)
  const [showInvite, setShowInvite] = useState(false)
  const [size, setSize] = useState<string | null>(null)
  const [full, setFull] = useState(false)
  const link = useRef<PeerLink | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const stage = useRef<HTMLDivElement>(null)

  const name = me.display_name ?? me.username ?? 'Team member'
  useTitle(snap.sharing ? '● Sharing your screen · SAIRE' : `${session.title} · SAIRE`)

  useEffect(() => {
    const l = new PeerLink(session.id, { id: me.id, name }, setSnap)
    link.current = l
    l.start()
    return () => {
      l.stop()
      link.current = null
    }
  }, [session.id, me.id, name])

  // The video element shows the other person's screen.
  const showing = !!snap.peer?.sharing && !!snap.remote
  useEffect(() => {
    const v = video.current
    if (!v) return
    v.srcObject = showing ? snap.remote : null
    if (showing) void v.play().catch(() => undefined)
    else setSize(null)
  }, [showing, snap.remote])

  useEffect(() => {
    const onFs = () => setFull(document.fullscreenElement === stage.current)
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  // Notice when the owner ends the session.
  useEffect(() => {
    const t = setInterval(reload, 10_000)
    return () => clearInterval(t)
  }, [reload])

  const share = useCallback(async () => {
    setShareError(null)
    const r = await link.current?.shareScreen()
    if (r && !r.ok) setShareError(SHARE_ERRORS[r.reason])
  }, [])

  async function end() {
    setEnding(true)
    setEndError(null)
    link.current?.stopSharing()
    const r = await endSession(session.id)
    if (r.ok) return reload()
    setEnding(false)
    setConfirmEnd(false)
    setEndError(r.error)
  }

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void stage.current?.requestFullscreen?.()
  }

  const peerName = snap.peer?.name ?? 'The other person'
  const hasPeer = snap.peer !== null
  const dim = snap.status === 'reconnecting' || snap.status === 'peer-away'

  return (
    <div data-wide>
      {snap.sharing && (
        <div role='status' className='mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500 bg-amber-50 px-4 py-2.5'>
          <p className='flex items-center gap-2 text-sm font-medium'>
            <span aria-hidden className='size-2.5 animate-pulse rounded-full bg-amber-500 motion-reduce:animate-none' />
            You are sharing your screen{hasPeer ? ` with ${peerName}` : ''}
          </p>
          <button type='button' className='bg-primary text-primary-foreground hover:bg-primary/85 h-8 rounded-lg px-3 text-sm font-medium' onClick={() => link.current?.stopSharing()}>
            Stop sharing
          </button>
        </div>
      )}

      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='min-w-0'>
          <Link to='/team/work-sessions' className='text-muted-foreground hover:text-foreground text-sm'>
            ← Work Sessions
          </Link>
          <h1 className='mt-1 truncate text-2xl font-bold tracking-[-0.02em]'>{session.title}</h1>
        </div>
        <div className='flex flex-wrap items-center gap-3'>
          <StatusPill status={snap.status} />
          {isOwner && (
            <button type='button' className={quiet} onClick={() => setShowInvite(v => !v)} aria-expanded={showInvite}>
              Invite
            </button>
          )}
          {!snap.sharing && hasPeer && !snap.peer?.sharing && (
            <button type='button' className={primary} onClick={() => void share()}>
              Share screen
            </button>
          )}
          {isOwner &&
            (confirmEnd ? (
              <span className='flex items-center gap-2 text-sm'>
                End for everyone?
                <button type='button' className={quiet} onClick={() => setConfirmEnd(false)} disabled={ending}>
                  Keep going
                </button>
                <button type='button' className='bg-destructive text-primary-foreground h-9 rounded-lg px-3 text-sm font-medium disabled:opacity-50' onClick={() => void end()} disabled={ending}>
                  {ending ? 'Ending…' : 'End session'}
                </button>
              </span>
            ) : (
              <button type='button' className={quiet} onClick={() => setConfirmEnd(true)}>
                End session
              </button>
            ))}
        </div>
      </div>

      {(shareError || endError || snap.error) && (
        <p role='alert' className='text-destructive mt-3 text-sm'>
          {shareError ?? endError ?? snap.error}
        </p>
      )}

      {isOwner && showInvite && (
        <div className='mt-4 max-w-xl'>
          <InvitePanel sessionId={session.id} />
        </div>
      )}

      <div
        ref={stage}
        className={cn('bg-muted relative mt-4 flex items-center justify-center overflow-hidden rounded-xl border', full ? 'h-dvh rounded-none' : 'h-[calc(100dvh-13rem)] min-h-[22rem]')}
      >
        <video
          ref={video}
          autoPlay
          playsInline
          muted
          aria-label={`${peerName}'s shared screen`}
          onResize={e => setSize(`${e.currentTarget.videoWidth}×${e.currentTarget.videoHeight}`)}
          className={cn('size-full object-contain transition-opacity', showing ? (dim ? 'opacity-40' : 'opacity-100') : 'hidden')}
        />

        {showing && (
          <div className='absolute right-3 bottom-3 flex items-center gap-2'>
            {size && <span className='bg-background/90 text-muted-foreground rounded-md border px-2 py-1 text-xs'>{size}</span>}
            <button type='button' className={cn(quiet, 'bg-background/90')} onClick={toggleFull}>
              {full ? 'Exit full screen' : 'Full screen'}
            </button>
          </div>
        )}

        {showing && dim && (
          <p role='status' className='bg-background absolute top-3 left-1/2 -translate-x-1/2 rounded-lg border px-4 py-2 text-sm'>
            {snap.status === 'peer-away' ? `${peerName} has left the page. Waiting for them to come back.` : 'Connection lost. Reconnecting automatically…'}
          </p>
        )}

        {!showing && (
          <div className='max-w-md px-6 py-10 text-center'>
            {snap.status === 'joining' ? (
              <InlineLoading label='Opening the session' className='justify-center' />
            ) : snap.sharing ? (
              <>
                <p className='font-medium'>Your screen is being shared</p>
                <p className='text-muted-foreground mt-1 text-sm'>
                  {hasPeer ? `${peerName} can see it.` : 'Waiting for someone to join.'} It is not shown here, to avoid a mirror effect. Use the bar above to stop.
                </p>
              </>
            ) : !hasPeer ? (
              <>
                <p className='font-medium'>{snap.status === 'peer-away' ? 'The other person has left the page' : 'Waiting for the other person'}</p>
                <p className='text-muted-foreground mt-1 text-sm'>{isOwner ? 'Use Invite to send them a code or link.' : 'The session owner is not on the page yet.'}</p>
              </>
            ) : snap.status === 'failed' ? (
              <>
                <p className='text-destructive font-medium'>Could not connect directly</p>
                <p className='text-muted-foreground mt-1 text-sm'>
                  One of your networks is blocking direct connections (common on strict office or mobile networks). Still trying. Switching one of you to a different network usually fixes it.
                </p>
              </>
            ) : snap.peer?.sharing ? (
              <InlineLoading label={`Receiving ${peerName}'s screen`} className='justify-center' />
            ) : snap.status === 'connected' ? (
              <>
                <p className='font-medium'>Nobody is sharing yet</p>
                <p className='text-muted-foreground mt-1 text-sm'>Choose Share screen, then pick the window or screen to show.</p>
              </>
            ) : (
              <InlineLoading label={snap.status === 'reconnecting' ? 'Reconnecting' : 'Connecting'} className='justify-center' />
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default function WorkSessionPage() {
  const { id = '' } = useParams()
  const session = useAsync(() => getSession(id), [id])
  useTitle('Work Session · SAIRE')

  if (session.loading && !session.data) return <InlineLoading label='Opening session' />
  const data = session.data
  if (!data || !data.ok) {
    return (
      <p role='alert' className='text-destructive text-sm'>
        {data && !data.ok ? data.error : 'Could not load this session.'}
      </p>
    )
  }
  if (!data.value) {
    return (
      <div>
        <p className='font-medium'>Session not found</p>
        <p className='text-muted-foreground mt-1 text-sm'>It may not exist, or you may not be a member of it.</p>
        <Link to='/team/work-sessions' className='mt-4 inline-block text-sm underline'>
          Back to Work Sessions
        </Link>
      </div>
    )
  }
  if (data.value.status === 'completed') {
    return (
      <div>
        <Link to='/team/work-sessions' className='text-muted-foreground hover:text-foreground text-sm'>
          ← Work Sessions
        </Link>
        <h1 className='mt-1 text-2xl font-bold tracking-[-0.02em]'>{data.value.title}</h1>
        <p className='text-muted-foreground mt-4 text-sm'>This session has ended. Notes and captures will appear here once they are built.</p>
      </div>
    )
  }
  return <Room session={data.value} reload={session.reload} />
}
