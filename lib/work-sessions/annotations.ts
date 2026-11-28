// Annotation model, rendering and hit-testing. Adapted from the original screen-share project.
// Everything is stored in NORMALISED coordinates (0..1 of the shared frame), so it lines up on any screen size,
// and it renders identically on the live overlay and onto a captured image.

export type Tool = 'cursor' | 'pen' | 'highlighter' | 'arrow' | 'circle' | 'rect' | 'text' | 'eraser'
export type ShapeKind = 'pen' | 'highlighter' | 'arrow' | 'circle' | 'rect' | 'text'

export type Pt = { x: number; y: number }

export type Shape = {
  id: string
  authorId: string
  tool: ShapeKind
  color: string
  stroke: number
  points?: Pt[]
  start?: Pt
  end?: Pt
  text?: string
}

export const COLORS = [
  { name: 'Charcoal', hex: '#2A2926' },
  { name: 'Red', hex: '#DC2626' },
  { name: 'Amber', hex: '#D97706' },
  { name: 'Green', hex: '#16A34A' },
  { name: 'Blue', hex: '#2563EB' }
] as const

export const WEIGHTS = [
  { label: 'Thin', value: 0.0022 },
  { label: 'Medium', value: 0.0042 },
  { label: 'Thick', value: 0.0085 }
] as const

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
export const clampPt = (p: Pt): Pt => ({ x: clamp01(p.x), y: clamp01(p.y) })

// ---- database rows <-> shapes ---------------------------------------------------------------------------------
export type AnnotationRow = {
  id: string
  session_id: string
  author_id: string
  tool: ShapeKind
  color: string
  stroke: number
  data: { points?: Pt[]; start?: Pt; end?: Pt; text?: string }
  created_at: string
  deleted_at: string | null
}

export const rowToShape = (r: AnnotationRow): Shape => ({
  id: r.id,
  authorId: r.author_id,
  tool: r.tool,
  color: r.color,
  stroke: Number(r.stroke),
  ...r.data
})

export function shapeToData(s: Shape): AnnotationRow['data'] {
  if (s.tool === 'pen' || s.tool === 'highlighter') return { points: s.points ?? [] }
  if (s.tool === 'text') return { start: s.start, text: s.text }
  return { start: s.start, end: s.end }
}

// ---- where the shared frame sits inside its container (video is letterboxed with object-contain) -----------------
export function contentRect(boxW: number, boxH: number, videoW: number, videoH: number) {
  if (!videoW || !videoH || !boxW || !boxH) return { x: 0, y: 0, w: boxW, h: boxH }
  const scale = Math.min(boxW / videoW, boxH / videoH)
  const w = videoW * scale
  const h = videoH * scale
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h }
}

// ---- rendering -----------------------------------------------------------------------------------------------
export function renderShapes(ctx: CanvasRenderingContext2D, width: number, height: number, shapes: Shape[]) {
  for (const s of shapes) {
    ctx.save()
    const px = Math.max(1.5, s.stroke * width)

    if ((s.tool === 'pen' || s.tool === 'highlighter') && s.points?.length) {
      const pts = s.points
      ctx.strokeStyle = s.color
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.globalAlpha = s.tool === 'highlighter' ? 0.34 : 1
      ctx.lineWidth = s.tool === 'highlighter' ? px * 3.4 : px
      ctx.beginPath()
      ctx.moveTo(pts[0].x * width, pts[0].y * height)
      if (pts.length === 1) {
        ctx.lineTo(pts[0].x * width + 0.01, pts[0].y * height + 0.01)
      } else {
        for (let i = 1; i < pts.length - 1; i++) {
          const xc = ((pts[i].x + pts[i + 1].x) / 2) * width
          const yc = ((pts[i].y + pts[i + 1].y) / 2) * height
          ctx.quadraticCurveTo(pts[i].x * width, pts[i].y * height, xc, yc)
        }
        const last = pts[pts.length - 1]
        ctx.lineTo(last.x * width, last.y * height)
      }
      ctx.stroke()
    } else if (s.tool === 'arrow' && s.start && s.end) {
      const [x1, y1, x2, y2] = [s.start.x * width, s.start.y * height, s.end.x * width, s.end.y * height]
      ctx.strokeStyle = s.color
      ctx.fillStyle = s.color
      ctx.lineWidth = px
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
      const a = Math.atan2(y2 - y1, x2 - x1)
      const head = Math.max(12, px * 4.2)
      ctx.beginPath()
      ctx.moveTo(x2, y2)
      ctx.lineTo(x2 - head * Math.cos(a - Math.PI / 6), y2 - head * Math.sin(a - Math.PI / 6))
      ctx.lineTo(x2 - head * Math.cos(a + Math.PI / 6), y2 - head * Math.sin(a + Math.PI / 6))
      ctx.closePath()
      ctx.fill()
    } else if (s.tool === 'rect' && s.start && s.end) {
      ctx.strokeStyle = s.color
      ctx.lineWidth = px
      ctx.lineJoin = 'round'
      ctx.strokeRect(
        Math.min(s.start.x, s.end.x) * width,
        Math.min(s.start.y, s.end.y) * height,
        Math.abs(s.end.x - s.start.x) * width,
        Math.abs(s.end.y - s.start.y) * height
      )
    } else if (s.tool === 'circle' && s.start && s.end) {
      ctx.strokeStyle = s.color
      ctx.lineWidth = px
      ctx.beginPath()
      ctx.ellipse(
        ((s.start.x + s.end.x) / 2) * width,
        ((s.start.y + s.end.y) / 2) * height,
        Math.max(2, (Math.abs(s.end.x - s.start.x) * width) / 2),
        Math.max(2, (Math.abs(s.end.y - s.start.y) * height) / 2),
        0,
        0,
        Math.PI * 2
      )
      ctx.stroke()
    } else if (s.tool === 'text' && s.start && s.text) {
      const x = s.start.x * width
      const y = s.start.y * height
      const size = Math.max(14, Math.round(width * 0.015))
      ctx.font = `600 ${size}px Inter, system-ui, sans-serif`
      const lines = s.text.split('\n')
      const lh = size * 1.3
      const maxW = Math.max(...lines.map(l => ctx.measureText(l || ' ').width), 40)
      const padX = Math.round(size * 0.6)
      const padY = Math.round(size * 0.45)
      ctx.fillStyle = 'rgba(255,255,255,0.94)'
      ctx.strokeStyle = s.color
      ctx.lineWidth = Math.max(1.5, size * 0.1)
      ctx.beginPath()
      ctx.roundRect(x, y, maxW + padX * 2, lines.length * lh + padY * 2, 6)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = s.color
      ctx.textBaseline = 'top'
      lines.forEach((line, i) => ctx.fillText(line, x + padX, y + padY + i * lh))
    }
    ctx.restore()
  }
}

// ---- eraser hit-testing --------------------------------------------------------------------------------------
function distToSegment(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

export function hitShape(s: Shape, pt: Pt, tol = 0.022): boolean {
  if ((s.tool === 'pen' || s.tool === 'highlighter') && s.points) {
    if (s.points.length === 1) return Math.hypot(pt.x - s.points[0].x, pt.y - s.points[0].y) <= tol
    for (let i = 0; i < s.points.length - 1; i++) if (distToSegment(pt, s.points[i], s.points[i + 1]) <= tol) return true
    return false
  }
  if (s.tool === 'arrow' && s.start && s.end) return distToSegment(pt, s.start, s.end) <= tol
  if (s.tool === 'rect' && s.start && s.end) {
    const [x0, x1] = [Math.min(s.start.x, s.end.x), Math.max(s.start.x, s.end.x)]
    const [y0, y1] = [Math.min(s.start.y, s.end.y), Math.max(s.start.y, s.end.y)]
    const inX = pt.x >= x0 - tol && pt.x <= x1 + tol
    const inY = pt.y >= y0 - tol && pt.y <= y1 + tol
    return (Math.abs(pt.x - x0) <= tol && inY) || (Math.abs(pt.x - x1) <= tol && inY) || (Math.abs(pt.y - y0) <= tol && inX) || (Math.abs(pt.y - y1) <= tol && inX)
  }
  if (s.tool === 'circle' && s.start && s.end) {
    const rx = Math.max(0.01, Math.abs(s.end.x - s.start.x) / 2)
    const ry = Math.max(0.01, Math.abs(s.end.y - s.start.y) / 2)
    const n = ((pt.x - (s.start.x + s.end.x) / 2) / rx) ** 2 + ((pt.y - (s.start.y + s.end.y) / 2) / ry) ** 2
    return Math.abs(Math.sqrt(n) - 1) <= 0.18
  }
  if (s.tool === 'text' && s.start) {
    return pt.x >= s.start.x - 0.01 && pt.x <= s.start.x + 0.18 && pt.y >= s.start.y - 0.01 && pt.y <= s.start.y + 0.06
  }
  return false
}
