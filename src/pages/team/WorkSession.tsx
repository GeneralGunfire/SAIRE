import { useCallback, useEffect, useReducer, useState } from 'react'

import { Link, useParams } from 'react-router-dom'

import { InlineLoading } from '@/components/ui/loading'
import { AnnotationLayer } from '@/components/work-sessions/annotation-layer'
import { AnnotationToolbar } from '@/components/work-sessions/annotation-toolbar'
import { InvitePanel } from '@/components/work-sessions/invite-panel'
import { useMe } from '@/lib/auth/auth'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { cn } from '@/lib/utils'
import { useActiveSession } from '@/lib/work-sessions/active'
import { endSession, getSession, type WorkSession } from '@/lib/work-sessions/api'
import { STATUS_LABEL } from '@/lib/work-sessions/link-status'
import type { ShareResult, Snapshot } from '@/lib/work-sessions/peer'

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
  const { snap, board, join, leave, share: startShare, stopSharing, annotating, setAnnotating, tool, setTool, keep, setKeep } = useActiveSession()
  const isOwner = session.owner_id === me.id

  const [shareError, setShareError] = useState<string | null>(null)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [ending, setEnding] = useState(false)
  const [endError, setEndError] = useState<string | null>(null)
  const [showInvite, setShowInvite] = useState(false)
  const [size, setSize] = useState<string | null>(null)
  const [full, setFull] = useState(false)
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null)
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null)
  const [, rerender] = useReducer((n: number) => n + 1, 0)

  useTitle(snap.sharing ? '● Sharing your screen · SAIRE' : `${session.title} · SAIRE`)

  // Join (or re-attach to) this session. Leaving the page does NOT end the connection; Leave and End do.
  useEffect(() => {
    join({ id: session.id, title: session.title })
  }, [join, session.id, session.title])

  useEffect(() => board?.subscribe(rerender), [board])

  const source = snap.peer?.sharing && snap.remote ? snap.remote : null
  const showing = source !== null

  useEffect(() => {
    if (!videoEl) return
    videoEl.srcObject = source
    if (source) void videoEl.play().catch(() => undefined)
    else setSize(null)
  }, [videoEl, source])

  useEffect(() => {
    const onFs = () => setFull(document.fullscreenElement === stageEl)
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [stageEl])

  // Notice when the owner ends the session.
  useEffect(() => {
    const t = setInterval(reload, 10_000)
    return () => clearInterval(t)
  }, [reload])

  const share = useCallback(
    async (mode: 'tab' | 'other') => {
    setShareError(null)
    const r = await startShare(mode)
    if (r && !r.ok) setShareError(SHARE_ERRORS[r.reason])
    },
    [startShare],
  )

  async function end() {
    setEnding(true)
    setEndError(null)
    stopSharing()
    const r = await endSession(session.id)
    if (r.ok) {
      leave()
      return reload()
    }
    setEnding(false)
    setConfirmEnd(false)
    setEndError(r.error)
  }

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void stageEl?.requestFullscreen?.()
  }

  const peerName = snap.peer?.name ?? 'The other person'
  const hasPeer = snap.peer !== null
  const dim = snap.status === 'reconnecting' || snap.status === 'peer-away'
  const canDraw = board?.canDraw() ?? false
  // Pointing is always on. Drawing tools only apply while Annotate is on and drawing is allowed.
  const activeTool = annotating && canDraw ? tool : 'point'
  const onTab = snap.localSurface === 'browser'

  return (
    <div data-wide>
      {snap.sharing && (
        <div role='status' className='mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500 bg-amber-50 px-4 py-2.5'>
          <p className='flex items-center gap-2 text-sm font-medium'>
            <span aria-hidden className='size-2.5 animate-pulse rounded-full bg-amber-500 motion-reduce:animate-none' />
            You are sharing your screen{hasPeer ? ` with ${peerName}` : ''}
          </p>
          <div className='flex items-center gap-2'>
            <button type='button' className='bg-primary text-primary-foreground hover:bg-primary/85 h-8 rounded-lg px-3 text-sm font-medium' onClick={stopSharing}>
              Stop sharing
            </button>
          </div>
        </div>
      )}

      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='min-w-0'>
          <Link to='/team/work-sessions' className='text-muted-foreground hover:text-foreground text-sm'>
            ← All sessions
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
            <>
              <button type='button' className={primary} onClick={() => void share('tab')}>
                Share this tab
              </button>
              <button type='button' className={quiet} onClick={() => void share('other')}>
                Share a window or screen
              </button>
            </>
          )}
          {!isOwner && (
            <button type='button' className={quiet} onClick={() => { leave(); window.history.back() }}>
              Leave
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
      {snap.sharing && !onTab && (
        <p className='text-muted-foreground mt-3 text-sm'>You are sharing a window or screen, so drawings only appear for {hasPeer ? peerName : 'the other person'}. Share this tab instead to see their pointer and drawings on your own pages.</p>
      )}

      {isOwner && showInvite && (
        <div className='mt-4 max-w-xl'>
          <InvitePanel sessionId={session.id} />
        </div>
      )}

      <div
        ref={setStageEl}
        className={cn('bg-muted relative mt-4 flex items-center justify-center overflow-hidden rounded-xl border', full ? 'h-dvh rounded-none' : 'h-[calc(100dvh-13rem)] min-h-[22rem]')}
      >
        <video
          ref={setVideoEl}
          autoPlay
          playsInline
          muted
          aria-label={`${peerName}'s shared screen`}
          onResize={e => setSize(`${e.currentTarget.videoWidth}×${e.currentTarget.videoHeight}`)}
          className={cn('size-full object-contain transition-opacity', showing ? (dim ? 'opacity-40' : 'opacity-100') : 'hidden')}
        />

        {showing && board && <AnnotationLayer board={board} video={videoEl} tool={activeTool} keep={keep} />}

        {showing && board && annotating && (
          <AnnotationToolbar
            tool={activeTool}
            onTool={setTool}
            keep={keep}
            onKeep={setKeep}
            onUndo={() => board.undo()}
            onClear={() => board.clearMine()}
            canDraw={canDraw}
            allow={board.allow}
          />
        )}

        {showing && board && (
          <button
            type='button'
            aria-pressed={annotating}
            className={cn(quiet, 'absolute top-3 left-3', annotating ? 'bg-primary text-primary-foreground hover:bg-primary/90' : 'bg-background/90')}
            onClick={() => setAnnotating(!annotating)}
          >
            {annotating ? 'Annotating' : 'Annotate'}
          </button>
        )}

        {showing && (
          <div className='absolute top-3 right-3 flex items-center gap-2'>
            {size && <span className='bg-background/90 text-muted-foreground rounded-md border px-2 py-1 text-xs'>{size}</span>}
            <button type='button' className={cn(quiet, 'bg-background/90')} onClick={toggleFull}>
              {full ? 'Exit full screen' : 'Full screen'}
            </button>
          </div>
        )}

        {showing && annotating && !canDraw && !snap.sharing && (
          <p className='bg-background/90 text-muted-foreground absolute top-16 left-3 rounded-md border px-2 py-1 text-xs'>{peerName} has turned drawing off. You can still point.</p>
        )}

        {showing && dim && (
          <p role='status' className='bg-background absolute top-14 left-1/2 -translate-x-1/2 rounded-lg border px-4 py-2 text-sm'>
            {snap.status === 'peer-away' ? `${peerName} has left the page. Waiting for them to come back.` : 'Connection lost. Reconnecting automatically…'}
          </p>
        )}

        {!showing && (
          <div className='max-w-md px-6 py-10 text-center'>
            {snap.status === 'joining' ? (
              <InlineLoading label='Opening the session' className='justify-center' />
            ) : snap.sharing ? (
              <>
                <p className='font-medium'>{onTab ? 'You are sharing this tab' : 'Your screen is being shared'}</p>
                <p className='text-muted-foreground mt-1 text-sm'>
                  {onTab
                    ? `${hasPeer ? peerName : 'They'} see${hasPeer ? 's' : ''} whichever SAIRE page you open. Go to the page you want to show. Use Annotate (bottom right) to draw on it; their pointer and drawings appear on your page.`
                    : `${hasPeer ? `${peerName} can` : 'Someone can'} see the window or screen you chose.`}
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
                <p className='text-muted-foreground mt-1 text-sm'>Choose Share this tab (best for drawing), or share a window or screen.</p>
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
  const { leave, session: active } = useActiveSession()
  useTitle('Work Session · SAIRE')

  const ended = session.data?.ok && session.data.value?.status === 'completed'
  useEffect(() => {
    if (ended && active?.id === id) leave()
  }, [ended, active?.id, id, leave])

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
          ← All sessions
        </Link>
        <h1 className='mt-1 text-2xl font-bold tracking-[-0.02em]'>{data.value.title}</h1>
        <p className='text-muted-foreground mt-4 text-sm'>This session has ended. Notes and captures will appear here once they are built.</p>
      </div>
    )
  }
  return <Room session={data.value} reload={session.reload} />
}
