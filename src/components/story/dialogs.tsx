import { useEffect, useRef, useState } from 'react'

import { ChevronLeft, ChevronRight, Trash2, Upload, X } from 'lucide-react'

import { PageView } from '@/components/story/page-view'
import { btn, Field, input, Notice, Select } from '@/components/research/ui'
import { Dialog } from '@/components/ui/dialog'
import type { Analysis } from '@/lib/data/api'
import { listSources } from '@/lib/research/sources'
import { deleteAsset, listAssets, STOCK, uploadImage, useImageUrl, type Asset } from '@/lib/story/assets'
import { LAYOUTS, pageFromLayout, pageSize, SIZES, THEMES, type Design, type ImageRef, type LayoutKey, type NumberFormat, type NumberPos, type Page, type SizeKey, type ThemeId } from '@/lib/story/model'
import { useAsync } from '@/lib/use-async'
import { cn } from '@/lib/utils'

/* ---------- choose a layout for a new page ---------- */

export function LayoutPicker({ open, onClose, design, onPick }: { open: boolean; onClose: () => void; design: Design; onPick: (k: LayoutKey) => void }) {
  const cur = pageSize(design)
  const isPortrait = cur.h > cur.w
  const [filter, setFilter] = useState<'all' | 'landscape' | 'portrait'>('all')
  useEffect(() => { if (open) setFilter('all') }, [open])
  const shown = LAYOUTS.filter(l => filter === 'all' || l.orient === 'any' || l.orient === filter)
  const tw = 200
  return (
    <Dialog open={open} onClose={onClose} title='Add a page' size='xl'>
      <div className='mb-4 flex flex-wrap items-center justify-between gap-3'>
        <p className='text-muted-foreground max-w-xl text-sm'>Start from a layout. Everything on it can be moved, resized or replaced afterwards. Layouts adapt to the page size you chose{isPortrait ? ' (portrait)' : ''}.</p>
        <div className='flex gap-1' role='tablist' aria-label='Layout shape'>
          {([['all', 'All'], ['landscape', 'Landscape'], ['portrait', 'Portrait']] as const).map(([k, l]) => <button key={k} type='button' role='tab' aria-selected={filter === k} onClick={() => setFilter(k)} className={cn('rounded-full border px-3 py-1 text-sm transition-colors', filter === k ? 'bg-primary text-primary-foreground border-transparent' : 'hover:bg-muted')}>{l}</button>)}
        </div>
      </div>
      <ul className='grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5'>
        {shown.map(l => {
          // portrait-minded layouts are previewed on a portrait page so they look as intended
          const pd: Design = l.orient === 'portrait' && !isPortrait ? { ...design, size: 'A4' } : l.orient === 'landscape' && isPortrait ? { ...design, size: '16:9' } : design
          const { w, h } = pageSize(pd)
          const s = Math.min(tw / w, 150 / h)
          return (
          <li key={l.key}>
            <button type='button' onClick={() => { onPick(l.key); onClose() }} className='hover:border-foreground group w-full rounded-xl border p-2 text-left transition-colors' aria-label={`${l.label}. ${l.hint}`}>
              <div className='pointer-events-none mx-auto grid place-items-center overflow-hidden rounded-md border bg-secondary/40' style={{ width: tw, height: 156 }}>
                <div className='overflow-hidden shadow-sm' style={{ width: w * s, height: h * s }}><div style={{ width: w, height: h, transform: `scale(${s})`, transformOrigin: 'top left' }}><PageView page={pageFromLayout(l.key, pd)} design={pd} index={1} total={2} /></div></div>
              </div>
              <p className='mt-2 text-sm font-medium'>{l.label}{l.orient !== 'any' && <span className='text-muted-foreground ml-1.5 text-[10px] font-normal tracking-wide uppercase'>{l.orient}</span>}</p>
              <p className='text-muted-foreground text-xs'>{l.hint}</p>
            </button>
          </li>
          )
        })}
      </ul>
    </Dialog>
  )
}

/* ---------- design: size, theme, page numbers, header and footer ---------- */

const NUM_FORMATS: { value: NumberFormat; label: string }[] = [{ value: 'n', label: '3' }, { value: 'page-n', label: 'Page 3' }, { value: 'n-of-m', label: '3 / 12' }]
const NUM_POS: { value: NumberPos; label: string }[] = [{ value: 'bl', label: 'Bottom left' }, { value: 'bc', label: 'Bottom centre' }, { value: 'br', label: 'Bottom right' }, { value: 'tl', label: 'Top left' }, { value: 'tc', label: 'Top centre' }, { value: 'tr', label: 'Top right' }]

export function DesignDialog({ open, onClose, design, onChange, onTheme }: { open: boolean; onClose: () => void; design: Design; onChange: (d: Design) => void; onTheme: (id: ThemeId) => void }) {
  const set = (p: Partial<Design>) => onChange({ ...design, ...p })
  const num = (p: Partial<Design['numbers']>) => set({ numbers: { ...design.numbers, ...p } })
  return (
    <Dialog open={open} onClose={onClose} title='Design' size='lg' footer={<button type='button' className={btn} onClick={onClose}>Done</button>}>
      <div className='space-y-7'>
        <section className='space-y-3'>
          <h3 className='text-sm font-semibold'>Page</h3>
          <div className='grid gap-4 sm:grid-cols-2'>
            <Field label='Size' htmlFor='d-size'><Select id='d-size' value={design.size} onChange={v => v && set({ size: v as SizeKey })} options={(Object.keys(SIZES) as SizeKey[]).map(k => ({ value: k, label: SIZES[k].label }))} /></Field>
            <Field label={`Margin: ${design.margin}px`} hint='Used by new layouts'><input aria-label='Margin' type='range' min={16} max={140} step={4} value={design.margin} onChange={e => set({ margin: Number(e.target.value) })} className='w-full' /></Field>
          </div>
          <p className='text-muted-foreground text-xs'>Changing the size keeps your elements where they are. Check each page afterwards.</p>
        </section>

        <section className='space-y-3'>
          <h3 className='text-sm font-semibold'>Theme</h3>
          <ul className='grid grid-cols-2 gap-3 sm:grid-cols-5'>
            {THEMES.map(t => (
              <li key={t.id}>
                <button type='button' aria-pressed={design.theme === t.id} onClick={() => onTheme(t.id)} className={cn('w-full rounded-xl border p-2 text-left transition-colors', design.theme === t.id ? 'border-foreground ring-1 ring-foreground' : 'hover:border-muted-foreground')}>
                  <span className='flex h-10 overflow-hidden rounded-md border'>
                    {[t.bg, t.surface, t.text, t.accent].map(c => <span key={c} className='flex-1' style={{ background: c }} />)}
                  </span>
                  <span className='mt-1.5 block text-xs font-medium'>{t.name}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className='text-muted-foreground text-xs'>Choosing a theme recolours the backgrounds, text and accents that used the old theme's colours. Colours you picked yourself are kept.</p>
        </section>

        <section className='space-y-3'>
          <h3 className='text-sm font-semibold'>Page numbers</h3>
          <label className='flex items-center gap-2 text-sm'><input type='checkbox' checked={design.numbers.show} onChange={e => num({ show: e.target.checked })} /> Show page numbers</label>
          {design.numbers.show && (
            <div className='grid gap-4 sm:grid-cols-3'>
              <Field label='Style' htmlFor='n-fmt'><Select id='n-fmt' value={design.numbers.format} onChange={v => v && num({ format: v as NumberFormat })} options={NUM_FORMATS} /></Field>
              <Field label='Position' htmlFor='n-pos'><Select id='n-pos' value={design.numbers.position} onChange={v => v && num({ position: v as NumberPos })} options={NUM_POS} /></Field>
              <Field label='First number' htmlFor='n-start'><input id='n-start' type='number' min={0} max={999} className={input} value={design.numbers.start} onChange={e => num({ start: Math.max(0, Math.min(999, Number(e.target.value) || 1)) })} /></Field>
              <label className='flex items-center gap-2 text-sm sm:col-span-3'><input type='checkbox' checked={design.numbers.skipFirst} onChange={e => num({ skipFirst: e.target.checked })} /> Leave the number off the first page</label>
            </div>
          )}
          <p className='text-muted-foreground text-xs'>You can also hide the number on a single page, from that page's settings.</p>
        </section>

        <section className='space-y-3'>
          <h3 className='text-sm font-semibold'>Header and footer</h3>
          {(['header', 'footer'] as const).map(k => (
            <div key={k} className='grid items-end gap-3 sm:grid-cols-[8rem_1fr]'>
              <label className='flex items-center gap-2 pb-2 text-sm capitalize'><input type='checkbox' checked={design[k].show} onChange={e => set({ [k]: { ...design[k], show: e.target.checked } } as Partial<Design>)} /> {k}</label>
              <input aria-label={`${k} text`} className={input} placeholder={k === 'header' ? 'For example: the story’s title' : 'For example: SAIRE, March 2026'} value={design[k].text} onChange={e => set({ [k]: { ...design[k], text: e.target.value } } as Partial<Design>)} />
            </div>
          ))}
        </section>
      </div>
    </Dialog>
  )
}

/* ---------- choose a picture ---------- */

function Thumb({ imgRef, label, onPick, onRemove }: { imgRef: ImageRef; label: string; onPick: () => void; onRemove?: () => void }) {
  const url = useImageUrl(imgRef)
  return (
    <li className='group relative'>
      <button type='button' onClick={onPick} aria-label={`Use ${label}`} className='hover:border-foreground block aspect-[4/3] w-full overflow-hidden rounded-lg border bg-secondary transition-colors'>
        {url && <img src={url} alt='' loading='lazy' className='h-full w-full object-cover' />}
      </button>
      <p className='text-muted-foreground mt-1 truncate text-xs'>{label}</p>
      {onRemove && <button type='button' aria-label={`Delete ${label}`} onClick={onRemove} className='bg-white/90 text-destructive absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-md border opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100'><Trash2 className='size-3.5' /></button>}
    </li>
  )
}

type Tab = 'upload' | 'story' | 'repo' | 'saire'

export function ImagePicker({ open, onClose, articleId, ensureSaved, onPick }: { open: boolean; onClose: () => void; articleId: string | null; ensureSaved: () => Promise<string | null>; onPick: (ref: ImageRef, name: string) => void }) {
  const [tab, setTab] = useState<Tab>('upload')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const assets = useAsync(() => (open && articleId ? listAssets(articleId) : Promise.resolve([] as Asset[])), [open, articleId, tab])
  const repo = useAsync(() => (open && tab === 'repo' ? listSources({ type: 'image' }) : Promise.resolve([])), [open, tab])
  useEffect(() => { if (open) { setError(null); setTab('upload') } }, [open])

  const upload = async (f: File | undefined) => {
    if (!f) return
    setBusy(true); setError(null)
    try {
      const id = articleId ?? (await ensureSaved())
      if (!id) throw new Error('Give the story a title or some text first, so it can be saved, then add pictures.')
      const a = await uploadImage(id, f)
      onPick({ kind: 'asset', ref: a.path }, f.name.replace(/\.[^.]+$/, ''))
      onClose()
    } catch (e) { setError(e instanceof Error ? e.message : 'The picture could not be added.') } finally { setBusy(false) }
  }
  const TABS: [Tab, string][] = [['upload', 'Upload'], ['story', 'In this story'], ['repo', 'From the repository'], ['saire', 'SAIRE photographs']]

  return (
    <Dialog open={open} onClose={onClose} title='Choose a picture' size='xl'>
      <div className='mb-4 flex flex-wrap gap-1' role='tablist'>
        {TABS.map(([t, l]) => <button key={t} type='button' role='tab' aria-selected={tab === t} onClick={() => setTab(t)} className={cn('rounded-full border px-3 py-1.5 text-sm transition-colors', tab === t ? 'bg-primary text-primary-foreground border-transparent' : 'hover:bg-muted')}>{l}</button>)}
      </div>
      {error && <div className='mb-3'><Notice>{error}</Notice></div>}

      {tab === 'upload' && (
        <div>
          <button type='button' disabled={busy} onClick={() => file.current?.click()} onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); void upload(e.dataTransfer.files[0]) }}
            className={cn('flex w-full flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-14 text-sm transition-colors', drag ? 'bg-muted border-foreground' : 'hover:bg-muted/40')}>
            <Upload className='size-6' aria-hidden='true' />
            <span className='font-medium'>{busy ? 'Uploading…' : 'Choose a picture, or drop it here'}</span>
            <span className='text-muted-foreground text-xs'>PNG, JPEG, WebP or GIF, up to 10 MB. Larger pictures stay sharper.</span>
          </button>
          <input ref={file} type='file' className='sr-only' aria-label='Picture file' accept='image/png,image/jpeg,image/webp,image/gif' onChange={e => { void upload(e.target.files?.[0]); e.target.value = '' }} />
        </div>
      )}

      {tab === 'story' && (
        (assets.data ?? []).length === 0 ? <p className='text-muted-foreground py-10 text-center text-sm'>No pictures have been uploaded to this story yet.</p> : (
          <ul className='grid grid-cols-2 gap-3 sm:grid-cols-4'>
            {(assets.data ?? []).map(a => <Thumb key={a.id} imgRef={{ kind: 'asset', ref: a.path }} label={a.name ?? 'Picture'} onPick={() => { onPick({ kind: 'asset', ref: a.path }, (a.name ?? '').replace(/\.[^.]+$/, '')); onClose() }} onRemove={async () => { try { await deleteAsset(a); assets.reload() } catch (e) { setError(e instanceof Error ? e.message : 'Could not delete it.') } }} />)}
          </ul>
        )
      )}

      {tab === 'repo' && (
        (repo.data ?? []).filter(s => s.file_path).length === 0 ? <p className='text-muted-foreground py-10 text-center text-sm'>{repo.loading ? 'Loading…' : 'No picture files in the Research Repository yet. Add an image source there and it will appear here.'}</p> : (
          <ul className='grid grid-cols-2 gap-3 sm:grid-cols-4'>
            {(repo.data ?? []).filter(s => s.file_path).map(s => <Thumb key={s.id} imgRef={{ kind: 'asset', ref: s.file_path! }} label={s.title} onPick={() => { onPick({ kind: 'asset', ref: s.file_path! }, s.title); onClose() }} />)}
          </ul>
        )
      )}

      {tab === 'saire' && (
        <ul className='grid grid-cols-2 gap-3 sm:grid-cols-4'>
          {STOCK.map(s => <Thumb key={s.ref} imgRef={{ kind: 'stock', ref: s.ref }} label={s.label} onPick={() => { onPick({ kind: 'stock', ref: s.ref }, s.label); onClose() }} />)}
        </ul>
      )}
    </Dialog>
  )
}

/* ---------- present ---------- */

export function Present({ open, onClose, pages, design, analyses, start }: { open: boolean; onClose: () => void; pages: Page[]; design: Design; analyses: Map<string, Analysis>; start: number }) {
  const [i, setI] = useState(start)
  const [box, setBox] = useState({ w: window.innerWidth, h: window.innerHeight })
  const { w, h } = pageSize(design)
  useEffect(() => { if (open) setI(Math.min(start, Math.max(0, pages.length - 1))) }, [open, start, pages.length])
  useEffect(() => {
    if (!open) return
    const resize = () => setBox({ w: window.innerWidth, h: window.innerHeight })
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); setI(x => Math.min(pages.length - 1, x + 1)) }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); setI(x => Math.max(0, x - 1)) }
      else if (e.key === 'Home') setI(0)
      else if (e.key === 'End') setI(pages.length - 1)
    }
    window.addEventListener('resize', resize)
    window.addEventListener('keydown', key, true)
    return () => { window.removeEventListener('resize', resize); window.removeEventListener('keydown', key, true) }
  }, [open, onClose, pages.length])
  if (!open || !pages.length) return null
  const s = Math.min((box.w - 48) / w, (box.h - 96) / h)
  return (
    <div role='dialog' aria-label='Presenting' aria-modal='true' className='ui-fade fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#111]' onClick={() => setI(x => Math.min(pages.length - 1, x + 1))}>
      <div style={{ width: w * s, height: h * s }} className='overflow-hidden rounded-md shadow-2xl'>
        <div style={{ width: w, height: h, transform: `scale(${s})`, transformOrigin: 'top left' }}><PageView page={pages[i]} design={design} index={i} total={pages.length} analyses={analyses} /></div>
      </div>
      <div className='mt-4 flex items-center gap-4 text-sm text-white/70' onClick={e => e.stopPropagation()}>
        <button type='button' aria-label='Previous page' className='grid size-9 place-items-center rounded-lg hover:bg-white/10 disabled:opacity-30' disabled={i === 0} onClick={() => setI(x => Math.max(0, x - 1))}><ChevronLeft className='size-5' /></button>
        <span className='tabular-nums' aria-live='polite'>{i + 1} / {pages.length}</span>
        <button type='button' aria-label='Next page' className='grid size-9 place-items-center rounded-lg hover:bg-white/10 disabled:opacity-30' disabled={i === pages.length - 1} onClick={() => setI(x => Math.min(pages.length - 1, x + 1))}><ChevronRight className='size-5' /></button>
        <button type='button' aria-label='Stop presenting' className='ml-4 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 hover:bg-white/10' onClick={onClose}><X className='size-4' /> Esc</button>
      </div>
      {pages[i].notes.trim() && <p className='mt-2 max-w-3xl px-6 text-center text-xs text-white/50' onClick={e => e.stopPropagation()}>{pages[i].notes}</p>}
    </div>
  )
}

