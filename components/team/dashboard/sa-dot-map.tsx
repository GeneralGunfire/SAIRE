import { GRATICULE, MAP_H, MAP_W, SA_MAP } from '@/lib/team/sa-map'

const toPath = (tier: 0 | 1 | 2) =>
  SA_MAP.dots
    .filter(d => d.tier === tier)
    .map(d => `M${d.x} ${d.y}h0`)
    .join('')

// Built once at module load. Three <path>s (one per brightness tier) draw ~700 dots, so the map is
// three DOM nodes, not hundreds, and costs nothing to animate.
const PATHS = { dim: toPath(0), mid: toPath(1), bright: toPath(2) }

/**
 * South Africa as a hex-packed dot matrix, generated from a hand-defined silhouette (lib/team/sa-map.ts).
 * Decorative identity element: nothing plotted here is SAIRE data. The three rings mark seats of government
 * for orientation only. Colours come from currentColor so it works on dark or light surfaces.
 */
export function SaDotMap({ className = '', accent = '#d97706', halo = '#f5f2ec' }: { className?: string; accent?: string; halo?: string }) {
  const pad = 14
  return (
    <svg
      viewBox={`${-pad} ${-pad} ${MAP_W + pad * 2 + 18} ${MAP_H + pad * 2}`}
      role='img'
      aria-label='Dot-matrix map of South Africa, decorative. Pretoria, Bloemfontein and Cape Town are marked for orientation.'
      className={className}
      fill='none'
    >
      {/* graticule */}
      <g stroke='currentColor' strokeOpacity={0.12} strokeWidth={0.5} strokeDasharray='1.5 3.5'>
        {GRATICULE.meridians.map(m => (
          <line key={m.label} x1={m.x} x2={m.x} y1={-pad + 6} y2={MAP_H + pad - 12} />
        ))}
        {GRATICULE.parallels.map(p => (
          <line key={p.label} x1={-pad + 6} x2={MAP_W + 6} y1={p.y} y2={p.y} />
        ))}
      </g>
      <g fill='currentColor' fillOpacity={0.4} fontSize={5.5} fontFamily='ui-monospace, Menlo, monospace' letterSpacing={0.6}>
        {GRATICULE.meridians.map(m => (
          <text key={m.label} x={m.x} y={MAP_H + pad - 3} textAnchor='middle'>
            {m.label}
          </text>
        ))}
        {GRATICULE.parallels.map(p => (
          <text key={p.label} x={MAP_W + 10} y={p.y + 2} textAnchor='start'>
            {p.label}
          </text>
        ))}
      </g>

      {/* dots */}
      <g stroke='currentColor' strokeLinecap='round' strokeWidth={3}>
        <path d={PATHS.dim} strokeOpacity={0.3} />
        <path d={PATHS.mid} strokeOpacity={0.6} className='dash-shimmer-a' />
        <path d={PATHS.bright} strokeOpacity={0.95} strokeWidth={3.4} className='dash-shimmer-b' />
      </g>

      {/* orientation rings */}
      {SA_MAP.refs.map((r, i) => (
        <g key={r.name}>
          <circle cx={r.x} cy={r.y} r={2.2} fill={accent} />
          <circle cx={r.x} cy={r.y} r={2.2} fill={accent} className='dash-ping' style={{ animationDelay: `${i * 0.9}s` }} />
          <circle cx={r.x} cy={r.y} r={5.5} stroke={accent} strokeWidth={0.7} strokeOpacity={0.8} />
          <text
            x={r.x + (r.anchor === 'start' ? 9 : -9)}
            y={r.y + 2}
            textAnchor={r.anchor}
            fill='currentColor'
            fillOpacity={0.85}
            fontSize={6}
            fontFamily='ui-monospace, Menlo, monospace'
            letterSpacing={0.8}
            stroke={halo}
            strokeWidth={3}
            paintOrder='stroke'
          >
            {r.name.toUpperCase()}
          </text>
        </g>
      ))}
    </svg>
  )
}
