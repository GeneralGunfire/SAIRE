import { useEffect, useReducer } from 'react'

import { Pencil } from 'lucide-react'

import { useActiveSession } from '@/lib/work-sessions/active'
import { annotate, useAnnotate } from '@/lib/work-sessions/annotate-store'
import { colorFor } from '@/lib/work-sessions/ink-math'
import { cn } from '@/lib/utils'

import { AnnotationLayer } from './annotation-layer'
import { AnnotationToolbar, TOOLS } from './annotation-toolbar'

/**
 * For the person sharing. Lives over every team page, so pointing and drawing work on whatever page you are on
 * (Investigations, Studio, anything), not only on the session page.
 *
 *  - Other people's pointer and drawings appear on your real page. When you share THIS TAB the browser captures
 *    them too, so they are part of the picture the other person sees.
 *  - A drawing panel can be switched on and off with the Annotate button. While a drawing tool is selected the
 *    page underneath will not receive clicks; choose Point (or press Esc) to use the page normally again.
 *  - Sharing a different window or the whole screen cannot show drawings on your screen (a web page can only draw
 *    on itself), so the panel says so and offers to switch to sharing this tab.
 */
export function LiveOverlay() {
  const { session, snap, board, stopSharing, share } = useActiveSession()
  const { annotating } = useAnnotate()
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  useEffect(() => board?.subscribe(rerender), [board])

  // Shortcuts: V P H A R O pick a tool, Esc returns to Point, Ctrl+Z undoes. Only while the panel is on.
  useEffect(() => {
    if (!board || !session) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (board.undo()) e.preventDefault()
        return
      }
      if (!annotating || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Escape') return annotate.setTool('point')
      const hit = TOOLS.find(t => t.key.toLowerCase() === e.key.toLowerCase())
      if (hit && board.canDraw()) annotate.setTool(hit.tool)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [board, session, annotating])

  // Starting a share always begins with drawing off, so the page underneath keeps working until you choose.
  const sharing = snap.sharing
  useEffect(() => {
    if (sharing) annotate.reset()
  }, [sharing])

  if (!session || !board || !sharing) return null

  const onTab = snap.localSurface === 'browser'

  return (
    <>
      {onTab && <AnnotationLayer board={board} video={null} fixed />}

      <button
        type='button'
        aria-pressed={annotating}
        onClick={() => annotate.setAnnotating(!annotating)}
        className={cn(
          'fixed right-4 bottom-4 z-[70] inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-medium shadow-sm transition-colors',
          annotating ? 'bg-primary text-primary-foreground' : 'bg-background hover:bg-muted',
        )}
      >
        <Pencil className='size-4' aria-hidden />
        {annotating ? 'Annotating' : 'Annotate'}
      </button>

      {annotating && onTab && (
        <AnnotationToolbar
          className='fixed bottom-4 left-1/2 z-[70] -translate-x-1/2'
          autoColor={colorFor(board.meId, board.meId, board.otherId)}
          onUndo={() => board.undo()}
          onClear={() => board.clearMine()}
          canDraw
          sharer={{ allow: board.allow, onAllow: a => board.setAllow(a) }}
        />
      )}

      {annotating && !onTab && (
        <div role='status' className='bg-background fixed right-4 bottom-16 z-[70] max-w-xs rounded-xl border p-4 text-sm shadow-sm'>
          <p className='font-medium'>Drawing cannot show on your screen</p>
          <p className='text-muted-foreground mt-1'>
            You are sharing a window or the whole screen. A web page can only draw on itself. Share this tab instead and their pointer and drawings appear on whichever SAIRE page you are on.
          </p>
          <button
            type='button'
            className='bg-primary text-primary-foreground hover:bg-primary/85 mt-3 h-9 rounded-lg px-3 text-sm font-medium'
            onClick={() => {
              stopSharing()
              void share('tab')
            }}
          >
            Share this tab instead
          </button>
        </div>
      )}
    </>
  )
}
