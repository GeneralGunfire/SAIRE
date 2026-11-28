import type { InkBoard, Stroke } from './ink'
import { arrowBarbs, colorFor, fromNorm, strokeAlpha, type Rect } from './ink-math'

/** Draws every drawing and pointer onto a canvas. `rect` is where the shared picture sits inside the canvas (CSS px). */
export function drawBoard(ctx: CanvasRenderingContext2D, board: InkBoard, rect: Rect, dpr: number, now: number, labels = true) {
  ctx.save()
  ctx.scale(dpr, dpr)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // The sharer's own drawings are already in the video when their overlay is on; do not draw them twice.
  const skip = board.baked && board.sharerId !== null && board.sharerId !== board.meId ? board.sharerId : null
  for (const s of board.strokes.values()) if (s.owner !== skip) drawStroke(ctx, s, rect, strokeAlpha(s, now))
  for (const [owner, p] of board.pointers) {
    const age = now - p.at
    drawPointer(ctx, fromNorm(p, rect), colorFor(board.meId, owner, board.otherId), labels ? (board.names.get(owner) ?? 'Team member') : '', age > 1500 ? Math.max(0, 1 - (age - 1500) / 1000) : 1)
  }
  ctx.restore()
}

/** Each drawing's outline, remembered until the drawing changes or the picture is resized. */
const shapes = new WeakMap<Stroke, { key: string; path: Path2D }>()

function shapeOf(s: Stroke, r: Rect): Path2D | null {
  const key = `${s.pts.length}|${r.x}|${r.y}|${r.w}|${r.h}`
  const hit = shapes.get(s)
  if (hit && hit.key === key) return hit.path
  const path = new Path2D()
  const pts = s.pts.map(p => fromNorm(p, r))
  if (s.tool === 'pen' || s.tool === 'highlighter') {
    path.moveTo(pts[0].x, pts[0].y)
    if (pts.length === 1) path.lineTo(pts[0].x + 0.01, pts[0].y)
    for (let i = 1; i < pts.length - 1; i++) {
      // Smooth the line through the midpoints of neighbouring samples.
      path.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2)
    }
    if (pts.length > 1) path.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y)
  } else if (pts.length > 1) {
    const [a, b] = pts
    if (s.tool === 'box') {
      path.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y))
    } else if (s.tool === 'circle') {
      path.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2 || 1, Math.abs(b.y - a.y) / 2 || 1, 0, 0, Math.PI * 2)
    } else {
      const [l, rr] = arrowBarbs(a, b, Math.max(12, Math.max(r.w, 1) * 0.018))
      path.moveTo(a.x, a.y)
      path.lineTo(b.x, b.y)
      path.moveTo(l.x, l.y)
      path.lineTo(b.x, b.y)
      path.lineTo(rr.x, rr.y)
    }
  } else {
    return null
  }
  shapes.set(s, { key, path })
  return path
}

function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, r: Rect, alpha: number) {
  if (alpha <= 0 || s.pts.length === 0) return
  const path = shapeOf(s, r)
  if (!path) return
  ctx.globalAlpha = alpha * (s.tool === 'highlighter' ? 0.35 : 1)
  ctx.strokeStyle = s.color
  ctx.lineWidth = Math.max(2, Math.max(r.w, 1) * (s.tool === 'highlighter' ? 0.018 : 0.004) * s.w)
  ctx.stroke(path)
  ctx.globalAlpha = 1
}

/** A named dot, like a laser pointer. A white ring keeps it visible on any background. */
function drawPointer(ctx: CanvasRenderingContext2D, p: { x: number; y: number }, color: string, name: string, alpha: number) {
  if (alpha <= 0) return
  ctx.globalAlpha = alpha
  ctx.beginPath()
  ctx.arc(p.x, p.y, 9, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(p.x, p.y, 6, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  if (!name) {
    ctx.globalAlpha = 1
    return
  }
  ctx.font = '600 12px Inter, system-ui, sans-serif'
  const w = ctx.measureText(name).width + 14
  const x = p.x + 12
  const y = p.y + 10
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(x, y, w, 22, 6)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'middle'
  ctx.fillText(name, x + 7, y + 11.5)
  ctx.globalAlpha = 1
}
