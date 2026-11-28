import { Circle, Eraser, Highlighter, MousePointer2, MoveUpRight, Pencil, Pin, Square, Undo2, type LucideIcon } from 'lucide-react'

import type { Tool } from '@/lib/work-sessions/ink'
import { cn } from '@/lib/utils'

export const TOOLS: { tool: Tool; label: string; key: string; icon: LucideIcon }[] = [
  { tool: 'point', label: 'Point', key: 'V', icon: MousePointer2 },
  { tool: 'pen', label: 'Pen', key: 'P', icon: Pencil },
  { tool: 'highlighter', label: 'Highlighter', key: 'H', icon: Highlighter },
  { tool: 'arrow', label: 'Arrow', key: 'A', icon: MoveUpRight },
  { tool: 'box', label: 'Box', key: 'R', icon: Square },
  { tool: 'circle', label: 'Circle', key: 'O', icon: Circle },
]

const btn = 'inline-flex size-9 items-center justify-center rounded-lg transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring outline-none disabled:opacity-40'

type Props = {
  tool: Tool
  onTool: (t: Tool) => void
  keep: boolean
  onKeep: (k: boolean) => void
  onUndo: () => void
  onClear: () => void
  /** False when the sharer has switched drawing off for me. */
  canDraw: boolean
  /** Sharer only: let the other person draw. */
  allow?: boolean
  onAllow?: (a: boolean) => void
  /** Positioning. Defaults to the foot of the picture it sits on. */
  className?: string
}

/** Small floating toolbar at the foot of the picture. Point is the default, so nothing is drawn by accident. */
export function AnnotationToolbar({ tool, onTool, keep, onKeep, onUndo, onClear, canDraw, allow, onAllow, className }: Props) {
  return (
    <div role='toolbar' aria-label='Pointer and drawing tools' className={cn('bg-background/95 flex items-center gap-0.5 rounded-xl border p-1 shadow-sm', className ?? 'absolute bottom-3 left-1/2 -translate-x-1/2')}>
      {TOOLS.map(({ tool: t, label, key, icon: Icon }) => {
        const off = t !== 'point' && !canDraw
        return (
          <button
            key={t}
            type='button'
            className={cn(btn, tool === t && 'bg-primary text-primary-foreground hover:bg-primary/90')}
            aria-pressed={tool === t}
            aria-label={label}
            title={off ? 'Drawing is switched off' : `${label} (${key})`}
            disabled={off}
            onClick={() => onTool(t)}
          >
            <Icon className='size-4' aria-hidden />
          </button>
        )
      })}
      <span aria-hidden className='bg-border mx-1 h-5 w-px' />
      <button type='button' className={cn(btn, keep && 'bg-secondary')} aria-pressed={keep} aria-label='Keep drawings' title={keep ? 'Drawings stay until you undo or clear' : 'Drawings fade after a few seconds. Click to keep them'} disabled={!canDraw} onClick={() => onKeep(!keep)}>
        <Pin className='size-4' aria-hidden />
      </button>
      <button type='button' className={btn} aria-label='Undo last kept drawing' title='Undo (Ctrl+Z)' onClick={onUndo}>
        <Undo2 className='size-4' aria-hidden />
      </button>
      <button type='button' className={btn} aria-label='Clear my drawings' title='Clear my drawings' onClick={onClear}>
        <Eraser className='size-4' aria-hidden />
      </button>
      {onAllow && (
        <>
          <span aria-hidden className='bg-border mx-1 h-5 w-px' />
          <label className='flex cursor-pointer items-center gap-2 px-2 text-sm whitespace-nowrap'>
            <input type='checkbox' className='size-4 accent-current' checked={!!allow} onChange={e => onAllow(e.target.checked)} />
            Let them draw
          </label>
        </>
      )}
    </div>
  )
}
