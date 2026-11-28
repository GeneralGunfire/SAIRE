import { cn } from '@/lib/utils'

const TONES = ['#e9e2d0', '#dfe6e0', '#e3dde8', '#e8dcd8', '#d9e2e8', '#ebe5d3']
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)

/** A round initial for a person. The colour comes from their id, so it is the same everywhere. */
export function Avatar({ name, id, size = 32, className }: { name: string; id?: string; size?: number; className?: string }) {
  const initial = (name.trim()[0] ?? '?').toUpperCase()
  return (
    <span aria-hidden='true' className={cn('grid shrink-0 place-items-center rounded-full font-semibold text-[#2a2926]', className)} style={{ width: size, height: size, fontSize: size * 0.42, background: TONES[hash(id ?? name) % TONES.length] }}>
      {initial}
    </span>
  )
}
