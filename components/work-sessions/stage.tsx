'use client'

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

import { clampPt, contentRect, hitShape, renderShapes, type Pt, type Shape } from '@/lib/work-sessions/annotations'
import type { useAnnotations } from './hooks/use-annotations'

type Ann = ReturnType<typeof useAnnotations>

type Props = {
  stream: MediaStream | null
  videoRef: RefObject<HTMLVideoElement | null>
  ann: Ann
  meId: string
  canAnnotate: boolean
  empty: React.ReactNode
}

/**
 * The shared screen plus the drawing layer. The video is letterboxed (`object-contain`), so the canvas is sized
 * and placed over exactly the visible picture. Annotations use 0..1 coordinates of that picture, which is what
 * makes them land in the same place on every participant's screen, at any window size.
 */
export function Stage({ stream, videoRef, ann, meId, canAnnotate, empty }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const drawing = useRef<{ shape: Shape | null; erased: Set<string> } | null>(null)
  const [rect, setRect] = useState({ x: 0, y: 0, w: 0, h: 0 })
  const [draft, setDraft] = useState<Shape | null>(null)
  const [erasing, setErasing] = useState<Set<string>>(new Set())
  const [textAt, setTextAt] = useState<Pt | null>(null)
  const [textValue, setTextValue] = useState('')

  // Show the stream.
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    v.srcObject = stream
    if (stream) void v.play().catch(() => {})
  }, [stream, videoRef])

  // Keep the drawing layer exactly over the visible picture.
  const measure = useCallback(() => {
    const box = boxRef.current
    const v = videoRef.current
    if (!box || !v) return
    setRect(contentRect(box.clientWidth, box.clientHeight, v.videoWidth, v.videoHeight))
  }, [videoRef])

  useEffect(() => {
    const box = boxRef.current
    const v = videoRef.current
    if (!box || !v) return
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    v.addEventListener('loadedmetadata', measure)
    v.addEventListener('resize', measure)
    measure()
    return () => {
      ro.disconnect()
      v.removeEventListener('loadedmetadata', measure)
      v.removeEventListener('resize', measure)
    }
  }, [measure, videoRef, stream])

  // Draw.
  useEffect(() => {
    const c = canvasRef.current
    if (!c || rect.w < 1) return
    const dpr = window.devicePixelRatio || 1
    c.width = Math.round(rect.w * dpr)
    c.height = Math.round(rect.h * dpr)
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, c.width, c.height)
    const remoteDrafts = Object.values(ann.drafts).filter(d => d.authorId !== meId)
    renderShapes(ctx, c.width, c.height, [...ann.shapes.filter(s => !erasing.has(s.id)), ...remoteDrafts, ...(draft ? [draft] : [])])
  }, [rect, ann.shapes, ann.drafts, draft, erasing, meId])

  const toPt = (e: React.PointerEvent): Pt => {
    const b = overlayRef.current!.getBoundingClientRect()
    return clampPt({ x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height })
  }

  const onDown = (e: React.PointerEvent) => {
    if (!canAnnotate || e.button !== 0) return
    const p = toPt(e)
    const t = ann.tool
    if (t === 'cursor') return
    if (t === 'text') {
      setTextAt(p)
      setTextValue('')
      return
    }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    if (t === 'eraser') {
      drawing.current = { shape: null, erased: new Set() }
      eraseAt(p)
      return
    }
    const shape: Shape = {
      id: crypto.randomUUID(), authorId: meId, tool: t, color: ann.color, stroke: ann.weight,
      ...(t === 'pen' || t === 'highlighter' ? { points: [p] } : { start: p, end: p })
    }
    drawing.current = { shape, erased: new Set() }
    setDraft(shape)
  }

  const eraseAt = (p: Pt) => {
    const d = drawing.current
    if (!d) return
    const hit = ann.shapes.find(s => !d.erased.has(s.id) && hitShape(s, p))
    if (hit) {
      d.erased.add(hit.id)
      setErasing(new Set(d.erased))
    }
  }

  const onMove = (e: React.PointerEvent) => {
    const p = toPt(e)
    if (ann.tool === 'cursor') {
      ann.moveCursor(p)
      return
    }
    const d = drawing.current
    if (!d) return
    if (ann.tool === 'eraser') return eraseAt(p)
    if (!d.shape) return
    const s = d.shape
    const next: Shape = s.points ? { ...s, points: [...s.points, p] } : { ...s, end: p }
    d.shape = next
    setDraft(next)
    ann.progress(next)
  }

  const onUp = () => {
    const d = drawing.current
    drawing.current = null
    if (!d) return
    if (ann.tool === 'eraser') {
      if (d.erased.size) ann.erase([...d.erased])
      setErasing(new Set())
      return
    }
    if (d.shape) {
      const s = d.shape
      const tiny = !s.points && s.start && s.end && Math.hypot(s.end.x - s.start.x, s.end.y - s.start.y) < 0.004
      if (tiny) ann.abandon(s.id)
      else ann.commit(s)
    }
    setDraft(null)
  }

  const commitText = () => {
    const text = textValue.trim()
    if (textAt && text) {
      ann.commit({ id: crypto.randomUUID(), authorId: meId, tool: 'text', color: ann.color, stroke: ann.weight, start: textAt, text })
    }
    setTextAt(null)
    setTextValue('')
  }

  const interactive = canAnnotate && !!stream
  const cursorStyle = !interactive ? 'default' : ann.tool === 'cursor' ? 'pointer' : ann.tool === 'text' ? 'text' : 'crosshair'

  return (
    <div ref={boxRef} className="bg-muted relative min-h-0 flex-1 overflow-hidden">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`absolute inset-0 size-full object-contain ${stream ? '' : 'hidden'}`}
        aria-label="Shared screen"
      />

      {!stream && <div className="absolute inset-0 grid place-items-center p-6">{empty}</div>}

      {stream && rect.w > 0 && (
        <div ref={overlayRef} className="absolute touch-none" style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}>
          <canvas ref={canvasRef} className="absolute inset-0 size-full" aria-hidden="true" />

          <div
            className="absolute inset-0"
            style={{ cursor: cursorStyle, pointerEvents: interactive ? 'auto' : 'none' }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onPointerLeave={() => ann.tool === 'cursor' && ann.moveCursor(null)}
          />

          {Object.entries(ann.cursors).map(([id, c]) => (
            <div key={id} className="pointer-events-none absolute" style={{ left: `${c.at.x * 100}%`, top: `${c.at.y * 100}%` }}>
              <span className="bg-primary absolute -top-1.5 -left-1.5 size-3 rounded-full ring-2 ring-white" />
              <span className="bg-primary text-primary-foreground absolute top-2 left-2 rounded px-1.5 py-0.5 text-[11px] whitespace-nowrap">{c.name}</span>
            </div>
          ))}

          {textAt && (
            <textarea
              autoFocus
              value={textValue}
              onChange={e => setTextValue(e.target.value)}
              onBlur={commitText}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  commitText()
                } else if (e.key === 'Escape') {
                  setTextAt(null)
                  setTextValue('')
                }
              }}
              placeholder="Type, then Enter"
              rows={2}
              aria-label="Annotation text"
              className="border-input absolute w-48 resize-none rounded-md border bg-white p-2 text-sm shadow-sm outline-none"
              style={{ left: `${textAt.x * 100}%`, top: `${textAt.y * 100}%`, borderColor: ann.color }}
            />
          )}
        </div>
      )}
    </div>
  )
}
