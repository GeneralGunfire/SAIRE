import { Check } from 'lucide-react'

import { useReader } from '@/lib/reader/library'
import { DEFAULT_PREFS, LINE_HEIGHTS, READ_FONTS, SIZE_LABELS, SIZES, THEME_KEYS, THEMES, WIDTHS } from '@/lib/reader/prefs'
import { FONTS } from '@/lib/story/model'
import { cn } from '@/lib/utils'

const group = 'text-r-muted mb-2 text-[0.7rem] font-semibold tracking-[0.14em] uppercase'
const seg = (on: boolean) => cn('h-9 flex-1 rounded-md border px-2 text-sm font-medium transition-colors', on ? 'bg-r-fg text-r-bg border-transparent' : 'border-r-line hover:bg-r-surface')

/** Everything a reader can change about how the site looks and reads. Changes apply at once and are remembered. */
export function PrefsPanel({ compact = false }: { compact?: boolean }) {
  const { prefs, setPrefs, remote } = useReader()
  const switches: [keyof typeof prefs, string, string][] = [
    ['progress', 'Reading progress bar', 'A thin line at the top of an article showing how far you are.'],
    ['focus', 'Focus mode', 'Fades the paragraphs you are not pointing at.'],
    ['hyphens', 'Hyphenate long words', 'Fewer ragged lines in narrow columns.'],
  ]
  return (
    <div className='space-y-6'>
      <div>
        <p className={group}>Background</p>
        <div className={cn('grid gap-2', compact ? 'grid-cols-3' : 'grid-cols-3 sm:grid-cols-6')} role='radiogroup' aria-label='Background'>
          {THEME_KEYS.map(k => {
            const t = THEMES[k]
            const on = prefs.theme === k
            return (
              <button key={k} type='button' role='radio' aria-checked={on} title={t.hint} onClick={() => setPrefs({ theme: k })}
                className={cn('relative flex flex-col items-center gap-1.5 rounded-lg border p-2 text-xs font-medium transition-shadow', on ? 'border-r-accent ring-r-accent ring-1' : 'border-r-line')}>
                <span className='grid h-9 w-full place-items-center rounded-md border text-sm font-semibold' style={{ background: t.bg, color: t.fg, borderColor: t.line }}>Aa</span>
                {t.label}
                {on && <Check className='bg-r-accent absolute top-1 right-1 size-3.5 rounded-full p-0.5 text-white' aria-hidden='true' />}
              </button>
            )
          })}
        </div>
      </div>

      <div>
        <p className={group}>Typeface</p>
        <div className='grid grid-cols-2 gap-2 sm:grid-cols-3' role='radiogroup' aria-label='Typeface'>
          {READ_FONTS.map(f => (
            <button key={f} type='button' role='radio' aria-checked={prefs.font === f} onClick={() => setPrefs({ font: f })}
              className={cn('rounded-lg border px-3 py-2.5 text-left transition-colors', prefs.font === f ? 'border-r-accent ring-r-accent ring-1' : 'border-r-line hover:bg-r-surface')} style={{ fontFamily: FONTS[f].stack }}>
              <span className='block text-lg leading-none'>Ag</span>
              <span className='mt-1 block text-xs'>{FONTS[f].label}</span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className={group}>Text size · {SIZE_LABELS[prefs.size]}</p>
        <div className='flex items-center gap-3'>
          <button type='button' aria-label='Smaller text' disabled={prefs.size === 0} onClick={() => setPrefs({ size: prefs.size - 1 })} className='border-r-line hover:bg-r-surface grid size-9 place-items-center rounded-md border text-sm font-semibold disabled:opacity-40'>A</button>
          <input type='range' aria-label='Text size' min={0} max={SIZES.length - 1} step={1} value={prefs.size} onChange={e => setPrefs({ size: Number(e.target.value) })} className='accent-r-accent flex-1' />
          <button type='button' aria-label='Larger text' disabled={prefs.size === SIZES.length - 1} onClick={() => setPrefs({ size: prefs.size + 1 })} className='border-r-line hover:bg-r-surface grid size-9 place-items-center rounded-md border text-xl font-semibold disabled:opacity-40'>A</button>
        </div>
      </div>

      <div className='grid gap-4 sm:grid-cols-2'>
        <div>
          <p className={group}>Line spacing</p>
          <div className='flex gap-1.5' role='radiogroup' aria-label='Line spacing'>
            {(Object.keys(LINE_HEIGHTS) as (keyof typeof LINE_HEIGHTS)[]).map(k => <button key={k} type='button' role='radio' aria-checked={prefs.lh === k} className={seg(prefs.lh === k)} onClick={() => setPrefs({ lh: k })}>{k === 'snug' ? 'Tight' : k === 'normal' ? 'Normal' : 'Airy'}</button>)}
          </div>
        </div>
        <div>
          <p className={group}>Column width</p>
          <div className='flex gap-1.5' role='radiogroup' aria-label='Column width'>
            {(Object.keys(WIDTHS) as (keyof typeof WIDTHS)[]).map(k => <button key={k} type='button' role='radio' aria-checked={prefs.width === k} className={seg(prefs.width === k)} onClick={() => setPrefs({ width: k })}>{k === 'narrow' ? 'Narrow' : k === 'normal' ? 'Medium' : 'Wide'}</button>)}
          </div>
        </div>
      </div>

      <div className='space-y-3'>
        {switches.map(([k, label, hint]) => (
          <label key={k} className='flex cursor-pointer items-start gap-3 text-sm'>
            <input type='checkbox' className='accent-r-accent mt-1 size-4' checked={prefs[k] as boolean} onChange={e => setPrefs({ [k]: e.target.checked })} />
            <span><span className='font-medium'>{label}</span><span className='text-r-muted block text-xs'>{hint}</span></span>
          </label>
        ))}
      </div>

      <div className='border-r-line flex flex-wrap items-center justify-between gap-2 border-t pt-4'>
        <p className='text-r-muted text-xs'>{remote ? 'Saved to your account and used on every device.' : 'Saved on this device. Sign in to use them everywhere.'}</p>
        <button type='button' className='text-xs underline underline-offset-4' onClick={() => setPrefs(DEFAULT_PREFS)}>Reset to default</button>
      </div>
    </div>
  )
}
