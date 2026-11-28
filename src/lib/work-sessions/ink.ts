import { isGone, type Pt } from './ink-math'

/**
 * The shared drawing board for one session: pointers and drawings, sent peer to peer over the data channels.
 * Nothing here touches the database. Drawings fade by default; "keep" holds one until it is undone or cleared.
 *
 * Who may draw: the person sharing always can. The other person can while the sharer has drawing switched on.
 * (Both are signed-in team members; this is a courtesy control between colleagues, not a security boundary.)
 */

export type Tool = 'point' | 'pen' | 'highlighter' | 'arrow' | 'box' | 'circle'
export type DrawTool = Exclude<Tool, 'point'>

export type Msg =
  | { t: 'ptr'; x: number; y: number }
  | { t: 'off' }
  | { t: 'b'; id: string; tool: DrawTool; color: string; keep: boolean; p: Pt; hold?: number; w?: number }
  | { t: 'a'; id: string; pts: Pt[] }
  | { t: 'e'; id: string }
  | { t: 'x'; id: string }
  | { t: 'clear' }
  | { t: 'perm'; allow: boolean }
  | { t: 'baked'; on: boolean }

/** `hold`: how long it stays solid after it is finished (ms). `w`: line thickness multiplier. Both chosen by the drawer. */
export type Stroke = { id: string; owner: string; tool: DrawTool; color: string; keep: boolean; pts: Pt[]; endedAt: number | null; hold: number; w: number }
export type StrokeStyle = { hold?: number; w?: number }
export type Pointer = { x: number; y: number; at: number }

const DEFAULT_HOLD = 3500
const MAX_POINTS = 1500
const MAX_STROKES = 200
const FLUSH_MS = 20
const isShape = (t: DrawTool) => t === 'arrow' || t === 'box' || t === 'circle'

const num = (n: unknown) => typeof n === 'number' && Number.isFinite(n)
const okPt = (p: unknown): p is Pt => !!p && num((p as Pt).x) && num((p as Pt).y)
const clamp = (n: number) => Math.min(1, Math.max(0, n))
const within = (n: unknown, lo: number, hi: number, fallback: number) => (num(n) ? Math.min(hi, Math.max(lo, n as number)) : fallback)
const pt = (p: Pt): Pt => ({ x: clamp(p.x), y: clamp(p.y) })

export class InkBoard {
  readonly strokes = new Map<string, Stroke>()
  readonly pointers = new Map<string, Pointer>()
  readonly names = new Map<string, string>()
  /** May the person who is not sharing draw? Decided by the sharer. */
  allow = true
  sharerId: string | null = null
  otherId: string | null = null
  /**
   * True while the sharer is sharing their own tab with the drawing overlay on their page. Their drawings are
   * then already part of the video, so the viewer must not draw them a second time.
   */
  baked = false

  private pending = new Map<string, Pt[]>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private mine: string[] = []
  private seq = 0
  private listeners = new Set<() => void>()
  private drawListeners = new Set<() => void>()

  constructor(
    readonly meId: string,
    private readonly send: (m: Msg, lossy: boolean) => void,
    private readonly now: () => number = () => performance.now(),
  ) {}

  subscribe(fn: () => void) {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  private changed() {
    this.listeners.forEach(f => f())
    this.emitDraw()
  }

  /** Cheap notification for the canvas: something to paint changed. (React state uses subscribe.) */
  subscribeDraw(fn: () => void) {
    this.drawListeners.add(fn)
    return () => void this.drawListeners.delete(fn)
  }
  private emitDraw() {
    this.drawListeners.forEach(f => f())
  }

  canDraw(): boolean {
    return this.sharerId === this.meId || this.allow
  }
  private accepts(from: string): boolean {
    return from === this.sharerId || this.allow
  }

  // ---------------------------------------------------------------- incoming

  receive(from: string, raw: unknown) {
    if (!raw || typeof raw !== 'object') return
    this.apply(from, raw as Msg)
    this.emitDraw()
  }

  private apply(from: string, m: Msg) {
    switch (m.t) {
      case 'ptr':
        if (num(m.x) && num(m.y)) this.pointers.set(from, { x: clamp(m.x), y: clamp(m.y), at: this.now() })
        break
      case 'off':
        this.pointers.delete(from)
        break
      case 'b':
        if (!this.accepts(from) || typeof m.id !== 'string' || !okPt(m.p)) break
        if (!['pen', 'highlighter', 'arrow', 'box', 'circle'].includes(m.tool)) break
        this.strokes.set(m.id, { id: m.id, owner: from, tool: m.tool, color: /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#2563eb', keep: !!m.keep, pts: [pt(m.p)], endedAt: null, hold: within(m.hold, 1000, 30000, DEFAULT_HOLD), w: within(m.w, 0.5, 3, 1) })
        this.trim()
        this.changed()
        break
      case 'a': {
        const s = this.strokes.get(m.id)
        if (!s || s.owner !== from || !Array.isArray(m.pts)) break
        const add = m.pts.filter(okPt).map(pt)
        if (isShape(s.tool)) {
          if (add.length) s.pts = [s.pts[0], add[add.length - 1]]
        } else if (s.pts.length < MAX_POINTS) {
          s.pts.push(...add)
        }
        break
      }
      case 'e': {
        const s = this.strokes.get(m.id)
        if (s && s.owner === from) s.endedAt = this.now()
        break
      }
      case 'x': {
        const s = this.strokes.get(m.id)
        if (s && s.owner === from) this.strokes.delete(m.id)
        break
      }
      case 'clear':
        for (const [id, s] of this.strokes) if (s.owner === from) this.strokes.delete(id)
        break
      case 'perm':
        if (from === this.sharerId || (this.sharerId === null && from !== this.meId)) {
          this.allow = !!m.allow
          this.changed()
        }
        break
      case 'baked':
        if (from === this.sharerId || (this.sharerId === null && from !== this.meId)) {
          this.baked = !!m.on
          this.changed()
        }
        break
    }
  }

  // ---------------------------------------------------------------- outgoing

  begin(tool: DrawTool, color: string, keep: boolean, p: Pt, style: StrokeStyle = {}): string | null {
    if (!this.canDraw()) return null
    const id = `${this.meId.slice(0, 6)}-${(this.seq++).toString(36)}-${Math.floor(this.now()).toString(36)}`
    const hold = within(style.hold, 1000, 30000, DEFAULT_HOLD)
    const w = within(style.w, 0.5, 3, 1)
    this.strokes.set(id, { id, owner: this.meId, tool, color, keep, pts: [pt(p)], endedAt: null, hold, w })
    this.trim()
    this.send({ t: 'b', id, tool, color, keep, p: pt(p), hold, w }, false)
    this.changed()
    return id
  }

  append(id: string, p: Pt) {
    const s = this.strokes.get(id)
    if (!s || s.owner !== this.meId) return
    const q = pt(p)
    if (isShape(s.tool)) {
      s.pts = [s.pts[0], q]
      this.pending.set(id, [q])
    } else if (s.pts.length < MAX_POINTS) {
      s.pts.push(q)
      this.pending.set(id, [...(this.pending.get(id) ?? []), q])
    }
    this.timer ??= setTimeout(() => this.flush(), FLUSH_MS)
    this.emitDraw()
  }

  private flush() {
    this.timer = null
    for (const [id, pts] of this.pending) this.send({ t: 'a', id, pts }, false)
    this.pending.clear()
  }

  end(id: string) {
    const s = this.strokes.get(id)
    if (!s) return
    this.flush()
    s.endedAt = this.now()
    this.send({ t: 'e', id }, false)
    if (s.keep) this.mine.push(id)
    this.emitDraw()
  }

  /** Remove my most recent kept drawing. */
  undo(): boolean {
    while (this.mine.length) {
      const id = this.mine.pop()!
      if (this.strokes.delete(id)) {
        this.send({ t: 'x', id }, false)
        this.emitDraw()
        return true
      }
    }
    return false
  }

  clearMine() {
    for (const [id, s] of this.strokes) if (s.owner === this.meId) this.strokes.delete(id)
    this.mine = []
    this.send({ t: 'clear' }, false)
    this.emitDraw()
  }

  movePointer(p: Pt | null) {
    this.send(p ? { t: 'ptr', x: p.x, y: p.y } : { t: 'off' }, true)
  }

  /** Sharer only. */
  setAllow(allow: boolean) {
    if (this.sharerId !== this.meId) return
    this.allow = allow
    this.send({ t: 'perm', allow }, false)
    this.changed()
  }

  /** Sharer only: say whether my drawings are already inside the video I share. */
  setBaked(on: boolean) {
    if (this.sharerId !== this.meId || this.baked === on) return
    this.baked = on
    this.send({ t: 'baked', on }, false)
    this.changed()
  }

  /** Tell a newly connected partner the current rules. */
  announce() {
    if (this.sharerId !== this.meId) return
    this.send({ t: 'perm', allow: this.allow }, false)
    this.send({ t: 'baked', on: this.baked }, false)
  }

  /** Called every frame by the renderer. */
  prune() {
    const now = this.now()
    for (const [id, s] of this.strokes) if (isGone(s, now)) this.strokes.delete(id)
    for (const [id, p] of this.pointers) if (now - p.at > 2500) this.pointers.delete(id)
  }

  private trim() {
    while (this.strokes.size > MAX_STROKES) {
      const first = this.strokes.keys().next().value
      if (first === undefined) break
      this.strokes.delete(first)
    }
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer)
    this.listeners.clear()
    this.drawListeners.clear()
  }
}
