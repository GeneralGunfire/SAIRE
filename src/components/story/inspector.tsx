import { useState, type ReactNode } from 'react'

import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalJustifyCenter, AlignLeft, AlignRight, AlignStartHorizontal, AlignStartVertical, AlignJustify, Bold, ChevronsDown, ChevronsUp, ChevronDown, ChevronUp, Copy, ImagePlus, Italic, Link2, List, ListOrdered, Lock, LockOpen, Trash2, Underline } from 'lucide-react'

import { btnSm, input, Select, textarea } from '@/components/research/ui'
import type { Analysis } from '@/lib/data/api'
import { defaultFilters, FONTS, themeOf, type Align, type Design, type El, type FontKey, type Page, type Shadow, type TextEl } from '@/lib/story/model'
import { cn } from '@/lib/utils'

const Section = ({ title, children, open = true }: { title: string; children: ReactNode; open?: boolean }) => {
  const [o, setO] = useState(open)
  return (
    <section className='border-b py-3 last:border-b-0'>
      <button type='button' aria-expanded={o} onClick={() => setO(!o)} className='flex w-full items-center justify-between text-left text-[13px] font-semibold'>{title}<ChevronDown className={cn('text-muted-foreground size-4 transition-transform', !o && '-rotate-90')} aria-hidden='true' /></button>
      {o && <div className='mt-3 space-y-3'>{children}</div>}
    </section>
  )
}

function Num({ label, value, onChange, min, max, step = 1, suffix }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; suffix?: string }) {
  return (
    <label className='block text-xs'>
      <span className='text-muted-foreground'>{label}</span>
      <span className='relative mt-1 block'>
        <input type='number' aria-label={label} className={cn(input, 'h-8 pr-6 text-xs')} value={Number.isFinite(value) ? Math.round(value * 100) / 100 : 0} min={min} max={max} step={step} onChange={e => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(max !== undefined ? Math.min(max, min !== undefined ? Math.max(min, v) : v) : min !== undefined ? Math.max(min, v) : v) }} />
        {suffix && <span className='text-muted-foreground pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[10px]'>{suffix}</span>}
      </span>
    </label>
  )
}

function Slide({ label, value, onChange, min, max, step = 1, suffix = '' }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; suffix?: string }) {
  return (
    <label className='block text-xs'>
      <span className='flex justify-between'><span className='text-muted-foreground'>{label}</span><span className='tabular-nums'>{Math.round(value * 100) / 100}{suffix}</span></span>
      <input type='range' aria-label={label} className='mt-1 w-full' min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} />
    </label>
  )
}

function ColorField({ label, value, onChange, theme, none }: { label: string; value: string | null; onChange: (v: string | null) => void; theme: string; none?: boolean }) {
  const t = themeOf(theme)
  const sw = [t.bg, t.surface, t.text, t.muted, t.accent, t.accent2, '#ffffff', '#000000']
  const hex = value && /^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff'
  return (
    <div className='text-xs'>
      <div className='mb-1 flex items-center justify-between'><span className='text-muted-foreground'>{label}</span>{none && <button type='button' className='hover:text-foreground text-muted-foreground underline underline-offset-2' onClick={() => onChange(null)}>{value ? 'None' : 'None (selected)'}</button>}</div>
      <div className='flex flex-wrap items-center gap-1.5'>
        {sw.map(c => <button key={c} type='button' aria-label={`${label} ${c}`} onClick={() => onChange(c)} className={cn('size-6 rounded-md border transition-transform hover:scale-110', value?.toLowerCase() === c.toLowerCase() && 'ring-foreground ring-2 ring-offset-1')} style={{ background: c }} />)}
        <input type='color' aria-label={`${label}: pick any colour`} value={hex} onChange={e => onChange(e.target.value)} className='size-6 cursor-pointer rounded-md border p-0' />
      </div>
    </div>
  )
}

const ShadowSel = ({ value, onChange }: { value: Shadow; onChange: (v: Shadow) => void }) => (
  <div className='text-xs'><span className='text-muted-foreground'>Shadow</span><div className='mt-1'><Select aria-label='Shadow' className='h-8 text-xs' value={value} onChange={v => v && onChange(v as Shadow)} options={[{ value: 'none', label: 'None' }, { value: 'soft', label: 'Soft' }, { value: 'strong', label: 'Strong' }]} /></div></div>
)

const Ib = ({ label, onClick, active, children, disabled }: { label: string; onClick: () => void; active?: boolean; children: ReactNode; disabled?: boolean }) => (
  <button type='button' aria-label={label} title={label} aria-pressed={active} disabled={disabled} onMouseDown={e => e.preventDefault()} onClick={onClick} className={cn('grid size-8 place-items-center rounded-md border transition-colors disabled:opacity-40', active ? 'bg-primary text-primary-foreground border-transparent' : 'bg-white hover:bg-muted')}>{children}</button>
)

export type InspectorActions = {
  front: () => void; back: () => void; forward: () => void; backward: () => void
  duplicate: () => void; remove: () => void; lock: () => void; align: (a: Align) => void
  replaceImage: () => void; pickBg: () => void
}

/** The panel on the right: settings for the page when nothing is selected, otherwise for the selected element(s). */
export function Inspector({ design, page, els, editing, analyses, onEls, onPage, actions, readOnly }: {
  design: Design; page: Page; els: El[]; editing: boolean; analyses: Analysis[]
  onEls: (fn: (e: El) => El) => void; onPage: (p: Partial<Page>) => void; actions: InspectorActions; readOnly: boolean
}) {
  const e = els[0]
  const many = els.length > 1
  const exec = (cmd: string, arg?: string) => document.execCommand(cmd, false, arg)
  const txt = (fn: (t: TextEl) => TextEl) => onEls(x => (x.type === 'text' ? fn(x) : x))

  if (readOnly) return <p className='text-muted-foreground p-4 text-sm'>This story is locked while it is in review, approved or published. Reopen it for changes to edit it.</p>

  if (!e) {
    const bg = page.bg
    return (
      <div className='px-4 pb-6'>
        <Section title='Page background'>
          <div className='flex gap-1' role='group' aria-label='Background kind'>
            {(['color', 'gradient', 'image'] as const).map(k => <button key={k} type='button' aria-pressed={bg.kind === k} onClick={() => onPage({ bg: { ...bg, kind: k } })} className={cn(btnSm, 'flex-1 capitalize', bg.kind === k && 'bg-primary text-primary-foreground hover:bg-primary')}>{k === 'color' ? 'Colour' : k === 'gradient' ? 'Gradient' : 'Picture'}</button>)}
          </div>
          <div className='flex flex-wrap gap-1.5' role='group' aria-label='Background presets'>
            {([['Theme', 'bg', 'surface'], ['Soft', 'surface', 'bg'], ['Accent', 'accent', 'accent2'], ['Dark', 'text', 'accent2']] as const).map(([name, a, b]) => {
              const th = themeOf(design.theme)
              return <button key={name} type='button' aria-label={`${name} background`} onClick={() => onPage({ bg: { ...bg, kind: 'gradient', color: th[a], color2: th[b], angle: 135 } })} className='h-8 flex-1 rounded-md border text-[11px] font-medium' style={{ background: `linear-gradient(135deg, ${th[a]}, ${th[b]})`, color: a === 'bg' || a === 'surface' ? th.text : th.bg }}>{name}</button>
            })}
          </div>
          {bg.kind !== 'image' && <ColorField label={bg.kind === 'gradient' ? 'From' : 'Colour'} value={bg.color} onChange={c => c && onPage({ bg: { ...bg, color: c } })} theme={design.theme} />}
          {bg.kind === 'gradient' && <><ColorField label='To' value={bg.color2} onChange={c => c && onPage({ bg: { ...bg, color2: c } })} theme={design.theme} /><Slide label='Angle' value={bg.angle} min={0} max={360} suffix='°' onChange={v => onPage({ bg: { ...bg, angle: v } })} /></>}
          {bg.kind === 'image' && <><button type='button' className={btnSm} onClick={actions.pickBg}><ImagePlus className='size-3.5' aria-hidden='true' /> {bg.image ? 'Change picture' : 'Choose a picture'}</button><Slide label='Darken' value={bg.dim} min={0} max={0.8} step={0.05} onChange={v => onPage({ bg: { ...bg, dim: v } })} /></>}
        </Section>
        <Section title='This page'>
          <label className='block text-xs'><span className='text-muted-foreground'>Name (shown in the page list)</span><input aria-label='Page name' className={cn(input, 'mt-1 h-8 text-xs')} value={page.name} onChange={ev => onPage({ name: ev.target.value })} /></label>
          <label className='flex items-center gap-2 text-xs'><input type='checkbox' checked={page.hideNumber} onChange={ev => onPage({ hideNumber: ev.target.checked })} /> Hide the page number on this page</label>
          <label className='block text-xs'><span className='text-muted-foreground'>Speaker notes (shown when presenting, not on the page)</span><textarea aria-label='Speaker notes' rows={4} className={cn(textarea, 'mt-1 text-xs')} value={page.notes} onChange={ev => onPage({ notes: ev.target.value })} /></label>
        </Section>
        <p className='text-muted-foreground pt-3 text-xs leading-relaxed'>Click something on the page to change it. Double-click text to edit the words. Drag to move; drag a corner to resize.</p>
      </div>
    )
  }

  return (
    <div className='px-4 pb-6'>
      <Section title={many ? `${els.length} elements` : e.name || e.type}>
        <div className='grid grid-cols-2 gap-2'>
          <Num label='X' value={e.x} onChange={v => onEls(x => ({ ...x, x: Math.round(v) }))} suffix='px' />
          <Num label='Y' value={e.y} onChange={v => onEls(x => ({ ...x, y: Math.round(v) }))} suffix='px' />
          <Num label='Width' value={e.w} min={8} onChange={v => onEls(x => ({ ...x, w: Math.round(v) }))} suffix='px' />
          <Num label='Height' value={e.h} min={4} onChange={v => onEls(x => ({ ...x, h: Math.round(v) }))} suffix='px' />
          <Num label='Rotate' value={e.rot} min={-360} max={360} onChange={v => onEls(x => ({ ...x, rot: Math.round(v) }))} suffix='°' />
        </div>
        <Slide label='Opacity' value={e.opacity} min={0.05} max={1} step={0.05} onChange={v => onEls(x => ({ ...x, opacity: v }))} />
        <div className='flex flex-wrap gap-1' role='group' aria-label='Align to the page'>
          <Ib label='Align left' onClick={() => actions.align('left')}><AlignStartVertical className='size-4' /></Ib>
          <Ib label='Centre horizontally' onClick={() => actions.align('center')}><AlignCenterVertical className='size-4' /></Ib>
          <Ib label='Align right' onClick={() => actions.align('right')}><AlignEndVertical className='size-4' /></Ib>
          <Ib label='Align top' onClick={() => actions.align('top')}><AlignStartHorizontal className='size-4' /></Ib>
          <Ib label='Centre vertically' onClick={() => actions.align('middle')}><AlignCenterHorizontal className='size-4' /></Ib>
          <Ib label='Align bottom' onClick={() => actions.align('bottom')}><AlignEndHorizontal className='size-4' /></Ib>
        </div>
        <div className='flex flex-wrap gap-1' role='group' aria-label='Arrange'>
          <Ib label='Bring to front' onClick={actions.front}><ChevronsUp className='size-4' /></Ib>
          <Ib label='Bring forward' onClick={actions.forward}><ChevronUp className='size-4' /></Ib>
          <Ib label='Send backward' onClick={actions.backward}><ChevronDown className='size-4' /></Ib>
          <Ib label='Send to back' onClick={actions.back}><ChevronsDown className='size-4' /></Ib>
          <Ib label={e.locked ? 'Unlock' : 'Lock in place'} active={e.locked} onClick={actions.lock}>{e.locked ? <Lock className='size-4' /> : <LockOpen className='size-4' />}</Ib>
          <Ib label='Duplicate' onClick={actions.duplicate}><Copy className='size-4' /></Ib>
          <Ib label='Delete' onClick={actions.remove}><Trash2 className='size-4' /></Ib>
        </div>
      </Section>

      {!many && e.type === 'text' && (
        <>
          <Section title='Style presets'>
            <div className='grid grid-cols-3 gap-1.5' role='group' aria-label='Style presets'>
              {([
                ['Plain', (t: TextEl, th: ReturnType<typeof themeOf>): TextEl => ({ ...t, box: { fill: null, stroke: null, strokeW: 0, radius: 0, pad: 0, shadow: 'none' }, ts: { ...t.ts, color: th.text } })],
                ['Card', (t: TextEl, th: ReturnType<typeof themeOf>): TextEl => ({ ...t, box: { fill: th.surface, stroke: null, strokeW: 0, radius: 16, pad: 24, shadow: 'none' }, ts: { ...t.ts, color: th.text } })],
                ['Accent', (t: TextEl, th: ReturnType<typeof themeOf>): TextEl => ({ ...t, box: { fill: th.accent, stroke: null, strokeW: 0, radius: 12, pad: 20, shadow: 'none' }, ts: { ...t.ts, color: th.bg } })],
                ['Outline', (t: TextEl, th: ReturnType<typeof themeOf>): TextEl => ({ ...t, box: { fill: null, stroke: th.accent, strokeW: 3, radius: 12, pad: 20, shadow: 'none' }, ts: { ...t.ts, color: th.text } })],
                ['Lifted', (t: TextEl): TextEl => ({ ...t, box: { fill: '#ffffff', stroke: null, strokeW: 0, radius: 14, pad: 22, shadow: 'strong' }, ts: { ...t.ts, color: '#1f1e1c' } })],
                ['Pill', (t: TextEl, th: ReturnType<typeof themeOf>): TextEl => ({ ...t, box: { fill: th.accent, stroke: null, strokeW: 0, radius: 999, pad: 10, shadow: 'none' }, ts: { ...t.ts, color: th.bg, align: 'center' } })],
              ] as const).map(([name, fn]) => <button key={name} type='button' className={btnSm} onClick={() => txt(t => fn(t, themeOf(design.theme)))}>{name}</button>)}
            </div>
            <p className='text-muted-foreground text-xs'>One click to restyle the box. Fine-tune it under Box below.</p>
          </Section>
          <Section title='Text'>
            <div className='grid grid-cols-2 gap-2'>
              <div className='text-xs'><span className='text-muted-foreground'>Typeface</span><div className='mt-1'><Select aria-label='Typeface' className='h-8 text-xs' value={e.ts.font} onChange={v => v && txt(t => ({ ...t, ts: { ...t.ts, font: v as FontKey } }))} options={(Object.keys(FONTS) as FontKey[]).map(k => ({ value: k, label: FONTS[k].label }))} /></div></div>
              <div className='text-xs'><span className='text-muted-foreground'>Weight</span><div className='mt-1'><Select aria-label='Weight' className='h-8 text-xs' value={String(e.ts.weight)} onChange={v => v && txt(t => ({ ...t, ts: { ...t.ts, weight: Number(v) as TextEl['ts']['weight'] } }))} options={[{ value: '400', label: 'Regular' }, { value: '500', label: 'Medium' }, { value: '600', label: 'Semibold' }, { value: '700', label: 'Bold' }, { value: '800', label: 'Extra bold' }]} /></div></div>
              <Num label='Size' value={e.ts.size} min={8} max={400} onChange={v => txt(t => ({ ...t, ts: { ...t.ts, size: Math.round(v) } }))} suffix='px' />
            </div>
            <div className='flex flex-wrap gap-1' role='group' aria-label='Text alignment'>
              {([['left', AlignLeft], ['center', AlignHorizontalJustifyCenter], ['right', AlignRight], ['justify', AlignJustify]] as const).map(([a, Icon]) => <Ib key={a} label={`Align text ${a}`} active={e.ts.align === a} onClick={() => txt(t => ({ ...t, ts: { ...t.ts, align: a } }))}><Icon className='size-4' /></Ib>)}
              <Ib label='Italic whole box' active={e.ts.italic} onClick={() => txt(t => ({ ...t, ts: { ...t.ts, italic: !t.ts.italic } }))}><Italic className='size-4' /></Ib>
              <Ib label='Capitals' active={e.ts.upper} onClick={() => txt(t => ({ ...t, ts: { ...t.ts, upper: !t.ts.upper } }))}><span className='text-[11px] font-bold'>AA</span></Ib>
            </div>
            <Slide label='Line height' value={e.ts.lh} min={0.8} max={2.4} step={0.05} onChange={v => txt(t => ({ ...t, ts: { ...t.ts, lh: v } }))} />
            <Slide label='Letter spacing' value={e.ts.ls} min={-0.08} max={0.4} step={0.01} suffix=' em' onChange={v => txt(t => ({ ...t, ts: { ...t.ts, ls: v } }))} />
            <ColorField label='Text colour' value={e.ts.color} onChange={c => c && txt(t => ({ ...t, ts: { ...t.ts, color: c } }))} theme={design.theme} />
            <div className='text-xs'><span className='text-muted-foreground'>Vertical position</span><div className='mt-1'><Select aria-label='Vertical position' className='h-8 text-xs' value={e.vAlign} onChange={v => v && txt(t => ({ ...t, vAlign: v as TextEl['vAlign'] }))} options={[{ value: 'top', label: 'Top' }, { value: 'middle', label: 'Middle' }, { value: 'bottom', label: 'Bottom' }]} /></div></div>
          </Section>
          <Section title='Format the selected words' open={editing}>
            <p className='text-muted-foreground text-xs'>{editing ? 'Select some words in the box, then:' : 'Double-click the box to edit, select words, then use these.'}</p>
            <div className='flex flex-wrap gap-1' role='group' aria-label='Format selected words'>
              <Ib label='Bold' disabled={!editing} onClick={() => exec('bold')}><Bold className='size-4' /></Ib>
              <Ib label='Italic' disabled={!editing} onClick={() => exec('italic')}><Italic className='size-4' /></Ib>
              <Ib label='Underline' disabled={!editing} onClick={() => exec('underline')}><Underline className='size-4' /></Ib>
              <Ib label='Bulleted list' disabled={!editing} onClick={() => exec('insertUnorderedList')}><List className='size-4' /></Ib>
              <Ib label='Numbered list' disabled={!editing} onClick={() => exec('insertOrderedList')}><ListOrdered className='size-4' /></Ib>
              <Ib label='Link' disabled={!editing} onClick={() => { const u = window.prompt('Web address (https://…)'); if (u && /^https?:\/\//i.test(u)) exec('createLink', u) }}><Link2 className='size-4' /></Ib>
            </div>
            <ColorField label='Colour of selected words' value={null} onChange={c => { if (c && editing) exec('foreColor', c) }} theme={design.theme} />
          </Section>
          <Section title='Box' open={false}>
            <ColorField label='Fill' value={e.box.fill} none onChange={c => txt(t => ({ ...t, box: { ...t.box, fill: c } }))} theme={design.theme} />
            <ColorField label='Border' value={e.box.stroke} none onChange={c => txt(t => ({ ...t, box: { ...t.box, stroke: c, strokeW: c && !t.box.strokeW ? 2 : t.box.strokeW } }))} theme={design.theme} />
            <div className='grid grid-cols-3 gap-2'>
              <Num label='Border' value={e.box.strokeW} min={0} max={30} onChange={v => txt(t => ({ ...t, box: { ...t.box, strokeW: v } }))} suffix='px' />
              <Num label='Corners' value={e.box.radius} min={0} max={200} onChange={v => txt(t => ({ ...t, box: { ...t.box, radius: v } }))} suffix='px' />
              <Num label='Padding' value={e.box.pad} min={0} max={120} onChange={v => txt(t => ({ ...t, box: { ...t.box, pad: v } }))} suffix='px' />
            </div>
            <ShadowSel value={e.box.shadow} onChange={v => txt(t => ({ ...t, box: { ...t.box, shadow: v } }))} />
          </Section>
        </>
      )}

      {!many && e.type === 'image' && (
        <>
          <Section title='Picture'>
            <button type='button' className={btnSm} onClick={actions.replaceImage}><ImagePlus className='size-3.5' aria-hidden='true' /> {e.src ? 'Replace picture' : 'Choose a picture'}</button>
            <label className='block text-xs'><span className='text-muted-foreground'>Describe the picture (for people who cannot see it)</span><input aria-label='Picture description' className={cn(input, 'mt-1 h-8 text-xs')} value={e.alt} onChange={ev => onEls(x => (x.type === 'image' ? { ...x, alt: ev.target.value } : x))} placeholder='For example: queue outside a clinic' /></label>
            {e.src && !e.alt.trim() && <p className='text-xs text-blue-800'>No description yet. Add one so the picture is not lost to a screen reader.</p>}
            <label className='block text-xs'><span className='text-muted-foreground'>Caption (shown under the picture)</span><input aria-label='Caption' className={cn(input, 'mt-1 h-8 text-xs')} value={e.caption} onChange={ev => onEls(x => (x.type === 'image' ? { ...x, caption: ev.target.value } : x))} /></label>
          </Section>
          <Section title='Crop and fit'>
            <div className='flex gap-1' role='group' aria-label='Fit'>
              {(['cover', 'contain'] as const).map(f => <button key={f} type='button' aria-pressed={e.fit === f} onClick={() => onEls(x => (x.type === 'image' ? { ...x, fit: f } : x))} className={cn(btnSm, 'flex-1', e.fit === f && 'bg-primary text-primary-foreground hover:bg-primary')}>{f === 'cover' ? 'Fill the box' : 'Show all'}</button>)}
            </div>
            <Slide label='Zoom' value={e.zoom} min={1} max={4} step={0.05} suffix='×' onChange={v => onEls(x => (x.type === 'image' ? { ...x, zoom: v } : x))} />
            <Slide label='Focus: across' value={e.fx} min={0} max={100} suffix='%' onChange={v => onEls(x => (x.type === 'image' ? { ...x, fx: v } : x))} />
            <Slide label='Focus: down' value={e.fy} min={0} max={100} suffix='%' onChange={v => onEls(x => (x.type === 'image' ? { ...x, fy: v } : x))} />
            <label className='flex items-center gap-2 text-xs'><input type='checkbox' checked={e.flipX} onChange={ev => onEls(x => (x.type === 'image' ? { ...x, flipX: ev.target.checked } : x))} /> Flip left to right</label>
          </Section>
          <Section title='Frame' open={false}>
            <Slide label='Rounded corners' value={e.radius} min={0} max={200} suffix='px' onChange={v => onEls(x => (x.type === 'image' ? { ...x, radius: v } : x))} />
            <ColorField label='Border' value={e.stroke} none onChange={c => onEls(x => (x.type === 'image' ? { ...x, stroke: c, strokeW: c && !x.strokeW ? 4 : x.strokeW } : x))} theme={design.theme} />
            <Slide label='Border width' value={e.strokeW} min={0} max={30} suffix='px' onChange={v => onEls(x => (x.type === 'image' ? { ...x, strokeW: v } : x))} />
            <ShadowSel value={e.shadow} onChange={v => onEls(x => (x.type === 'image' ? { ...x, shadow: v } : x))} />
          </Section>
          <Section title='Adjust' open={false}>
            {(['brightness', 'contrast', 'saturate'] as const).map(k => <Slide key={k} label={k === 'saturate' ? 'Saturation' : k[0].toUpperCase() + k.slice(1)} value={e.filters[k]} min={0} max={200} suffix='%' onChange={v => onEls(x => (x.type === 'image' ? { ...x, filters: { ...x.filters, [k]: v } } : x))} />)}
            {(['grayscale', 'sepia'] as const).map(k => <Slide key={k} label={k === 'grayscale' ? 'Black and white' : 'Sepia'} value={e.filters[k]} min={0} max={100} suffix='%' onChange={v => onEls(x => (x.type === 'image' ? { ...x, filters: { ...x.filters, [k]: v } } : x))} />)}
            <Slide label='Blur' value={e.filters.blur} min={0} max={20} suffix='px' onChange={v => onEls(x => (x.type === 'image' ? { ...x, filters: { ...x.filters, blur: v } } : x))} />
            <ColorField label='Colour wash' value={e.overlay?.color ?? null} none onChange={c => onEls(x => (x.type === 'image' ? { ...x, overlay: c ? { color: c, opacity: x.overlay?.opacity || 0.3 } : null } : x))} theme={design.theme} />
            {e.overlay && <Slide label='Wash strength' value={e.overlay.opacity} min={0} max={1} step={0.05} onChange={v => onEls(x => (x.type === 'image' && x.overlay ? { ...x, overlay: { ...x.overlay, opacity: v } } : x))} />}
            <button type='button' className={btnSm} onClick={() => onEls(x => (x.type === 'image' ? { ...x, filters: defaultFilters(), overlay: null } : x))}>Reset adjustments</button>
          </Section>
        </>
      )}

      {!many && e.type === 'shape' && (
        <Section title='Shape'>
          <ColorField label='Fill' value={e.fill} none onChange={c => onEls(x => (x.type === 'shape' ? { ...x, fill: c } : x))} theme={design.theme} />
          <ColorField label='Outline' value={e.stroke} none onChange={c => onEls(x => (x.type === 'shape' ? { ...x, stroke: c, strokeW: c && !x.strokeW ? 2 : x.strokeW } : x))} theme={design.theme} />
          <Slide label='Outline width' value={e.strokeW} min={0} max={30} suffix='px' onChange={v => onEls(x => (x.type === 'shape' ? { ...x, strokeW: v } : x))} />
          {e.shape === 'rect' && <Slide label='Rounded corners' value={e.radius} min={0} max={200} suffix='px' onChange={v => onEls(x => (x.type === 'shape' ? { ...x, radius: v } : x))} />}
          <ShadowSel value={e.shadow} onChange={v => onEls(x => (x.type === 'shape' ? { ...x, shadow: v } : x))} />
        </Section>
      )}

      {!many && e.type === 'chart' && (
        <Section title='Chart'>
          <div className='text-xs'><span className='text-muted-foreground'>Saved analysis</span>
            <div className='mt-1'><Select aria-label='Saved analysis' className='h-8 text-xs' value={e.analysisId ?? ''} placeholder='Choose an analysis' onChange={v => onEls(x => (x.type === 'chart' ? { ...x, analysisId: v || null } : x))} options={analyses.map(a => ({ value: a.id, label: a.title }))} /></div>
          </div>
          {analyses.length === 0 && <p className='text-muted-foreground text-xs'>No saved analyses yet. Build one in Data &amp; Statistics and save it, then it can be drawn here.</p>}
          <label className='flex items-center gap-2 text-xs'><input type='checkbox' checked={e.showTitle} onChange={ev => onEls(x => (x.type === 'chart' ? { ...x, showTitle: ev.target.checked } : x))} /> Show the chart's title</label>
          <ColorField label='Background' value={e.fill} none onChange={c => onEls(x => (x.type === 'chart' ? { ...x, fill: c } : x))} theme={design.theme} />
          <Slide label='Rounded corners' value={e.radius} min={0} max={80} suffix='px' onChange={v => onEls(x => (x.type === 'chart' ? { ...x, radius: v } : x))} />
          <Slide label='Padding' value={e.pad} min={0} max={60} suffix='px' onChange={v => onEls(x => (x.type === 'chart' ? { ...x, pad: v } : x))} />
          <p className='text-muted-foreground text-xs'>The chart shows the result as it was when the analysis was saved.</p>
        </Section>
      )}
    </div>
  )
}
