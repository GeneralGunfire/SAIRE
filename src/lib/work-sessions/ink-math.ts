/** Pure geometry and timing for annotations. Coordinates are shared as 0..1 of the shared picture, so they line up on any screen size. */

export type Pt = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }

/** Where a picture of size vw×vh lands inside a box bw×bh when it is fitted without cropping (letterboxed). */
export function contentRect(bw: number, bh: number, vw: number, vh: number): Rect {
  if (!(vw > 0 && vh > 0 && bw > 0 && bh > 0)) return { x: 0, y: 0, w: Math.max(bw, 0), h: Math.max(bh, 0) }
  const s = Math.min(bw / vw, bh / vh)
  const w = vw * s
  const h = vh * s
  return { x: (bw - w) / 2, y: (bh - h) / 2, w, h }
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/** Box pixels to 0..1 of the picture. Outside the picture: null, or clamped to its edge when `clamp` is set. */
export function toNorm(px: number, py: number, r: Rect, clamp = false): Pt | null {
  if (r.w <= 0 || r.h <= 0) return null
  const x = (px - r.x) / r.w
  const y = (py - r.y) / r.h
  if (!clamp && (x < 0 || x > 1 || y < 0 || y > 1)) return null
  return { x: clamp01(x), y: clamp01(y) }
}

export function fromNorm(p: Pt, r: Rect): Pt {
  return { x: r.x + p.x * r.w, y: r.y + p.y * r.h }
}

/** Drawings that are not kept stay fully visible for HOLD_MS after they are finished, then fade over FADE_MS. */
export const HOLD_MS = 3500
export const FADE_MS = 1000

export function strokeAlpha(s: { keep: boolean; endedAt: number | null; hold?: number }, now: number): number {
  if (s.keep || s.endedAt === null) return 1
  const t = now - s.endedAt - (s.hold ?? HOLD_MS)
  if (t <= 0) return 1
  return Math.max(0, 1 - t / FADE_MS)
}

export const isGone = (s: { keep: boolean; endedAt: number | null; hold?: number }, now: number) => strokeAlpha(s, now) <= 0

/** Each person gets a colour automatically: the two people in a session always differ, and each sees the same pairing. */
export const COLORS = ['#2563eb', '#c026d3'] as const
export function colorFor(meId: string, ownerId: string, otherId: string | null): string {
  if (!otherId) return ownerId === meId ? COLORS[0] : COLORS[1]
  const [first] = [meId, otherId].sort()
  return ownerId === first ? COLORS[0] : COLORS[1]
}

/** The two barbs of an arrow head at `to`, in the same space as the inputs. */
export function arrowBarbs(from: Pt, to: Pt, size: number): [Pt, Pt] {
  const a = Math.atan2(to.y - from.y, to.x - from.x)
  const barb = (d: number): Pt => ({ x: to.x - size * Math.cos(a + d), y: to.y - size * Math.sin(a + d) })
  return [barb(0.5), barb(-0.5)]
}
