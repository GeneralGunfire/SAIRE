/**
 * Custom South Africa silhouette, defined by hand as a simplified [lon, lat] boundary (clockwise from the
 * Orange River mouth), with Lesotho cut out as an enclave and the Eswatini notch on the north-east border.
 * It is an artistic, simplified outline for a dot-matrix visual, not survey-grade data.
 *
 * The dot grid is generated from it by point-in-polygon tests, so the picture is built, not downloaded.
 * Everything here is deterministic (no Math.random) so server and client always agree.
 */
type Pt = readonly [number, number]

const OUTLINE: Pt[] = [
  [16.45, -28.62], [17.1, -28.2], [17.6, -28.75], [18.3, -28.9], [19.0, -28.75], [19.6, -28.65], [20.0, -28.4],
  [20.0, -24.77], [20.4, -25.3], [20.65, -26.2], [20.85, -26.8], [21.6, -26.75], [22.3, -26.3], [23.0, -25.9],
  [24.0, -25.6], [25.0, -25.7], [25.8, -25.6], [26.4, -24.6], [27.0, -23.65], [28.0, -22.6], [29.0, -22.2],
  [29.4, -22.1], [30.0, -22.3], [31.0, -22.3], [31.3, -22.4], [31.5, -23.0], [31.9, -23.9], [31.98, -24.5],
  [31.97, -25.45], [31.98, -25.96], [31.5, -25.84], [31.0, -25.75], [30.8, -26.2], [30.8, -26.8], [31.0, -27.1],
  [31.5, -27.3], [32.0, -26.85], [32.89, -26.85], [32.9, -27.6], [32.4, -28.4], [32.1, -28.8], [31.05, -29.87],
  [30.4, -30.75], [29.5, -31.6], [27.9, -33.0], [25.6, -33.97], [24.8, -34.2], [23.05, -34.05], [22.1, -34.18],
  [20.0, -34.83], [18.47, -34.35], [18.4, -33.9], [17.95, -33.0], [18.3, -32.1], [16.87, -29.25]
]

const LESOTHO: Pt[] = [
  [28.0, -28.6], [28.7, -28.9], [29.4, -29.2], [29.2, -29.9], [28.6, -30.5], [28.0, -30.65], [27.3, -30.3],
  [27.0, -29.6], [27.4, -29.2]
]

/** Quiet reference points (seats of government). Plotted for orientation only, not as SAIRE data. */
export const REFERENCE_POINTS = [
  { name: 'Pretoria', lon: 28.19, lat: -25.75, anchor: 'start' as const },
  { name: 'Bloemfontein', lon: 26.2, lat: -29.12, anchor: 'end' as const },
  { name: 'Cape Town', lon: 18.42, lat: -33.92, anchor: 'start' as const }
]

const LON0 = 16.3
const LAT0 = -22.0
const COS = 0.875 // cos(29°S): keeps the country's proportions
const SCALE = 20
const STEP = 0.3 // dot pitch in degrees of latitude
const ROW = STEP * 0.866 // hex-packed rows

export const MAP_W = Math.ceil((33.1 - LON0) * COS * SCALE)
export const MAP_H = Math.ceil((34.95 + LAT0) * SCALE)

const project = ([lon, lat]: Pt): Pt => [(lon - LON0) * COS * SCALE, (LAT0 - lat) * SCALE]

function inside(p: Pt, poly: Pt[]) {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

function distToEdges(p: Pt, polys: Pt[][]) {
  let best = Infinity
  for (const poly of polys) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, ay] = poly[j]
      const [bx, by] = poly[i]
      const dx = bx - ax
      const dy = by - ay
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1)))
      best = Math.min(best, Math.hypot(p[0] - (ax + t * dx), p[1] - (ay + t * dy)))
    }
  }
  return best
}

// Small deterministic hash -> [0,1)
const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return s - Math.floor(s)
}

export type Dot = { x: number; y: number; tier: 0 | 1 | 2 }

function build() {
  const outline = OUTLINE.map(project)
  const hole = LESOTHO.map(project)
  const dots: Dot[] = []
  const rows = Math.ceil(MAP_H / (ROW * SCALE)) + 1
  const pitch = STEP * SCALE

  for (let r = 0; r < rows; r++) {
    const y = r * ROW * SCALE
    const offset = r % 2 ? pitch / 2 : 0
    for (let x = offset; x < MAP_W; x += pitch) {
      const p: Pt = [x, y]
      if (!inside(p, outline) || inside(p, hole)) continue
      const edge = distToEdges(p, [outline, hole])
      // Dots hugging the coastline/borders are brighter so the silhouette reads at a glance;
      // a soft top-left "light" and per-dot hash give the interior depth.
      const light = 1 - (x / MAP_W) * 0.35 - (y / MAP_H) * 0.25
      const n = hash(r, x)
      const score = (edge < pitch * 0.9 ? 0.5 : 0) + light * 0.35 + n * 0.55
      dots.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, tier: score > 0.95 ? 2 : score > 0.6 ? 1 : 0 })
    }
  }

  const refs = REFERENCE_POINTS.map(rp => {
    const [px, py] = project([rp.lon, rp.lat])
    const nearest = dots.reduce((a, d) => (Math.hypot(d.x - px, d.y - py) < Math.hypot(a.x - px, a.y - py) ? d : a), dots[0])
    return { ...rp, x: nearest.x, y: nearest.y }
  })
  return { dots, refs }
}

export const SA_MAP = build()

/** Faint graticule (reference lines), projected with the same transform as the dots. */
export const GRATICULE = {
  meridians: [20, 25, 30].map(lon => ({ label: `${lon}°E`, x: Math.round((lon - LON0) * COS * SCALE * 10) / 10 })),
  parallels: [24, 27, 30, 33].map(lat => ({ label: `${lat}°S`, y: Math.round((lat + LAT0) * SCALE * 10) / 10 }))
}
