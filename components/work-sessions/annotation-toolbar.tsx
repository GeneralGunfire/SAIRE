'use client'

import { Circle, Eraser, Highlighter, MoveUpRight, MousePointer2, Pen, Redo2, Square, Trash2, Type, Undo2 } from 'lucide-react'

import { COLORS, WEIGHTS, type Tool } from '@/lib/work-sessions/annotations'
import type { useAnnotations } from './hooks/use-annotations'
import { btn } from './ui'

type Ann = ReturnType<typeof useAnnotations>

const TOOLS: { id: Tool; label: string; icon: typeof Pen }[] = [
  { id: 'cursor', label: 'Pointer (shows your cursor to others)', icon: MousePointer2 },
  { id: 'pen', label: 'Pen', icon: Pen },
  { id: 'highlighter', label: 'Highlighter', icon: Highlighter },
  { id: 'arrow', label: 'Arrow', icon: MoveUpRight },
  { id: 'circle', label: 'Circle', icon: Circle },
  { id: 'rect', label: 'Rectangle', icon: Square },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'eraser', label: 'Eraser', icon: Eraser }
]

export function AnnotationToolbar({ ann, enabled, onClear }: { ann: Ann; enabled: boolean; onClear: () => void }) {
  return (
    <div role="toolbar" aria-label="Annotation tools" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-3 py-2">
      <div className="flex items-center gap-0.5">
        {TOOLS.map(t => (
          <button
            key={t.id}
            type="button"
            title={t.label}
            aria-label={t.label}
            aria-pressed={ann.tool === t.id}
            disabled={!enabled}
            onClick={() => ann.setTool(t.id)}
            className={`${btn.icon} ${ann.tool === t.id ? 'bg-muted ring-foreground/25 ring-1' : ''}`}
          >
            <t.icon className="size-4" />
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1.5" role="group" aria-label="Colour">
        {COLORS.map(c => (
          <button
            key={c.hex}
            type="button"
            title={c.name}
            aria-label={c.name}
            aria-pressed={ann.color === c.hex}
            disabled={!enabled}
            onClick={() => ann.setColor(c.hex)}
            className={`size-5 rounded-full border-2 transition disabled:opacity-40 ${ann.color === c.hex ? 'border-foreground scale-110' : 'border-white ring-1 ring-black/15'}`}
            style={{ backgroundColor: c.hex }}
          />
        ))}
      </div>

      <div className="flex items-center gap-1" role="group" aria-label="Line weight">
        {WEIGHTS.map(w => (
          <button
            key={w.label}
            type="button"
            title={w.label}
            aria-label={`${w.label} line`}
            aria-pressed={ann.weight === w.value}
            disabled={!enabled}
            onClick={() => ann.setWeight(w.value)}
            className={`${btn.icon} ${ann.weight === w.value ? 'bg-muted ring-foreground/25 ring-1' : ''}`}
          >
            <span className="bg-foreground block w-4 rounded-full" style={{ height: Math.max(1.5, w.value * 700) }} />
          </button>
        ))}
      </div>

      <div className="ml-auto flex items-center gap-0.5">
        <button type="button" title="Undo" aria-label="Undo" disabled={!enabled || !ann.canUndo} onClick={ann.undo} className={btn.icon}>
          <Undo2 className="size-4" />
        </button>
        <button type="button" title="Redo" aria-label="Redo" disabled={!enabled || !ann.canRedo} onClick={ann.redo} className={btn.icon}>
          <Redo2 className="size-4" />
        </button>
        <button type="button" title="Clear all annotations" aria-label="Clear all annotations" disabled={!enabled || ann.shapes.length === 0} onClick={onClear} className={btn.icon}>
          <Trash2 className="size-4" />
        </button>
      </div>
    </div>
  )
}
