import { useEffect, useReducer } from 'react'

import { annotate, useAnnotate } from '@/lib/work-sessions/annotate-store'
import type { InkBoard } from '@/lib/work-sessions/ink'
import { colorFor } from '@/lib/work-sessions/ink-math'
import { cn } from '@/lib/utils'

import { AnnotationLayer } from './annotation-layer'
import { AnnotationToolbar } from './annotation-toolbar'

/**
 * Pointing and drawing on the other person's shared screen (the viewer's side). Kept as its own component so a
 * tool change re-renders only this, not the whole session page.
 */
export function StageAnnotations({ board, video, peerName }: { board: InkBoard; video: HTMLVideoElement | null; peerName: string }) {
  const { annotating } = useAnnotate()
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  useEffect(() => board.subscribe(rerender), [board])

  const canDraw = board.canDraw()
  return (
    <>
      <AnnotationLayer board={board} video={video} />

      {annotating && <AnnotationToolbar canDraw={canDraw} autoColor={colorFor(board.meId, board.meId, board.otherId)} onUndo={() => board.undo()} onClear={() => board.clearMine()} />}

      <button
        type='button'
        aria-pressed={annotating}
        className={cn(
          'absolute top-3 left-3 inline-flex h-9 items-center rounded-lg border px-3 text-sm transition-colors',
          annotating ? 'bg-primary text-primary-foreground hover:bg-primary/90' : 'bg-background/90 hover:bg-muted',
        )}
        onClick={() => annotate.setAnnotating(!annotating)}
      >
        {annotating ? 'Annotating' : 'Annotate'}
      </button>

      {annotating && !canDraw && <p className='bg-background/90 text-muted-foreground absolute top-16 left-3 rounded-md border px-2 py-1 text-xs'>{peerName} has turned drawing off. You can still point.</p>}
    </>
  )
}
