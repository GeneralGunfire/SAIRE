import { forwardRef, useMemo } from 'react'

import { describeChart, formatNumber, niceScale, type ChartModel } from '@/lib/data/charts'

const PALETTE = ['#1f1e1c', '#d97706', '#6b8e9b', '#a39d90', '#7a8450', '#9b5d4a', '#4b5d7a', '#c9bfa8']
const W = 760
const H = 380
const FONT = 'Inter, system-ui, sans-serif'

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** Which category labels to print so they do not collide. */
function thin(n: number, max: number): (i: number) => boolean {
  const every = Math.max(1, Math.ceil(n / max))
  return i => i % every === 0 || i === n - 1
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <title>{title}</title>
      {children}
    </>
  )
}

/**
 * Draws a ChartModel as SVG. The SVG has no external styles, so it can be exported as an image unchanged.
 * Bars and areas are drawn from zero (the model says so); every mark has a tooltip with its exact value.
 */
export const ChartView = forwardRef<SVGSVGElement, { model: ChartModel; stacked?: boolean }>(function ChartView({ model, stacked }, ref) {
  const body = useMemo(() => {
    if (model.error) return null
    if (model.type === 'scatter') return <Scatter m={model} />
    if (model.type === 'pie') return <Donut m={model} />
    if (model.type === 'hbar') return <HBar m={model} stacked={stacked} />
    if (model.type === 'line') return <Lines m={model} area={false} stacked={false} />
    if (model.type === 'area') return <Lines m={model} area stacked={!!stacked} />
    return <Bars m={model} stacked={stacked} hist={model.type === 'hist'} />
  }, [model, stacked])
  if (model.error) return <p role='alert' className='text-muted-foreground rounded-lg border border-dashed p-6 text-sm'>{model.error}</p>

  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} role='img' aria-label={describeChart(model)} xmlns='http://www.w3.org/2000/svg' style={{ width: '100%', height: 'auto', fontFamily: FONT, background: '#faf8f4' }}>
      <Frame title={model.title || describeChart(model)}>
        <rect width={W} height={H} fill='#faf8f4' />
        {model.title && <text x={20} y={22} fontSize={14} fontWeight={600} fill='#1f1e1c'>{short(model.title, 90)}</text>}
        {body}
      </Frame>
    </svg>
  )
})

const top = (m: ChartModel) => (m.title ? 40 : 16)

function Legend({ m, y }: { m: ChartModel; y: number }) {
  if (m.series.length < 2) return null
  let x = 20
  return (
    <g>
      {m.series.map((s, i) => {
        const w = Math.min(s.name.length, 22) * 6.2 + 28
        const el = (
          <g key={s.name} transform={`translate(${x},${y})`}>
            <rect width={10} height={10} rx={2} fill={PALETTE[i % PALETTE.length]} />
            <text x={15} y={9} fontSize={11} fill='#4a473f'>{short(s.name, 22)}</text>
          </g>
        )
        x += w
        return el
      })}
    </g>
  )
}

function Axes({ m, plot, scale, yTicks }: { m: ChartModel; plot: { l: number; r: number; t: number; b: number }; scale: { min: number; max: number; ticks: number[] }; yTicks: boolean }) {
  const y = (v: number) => plot.b - ((v - scale.min) / (scale.max - scale.min || 1)) * (plot.b - plot.t)
  return (
    <g>
      {yTicks && scale.ticks.map(t => (
        <g key={t}>
          <line x1={plot.l} x2={plot.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#6b675f' : '#e1dccf'} strokeWidth={t === 0 ? 1.2 : 1} />
          <text x={plot.l - 8} y={y(t) + 4} fontSize={11} textAnchor='end' fill='#6b675f'>{formatNumber(t, m.unit)}</text>
        </g>
      ))}
      {m.yLabel && <text transform={`translate(14,${(plot.t + plot.b) / 2}) rotate(-90)`} fontSize={11} textAnchor='middle' fill='#6b675f'>{short(m.yLabel, 40)}</text>}
      {m.xLabel && <text x={(plot.l + plot.r) / 2} y={H - 8} fontSize={11} textAnchor='middle' fill='#6b675f'>{short(m.xLabel, 50)}</text>}
    </g>
  )
}

function valuesRange(m: ChartModel, stacked: boolean, zero: boolean) {
  const all = m.series.flatMap(s => s.values).filter((v): v is number => v !== null)
  let min = Math.min(...all, zero ? 0 : Infinity)
  let max = Math.max(...all, zero ? 0 : -Infinity)
  if (stacked) {
    const sums = m.categories.map((_, i) => m.series.reduce((a, s) => a + Math.max(s.values[i] ?? 0, 0), 0))
    const negs = m.categories.map((_, i) => m.series.reduce((a, s) => a + Math.min(s.values[i] ?? 0, 0), 0))
    max = Math.max(...sums, 0)
    min = Math.min(...negs, 0)
  }
  return niceScale(min, max)
}

function Bars({ m, stacked, hist }: { m: ChartModel; stacked?: boolean; hist?: boolean }) {
  const plot = { l: 64, r: W - 16, t: top(m) + (m.series.length > 1 ? 22 : 0), b: H - (hist ? 52 : 64) }
  const scale = valuesRange(m, !!stacked && m.series.length > 1, true)
  const y = (v: number) => plot.b - ((v - scale.min) / (scale.max - scale.min || 1)) * (plot.b - plot.t)
  const n = m.categories.length
  const slot = (plot.r - plot.l) / Math.max(n, 1)
  const group = hist ? 1 : m.series.length
  const bw = hist ? slot : Math.min(48, (slot * 0.74) / (stacked ? 1 : group))
  const show = thin(n, 14)
  return (
    <g>
      <Legend m={m} y={top(m) + 2} />
      <Axes m={m} plot={plot} scale={scale} yTicks />
      {m.categories.map((c, i) => {
        const cx = plot.l + slot * i + slot / 2
        let pos = 0, neg = 0
        return (
          <g key={`${c}-${i}`}>
            {m.series.map((s, si) => {
              const v = s.values[i]
              if (v === null) return null
              let x = hist ? plot.l + slot * i : cx - (bw * (stacked ? 1 : group)) / 2 + (stacked ? 0 : si * bw)
              const base = stacked ? (v >= 0 ? pos : neg) : 0
              const y0 = y(base), y1 = y(base + v)
              if (stacked) { v >= 0 ? (pos += v) : (neg += v) }
              if (hist) x += 0
              return (
                <rect key={s.name} x={x} y={Math.min(y0, y1)} width={Math.max(bw - (hist ? 1 : 0), 1)} height={Math.max(Math.abs(y1 - y0), v === 0 ? 0 : 1)} fill={PALETTE[si % PALETTE.length]} rx={hist ? 0 : 1.5}>
                  <title>{`${c}${m.series.length > 1 ? `, ${s.name}` : ''}: ${formatNumber(v, m.unit)}`}</title>
                </rect>
              )
            })}
            {show(i) && <text x={cx} y={plot.b + 16} fontSize={10.5} textAnchor={n > 8 ? 'end' : 'middle'} fill='#4a473f' transform={n > 8 ? `rotate(-35 ${cx} ${plot.b + 16})` : undefined}>{short(c, hist ? 16 : 14)}</text>}
          </g>
        )
      })}
    </g>
  )
}

function HBar({ m, stacked }: { m: ChartModel; stacked?: boolean }) {
  const n = m.categories.length
  const labelW = Math.min(180, Math.max(...m.categories.map(c => Math.min(c.length, 28))) * 6.4 + 12)
  const plot = { l: labelW + 16, r: W - 24, t: top(m) + (m.series.length > 1 ? 22 : 0), b: H - 40 }
  const scale = valuesRange(m, !!stacked && m.series.length > 1, true)
  const x = (v: number) => plot.l + ((v - scale.min) / (scale.max - scale.min || 1)) * (plot.r - plot.l)
  const slot = (plot.b - plot.t) / Math.max(n, 1)
  const group = stacked ? 1 : m.series.length
  const bh = Math.min(26, (slot * 0.74) / group)
  return (
    <g>
      <Legend m={m} y={top(m) + 2} />
      {scale.ticks.map(t => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={plot.t} y2={plot.b} stroke={t === 0 ? '#6b675f' : '#e1dccf'} strokeWidth={t === 0 ? 1.2 : 1} />
          <text x={x(t)} y={plot.b + 16} fontSize={11} textAnchor='middle' fill='#6b675f'>{formatNumber(t, m.unit)}</text>
        </g>
      ))}
      {m.xLabel && <text transform={`translate(12,${(plot.t + plot.b) / 2}) rotate(-90)`} fontSize={11} textAnchor='middle' fill='#6b675f'>{short(m.xLabel, 30)}</text>}
      {m.yLabel && <text x={(plot.l + plot.r) / 2} y={H - 6} fontSize={11} textAnchor='middle' fill='#6b675f'>{short(m.yLabel, 50)}</text>}
      {m.categories.map((c, i) => {
        const cy = plot.t + slot * i + slot / 2
        let pos = 0
        return (
          <g key={`${c}-${i}`}>
            <text x={plot.l - 8} y={cy + 4} fontSize={11} textAnchor='end' fill='#4a473f'>{short(c, 28)}</text>
            {m.series.map((s, si) => {
              const v = s.values[i]
              if (v === null) return null
              const x0 = x(stacked ? pos : 0), x1 = x((stacked ? pos : 0) + v)
              if (stacked) pos += Math.max(v, 0)
              const yy = cy - (bh * group) / 2 + (stacked ? 0 : si * bh)
              return (
                <rect key={s.name} x={Math.min(x0, x1)} y={yy} width={Math.max(Math.abs(x1 - x0), v === 0 ? 0 : 1)} height={stacked ? bh * 1 : bh} fill={PALETTE[si % PALETTE.length]} rx={1.5}>
                  <title>{`${c}${m.series.length > 1 ? `, ${s.name}` : ''}: ${formatNumber(v, m.unit)}`}</title>
                </rect>
              )
            })}
          </g>
        )
      })}
    </g>
  )
}

function Lines({ m, area, stacked }: { m: ChartModel; area: boolean; stacked: boolean }) {
  const plot = { l: 64, r: W - 24, t: top(m) + (m.series.length > 1 ? 22 : 0), b: H - 64 }
  const scale = valuesRange(m, area && stacked && m.series.length > 1, area)
  const y = (v: number) => plot.b - ((v - scale.min) / (scale.max - scale.min || 1)) * (plot.b - plot.t)
  const n = m.categories.length
  const x = (i: number) => (n === 1 ? (plot.l + plot.r) / 2 : plot.l + (i / (n - 1)) * (plot.r - plot.l))
  const show = thin(n, 12)
  const cum = m.categories.map(() => 0)
  return (
    <g>
      <Legend m={m} y={top(m) + 2} />
      <Axes m={m} plot={plot} scale={scale} yTicks />
      {m.series.map((s, si) => {
        const color = PALETTE[si % PALETTE.length]
        const base = stacked ? [...cum] : m.categories.map(() => 0)
        const tops = s.values.map((v, i) => (v === null ? null : base[i] + v))
        if (stacked) s.values.forEach((v, i) => (cum[i] += v ?? 0))
        // draw runs, so a missing value is a visible gap and never an implied zero
        const runs: { i: number; v: number; b: number }[][] = []
        let cur: { i: number; v: number; b: number }[] = []
        tops.forEach((t, i) => { if (t === null) { if (cur.length) runs.push(cur); cur = [] } else cur.push({ i, v: t, b: base[i] }) })
        if (cur.length) runs.push(cur)
        return (
          <g key={s.name}>
            {runs.map((r, k) => (
              <g key={k}>
                {area && r.length > 1 && <path d={`M${x(r[0].i)},${y(r[0].b)} ${r.map(p => `L${x(p.i)},${y(p.v)}`).join(' ')} ${[...r].reverse().map(p => `L${x(p.i)},${y(p.b)}`).join(' ')} Z`} fill={color} fillOpacity={0.22} />}
                {r.length > 1 && <polyline points={r.map(p => `${x(p.i)},${y(p.v)}`).join(' ')} fill='none' stroke={color} strokeWidth={2} strokeLinejoin='round' />}
                {r.map(p => (
                  <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={n > 40 ? 1.5 : 3} fill={color}>
                    <title>{`${m.categories[p.i]}${m.series.length > 1 ? `, ${s.name}` : ''}: ${formatNumber(s.values[p.i] ?? 0, m.unit)}`}</title>
                  </circle>
                ))}
              </g>
            ))}
          </g>
        )
      })}
      {m.categories.map((c, i) => show(i) && <text key={`${c}-${i}`} x={x(i)} y={plot.b + 16} fontSize={10.5} textAnchor={n > 6 ? 'end' : 'middle'} fill='#4a473f' transform={n > 6 ? `rotate(-35 ${x(i)} ${plot.b + 16})` : undefined}>{short(c, 14)}</text>)}
    </g>
  )
}

function Donut({ m }: { m: ChartModel }) {
  const s = m.series[0]
  const total = s.values.reduce<number>((a, v) => a + (v ?? 0), 0)
  const cx = 230, cy = H / 2 + (m.title ? 12 : 0), R = 130, r = 74
  let angle = -Math.PI / 2
  return (
    <g>
      {m.categories.map((c, i) => {
        const v = s.values[i] ?? 0
        if (v <= 0) return null
        const a = (v / total) * Math.PI * 2
        const a0 = angle, a1 = angle + a
        angle = a1
        const large = a > Math.PI ? 1 : 0
        const p = (rad: number, ang: number) => `${cx + rad * Math.cos(ang)},${cy + rad * Math.sin(ang)}`
        const d = a >= Math.PI * 2 - 1e-6 ? `M${cx - R},${cy} A${R},${R} 0 1 1 ${cx + R},${cy} A${R},${R} 0 1 1 ${cx - R},${cy} M${cx - r},${cy} A${r},${r} 0 1 0 ${cx + r},${cy} A${r},${r} 0 1 0 ${cx - r},${cy} Z` : `M${p(R, a0)} A${R},${R} 0 ${large} 1 ${p(R, a1)} L${p(r, a1)} A${r},${r} 0 ${large} 0 ${p(r, a0)} Z`
        return (
          <path key={`${c}-${i}`} d={d} fill={PALETTE[i % PALETTE.length]} fillRule='evenodd' stroke='#faf8f4' strokeWidth={1.5}>
            <title>{`${c}: ${formatNumber(v, m.unit)} (${Math.round((v / total) * 1000) / 10}%)`}</title>
          </path>
        )
      })}
      <text x={cx} y={cy - 2} fontSize={22} fontWeight={600} textAnchor='middle' fill='#1f1e1c'>{formatNumber(total, m.unit)}</text>
      <text x={cx} y={cy + 18} fontSize={11} textAnchor='middle' fill='#6b675f'>{short(s.name, 22)}, total</text>
      <g transform={`translate(430,${Math.max(60, cy - m.categories.length * 11)})`}>
        {m.categories.slice(0, 14).map((c, i) => (
          <g key={`${c}-${i}`} transform={`translate(0,${i * 22})`}>
            <rect width={11} height={11} rx={2} fill={PALETTE[i % PALETTE.length]} />
            <text x={18} y={10} fontSize={11.5} fill='#1f1e1c'>{short(c, 26)} <tspan fill='#6b675f'>{total ? `${Math.round(((s.values[i] ?? 0) / total) * 1000) / 10}%` : ''}</tspan></text>
          </g>
        ))}
        {m.categories.length > 14 && <text y={14 * 22 + 10} fontSize={11} fill='#6b675f'>and {m.categories.length - 14} more</text>}
      </g>
    </g>
  )
}

function Scatter({ m }: { m: ChartModel }) {
  const plot = { l: 64, r: W - 24, t: top(m), b: H - 52 }
  const xs = m.points.map(p => p.x), ys = m.points.map(p => p.y)
  const sx = niceScale(Math.min(...xs), Math.max(...xs)), sy = niceScale(Math.min(...ys), Math.max(...ys))
  const px = (v: number) => plot.l + ((v - sx.min) / (sx.max - sx.min || 1)) * (plot.r - plot.l)
  const py = (v: number) => plot.b - ((v - sy.min) / (sy.max - sy.min || 1)) * (plot.b - plot.t)
  return (
    <g>
      {sy.ticks.map(t => (
        <g key={`y${t}`}>
          <line x1={plot.l} x2={plot.r} y1={py(t)} y2={py(t)} stroke='#e1dccf' />
          <text x={plot.l - 8} y={py(t) + 4} fontSize={11} textAnchor='end' fill='#6b675f'>{formatNumber(t)}</text>
        </g>
      ))}
      {sx.ticks.map(t => (
        <g key={`x${t}`}>
          <line x1={px(t)} x2={px(t)} y1={plot.t} y2={plot.b} stroke='#efeadd' />
          <text x={px(t)} y={plot.b + 16} fontSize={11} textAnchor='middle' fill='#6b675f'>{formatNumber(t)}</text>
        </g>
      ))}
      <text x={(plot.l + plot.r) / 2} y={H - 8} fontSize={11} textAnchor='middle' fill='#6b675f'>{short(m.xLabel, 50)}</text>
      <text transform={`translate(14,${(plot.t + plot.b) / 2}) rotate(-90)`} fontSize={11} textAnchor='middle' fill='#6b675f'>{short(m.yLabel, 40)}</text>
      {m.points.map((p, i) => (
        <circle key={i} cx={px(p.x)} cy={py(p.y)} r={m.points.length > 500 ? 2 : 3.5} fill='#1f1e1c' fillOpacity={0.55}>
          <title>{`${m.xLabel}: ${formatNumber(p.x)}, ${m.yLabel}: ${formatNumber(p.y)}`}</title>
        </circle>
      ))}
    </g>
  )
}

/** Downloads the chart as an SVG file or a PNG image. */
export async function exportChart(svg: SVGSVGElement, name: string, format: 'svg' | 'png') {
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('width', String(W))
  clone.setAttribute('height', String(H))
  const xml = new XMLSerializer().serializeToString(clone)
  const file = name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'chart'
  const save = (blob: Blob, ext: string) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${file}.${ext}`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  if (format === 'svg') return save(new Blob([xml], { type: 'image/svg+xml' }), 'svg')
  const img = new Image()
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }))
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('The chart could not be turned into an image.')); img.src = url })
  const canvas = document.createElement('canvas')
  canvas.width = W * 2
  canvas.height = H * 2
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#faf8f4'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  URL.revokeObjectURL(url)
  await new Promise<void>((res, rej) => canvas.toBlob(b => (b ? (save(b, 'png'), res()) : rej(new Error('The image could not be created.'))), 'image/png'))
}
