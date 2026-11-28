import { useEffect, useRef, useState } from 'react'

import { Circle, Eraser, Highlighter, MousePointer2, MoveUpRight, Pencil, Pin, Settings2, Square, Undo2, type LucideIcon } from 'lucide-react'

import { annotate, FADE_CHOICES, PALETTE, useAnnotate, type Width } from '@/lib/work-sessions/annotate-store'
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
const pop = 'bg-background absolute bottom-full left-1/2 mb-2 -translate-x-1/2 rounded-xl border p-3 shadow-md'

/** A row of choices where exactly one is selected. */
function Choice<T extends string | number>({ label, value, options, onChange, disabled }: { label: string; value: T; options: { value: T; text: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div className={cn('mt-3 first:mt-0', disabled && 'opacity-50')}>
      <p className='text-muted-foreground mb-1 text-xs'>{label}</p>
      <div role='radiogroup' aria-label={label} className='flex gap-1'>
        {options.map(o => (
          <button
            key={String(o.value)}
            type='button'
            role='radio'
            aria-checked={value === o.value}
            disabled={disabled}
            className={cn('h-8 rounded-lg border px-3 text-sm', value === o.value ? 'bg-primary text-primary-foreground border-transparent' : 'hover:bg-muted')}
            onClick={() => onChange(o.value)}
          >
            {o.text}
          </button>
        ))}
      </div>
    </div>
  )
}

type Props = {
  /** False when the sharer has switched drawing off for me. */
  canDraw: boolean
  /** The colour "Auto" stands for: mine for this session. */
  autoColor: string
  onUndo: () => void
  onClear: () => void
  /** Sharer only: the "let them draw" rule. */
  sharer?: { allow: boolean; onAllow: (a: boolean) => void }
  /** Positioning. Defaults to the foot of the picture it sits on. */
  className?: string
}

/** The annotation panel. Point is the default tool, so nothing is drawn by accident. */
export function AnnotationToolbar({ canDraw, autoColor, onUndo, onClear, sharer, className }: Props) {
  const { tool, settings } = useAnnotate()
  const [open, setOpen] = useState<'color' | 'settings' | null>(null)
  const root = useRef<HTMLDivElement>(null)

  // Close a popover on outside click or Escape.
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(null)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  const shown = settings.color ?? autoColor
  const toggle = (which: 'color' | 'settings') => setOpen(o => (o === which ? null : which))

  return (
    <div ref={root} role='toolbar' aria-label='Pointer and drawing tools' className={cn('bg-background/95 flex items-center gap-0.5 rounded-xl border p-1 shadow-sm', className ?? 'absolute bottom-3 left-1/2 -translate-x-1/2')}>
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
            onClick={() => annotate.setTool(t)}
          >
            <Icon className='size-4' aria-hidden />
          </button>
        )
      })}

      <span aria-hidden className='bg-border mx-1 h-5 w-px' />

      <div className='relative'>
        <button type='button' className={btn} aria-label='Ink colour' aria-haspopup='true' aria-expanded={open === 'color'} title='Ink colour' onClick={() => toggle('color')}>
          <span className='size-5 rounded-full border-2 border-white shadow-[0_0_0_1px_var(--color-border)]' style={{ background: shown }} />
        </button>
        {open === 'color' && (
          <div className={pop}>
            <p className='text-muted-foreground mb-2 text-xs'>Ink colour</p>
            <div className='flex gap-1.5'>
              <button type='button' aria-label='Automatic: my colour' aria-pressed={settings.color === null} title='Automatic (my colour)' className={cn('h-8 rounded-lg border px-2 text-xs', settings.color === null && 'ring-2 ring-ring')} onClick={() => annotate.set({ color: null })}>
                Auto
              </button>
              {PALETTE.map(c => (
                <button
                  key={c.value}
                  type='button'
                  aria-label={c.name}
                  aria-pressed={settings.color === c.value}
                  title={c.name}
                  className={cn('size-8 rounded-full border', settings.color === c.value && 'ring-2 ring-ring ring-offset-2')}
                  style={{ background: c.value }}
                  onClick={() => annotate.set({ color: c.value })}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      <button type='button' className={cn(btn, settings.keep && 'bg-secondary')} aria-pressed={settings.keep} aria-label='Keep drawings' title={settings.keep ? 'Keeping drawings. Click to let them fade' : 'Drawings fade. Click to keep them'} disabled={!canDraw} onClick={() => annotate.set({ keep: !settings.keep })}>
        <Pin className='size-4' aria-hidden />
      </button>
      <button type='button' className={btn} aria-label='Undo last kept drawing' title='Undo (Ctrl+Z)' onClick={onUndo}>
        <Undo2 className='size-4' aria-hidden />
      </button>
      <button type='button' className={btn} aria-label='Clear my drawings' title='Clear my drawings' onClick={onClear}>
        <Eraser className='size-4' aria-hidden />
      </button>

      <span aria-hidden className='bg-border mx-1 h-5 w-px' />

      <div className='relative'>
        <button type='button' className={cn(btn, open === 'settings' && 'bg-secondary')} aria-label='Drawing settings' aria-haspopup='true' aria-expanded={open === 'settings'} title='Drawing settings' onClick={() => toggle('settings')}>
          <Settings2 className='size-4' aria-hidden />
        </button>
        {open === 'settings' && (
          <div className={cn(pop, 'w-72')}>
            <Choice label='Drawings' value={settings.keep ? 'keep' : 'fade'} options={[{ value: 'fade', text: 'Fade away' }, { value: 'keep', text: 'Keep' }]} onChange={v => annotate.set({ keep: v === 'keep' })} />
            <Choice label='Fade after' value={settings.holdSeconds} disabled={settings.keep} options={FADE_CHOICES.map(s => ({ value: s, text: `${s}s` }))} onChange={v => annotate.set({ holdSeconds: v })} />
            <Choice label='Line thickness' value={settings.width} options={[{ value: 'thin' as Width, text: 'Thin' }, { value: 'medium' as Width, text: 'Medium' }, { value: 'thick' as Width, text: 'Thick' }]} onChange={v => annotate.set({ width: v })} />
            <label className='mt-3 flex cursor-pointer items-center gap-2 text-sm'>
              <input type='checkbox' className='size-4 accent-current' checked={settings.labels} onChange={e => annotate.set({ labels: e.target.checked })} />
              Show names beside pointers
            </label>
            {sharer && (
              <label className='mt-2 flex cursor-pointer items-center gap-2 text-sm'>
                <input type='checkbox' className='size-4 accent-current' checked={sharer.allow} onChange={e => sharer.onAllow(e.target.checked)} />
                Let them draw
              </label>
            )}
            <p className='text-muted-foreground mt-3 text-xs'>Shortcuts: V P H A R O pick a tool. Esc returns to Point. Ctrl+Z undoes. Settings are remembered on this computer.</p>
          </div>
        )}
      </div>
    </div>
  )
}
