import { useEffect, useRef } from 'react'

import type { InkBoard, Tool } from '@/lib/work-sessions/ink'
import { drawBoard } from '@/lib/work-sessions/ink-draw'
import { colorFor, contentRect, toNorm } from '@/lib/work-sessions/ink-math'

const POINTER_MS = 33

/**
 * A transparent canvas laid over the shared picture. It draws everyone's pointers and drawings and turns the
 * mouse, pen or finger into pointer positions (Point tool) or strokes (every other tool).
 * Positions are shared as fractions of the picture itself, so they line up whatever size each screen is.
 */
export function AnnotationLayer({
  board,
  video,
  tool,
  keep,
  fixed = false,
}: {
  board: InkBoard
  video: HTMLVideoElement | null
  tool: Tool
  keep: boolean
  /** Cover the whole browser window (the sharer's real page) instead of a video. Clicks pass through unless a drawing tool is active. */
  fixed?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef<string | null>(null)
  const lastSent = useRef(0)
  const canDraw = tool !== 'point' && board.canDraw()

  // Over the live page the canvas lets clicks through while pointing, so the page stays usable. The pointer
  // position is then read from the window instead.
  useEffect(() => {
    if (!fixed || canDraw) return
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
  }, [board, fixed, canDraw])

  // One frame loop: size the canvas, drop faded drawings, paint.
  useEffect(() => {
    let raf = 0
    const frame = () => {
      const c = canvas.current
      const ctx = c?.getContext('2d')
      if (c && ctx) {
        const dpr = window.devicePixelRatio || 1
        const w = c.clientWidth
        const h = c.clientHeight
        if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
          c.width = Math.round(w * dpr)
          c.height = Math.round(h * dpr)
        }
        ctx.clearRect(0, 0, c.width, c.height)
        board.prune()
        drawBoard(ctx, board, contentRect(w, h, video?.videoWidth ?? 0, video?.videoHeight ?? 0), dpr, performance.now())
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [board, video])

  function position(e: React.PointerEvent, clamp: boolean) {
    const c = canvas.current
    if (!c) return null
    const b = c.getBoundingClientRect()
    return toNorm(e.clientX - b.left, e.clientY - b.top, contentRect(b.width, b.height, video?.videoWidth ?? 0, video?.videoHeight ?? 0), clamp)
  }

  function onDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (tool === 'point' || e.button !== 0 || !board.canDraw()) return
    const p = position(e, false)
    if (!p) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drawing.current = board.begin(tool, colorFor(board.meId, board.meId, board.otherId), keep, p)
  }

  function onMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const now = performance.now()
    if (drawing.current) {
      const p = position(e, true)
      if (p) board.append(drawing.current, p)
    }
    if (now - lastSent.current < POINTER_MS) return
    lastSent.current = now
    const p = position(e, false)
    board.movePointer(p) // null when over the grey margin: hides the pointer for the other person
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
      style={{ cursor: canDraw ? 'crosshair' : 'default', pointerEvents: fixed && !canDraw ? 'none' : 'auto' }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onPointerLeave={() => board.movePointer(null)}
    />
  )
}
