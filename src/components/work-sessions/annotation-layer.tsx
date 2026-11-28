import { useEffect, useRef } from 'react'

import { useAnnotate, WIDTHS } from '@/lib/work-sessions/annotate-store'
import type { InkBoard } from '@/lib/work-sessions/ink'
import { drawBoard } from '@/lib/work-sessions/ink-draw'
import { colorFor, contentRect, toNorm } from '@/lib/work-sessions/ink-math'

const POINTER_MS = 20

/**
 * A transparent canvas laid over the shared picture (or, with `fixed`, over the whole browser window). It draws
 * everyone's pointers and drawings and turns the mouse, pen or finger into pointer positions (Point tool) or
 * strokes (every other tool). Positions are shared as fractions of the picture, so they line up on any screen.
 *
 * It repaints only when something changes or is still fading, and sleeps otherwise, so an idle overlay costs
 * nothing (and does not make the screen capture work harder).
 */
export function AnnotationLayer({ board, video, fixed = false }: { board: InkBoard; video: HTMLVideoElement | null; fixed?: boolean }) {
  const { annotating, tool: chosen, settings } = useAnnotate()
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef<string | null>(null)
  const lastSent = useRef(0)
  const wake = useRef<() => void>(() => undefined)

  // Drawing tools apply only while the panel is on and drawing is allowed. Otherwise this is just pointing.
  const tool = annotating && board.canDraw() ? chosen : 'point'
  const drawingTool = tool !== 'point'

  useEffect(() => {
    let raf = 0
    const paint = () => {
      raf = 0
      const c = canvas.current
      const ctx = c?.getContext('2d')
      if (!c || !ctx) return
      const dpr = window.devicePixelRatio || 1
      const w = c.clientWidth
      const h = c.clientHeight
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr)
        c.height = Math.round(h * dpr)
      }
      ctx.clearRect(0, 0, c.width, c.height)
      board.prune()
      drawBoard(ctx, board, contentRect(w, h, video?.videoWidth ?? 0, video?.videoHeight ?? 0), dpr, performance.now(), settings.labels)
      // Keep animating only while something is on screen (fading drawings, a pointer that is about to fade).
      if (board.strokes.size > 0 || board.pointers.size > 0) raf = requestAnimationFrame(paint)
    }
    wake.current = () => {
      if (!raf) raf = requestAnimationFrame(paint)
    }
    const off = board.subscribeDraw(wake.current)
    const ro = new ResizeObserver(() => wake.current())
    if (canvas.current) ro.observe(canvas.current)
    video?.addEventListener('resize', wake.current)
    wake.current()
    return () => {
      off()
      ro.disconnect()
      video?.removeEventListener('resize', wake.current)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [board, video, settings.labels])

  // Over the live page the canvas lets clicks through while pointing, so the page stays usable. The pointer
  // position is then read from the window instead.
  useEffect(() => {
    if (!fixed || drawingTool) return
    const move = (e: PointerEvent) => {
      const now = performance.now()
      if (now - lastSent.current < POINTER_MS) return
      lastSent.current = now
      board.movePointer({ x: Math.min(1, Math.max(0, e.clientX / window.innerWidth)), y: Math.min(1, Math.max(0, e.clientY / window.innerHeight)) })
    }
    const leave = () => board.movePointer(null)
    window.addEventListener('pointermove', move)
    document.documentElement.addEventListener('pointerleave', leave)
    return () => {
      window.removeEventListener('pointermove', move)
      document.documentElement.removeEventListener('pointerleave', leave)
    }
  }, [board, fixed, drawingTool])

  function position(e: React.PointerEvent, clamp: boolean) {
    const c = canvas.current
    if (!c) return null
    const b = c.getBoundingClientRect()
    return toNorm(e.clientX - b.left, e.clientY - b.top, contentRect(b.width, b.height, video?.videoWidth ?? 0, video?.videoHeight ?? 0), clamp)
  }

  function onDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingTool || e.button !== 0) return
    const p = position(e, false)
    if (!p) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const color = settings.color ?? colorFor(board.meId, board.meId, board.otherId)
    drawing.current = board.begin(tool, color, settings.keep, p, { hold: settings.holdSeconds * 1000, w: WIDTHS[settings.width] })
  }

  function onMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (drawing.current) {
      const p = position(e, true)
      if (p) board.append(drawing.current, p)
    }
    const now = performance.now()
    if (now - lastSent.current < POINTER_MS) return
    lastSent.current = now
    board.movePointer(position(e, false)) // null over the grey margin: hides the pointer for the other person
  }

  function finish() {
    if (drawing.current) board.end(drawing.current)
    drawing.current = null
  }

  return (
    <canvas
      ref={canvas}
      aria-hidden
      className={fixed ? 'fixed inset-0 z-[60] size-full touch-none' : 'absolute inset-0 size-full touch-none'}
      style={{ cursor: drawingTool ? 'crosshair' : 'default', pointerEvents: fixed && !drawingTool ? 'none' : 'auto' }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onPointerLeave={() => board.movePointer(null)}
    />
  )
}
