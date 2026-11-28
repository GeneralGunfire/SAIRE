import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { Copy, Grid3x3, ImagePlus, Layers, Minus, MousePointer2, Palette, Plus, Presentation, Redo2, Shapes, Square, Circle, Trash2, Type, Undo2, BarChart3, ArrowLeft, ArrowRight, Quote as QuoteIcon, Hash, Heading1, Heading2, List as ListIcon, Tag, StickyNote, Captions } from 'lucide-react'

import { DesignDialog, ImagePicker, LayoutPicker, Present } from '@/components/story/dialogs'
import { Inspector, type InspectorActions } from '@/components/story/inspector'
import { PageView, STORY_CSS, type EditHooks } from '@/components/story/page-view'
import { Select, useConfirm } from '@/components/research/ui'
import { Popover } from '@/components/ui/popover'
import type { Analysis } from '@/lib/data/api'
import {
  alignToPage, applyTheme, clone, duplicateEls, newChart, newImage, newShape, newText, pageFromLayout, pageSize, snapBox, themeOf, uid, type Align, type Design, type El, type ImageRef, type LayoutKey, type Page, type ThemeId,
} from '@/lib/story/model'
import { cn } from '@/lib/utils'

export type StoryApi = { addTextPage: (title: string, text: string) => void; selectedText: () => string }
type Snap = { pages: Page[]; design: Design }
type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
type Drag =
  | { mode: 'move'; sx: number; sy: number; orig: Map<string, { x: number; y: number }>; moved: boolean }
  | { mode: 'resize'; h: Handle; sx: number; sy: number; id: string; o: { x: number; y: number; w: number; h: number }; moved: boolean }
  | { mode: 'rotate'; id: string; cx: number; cy: number; moved: boolean }

const Thumb = memo(function Thumb({ page, design, index, total, analyses }: { page: Page; design: Design; index: number; total: number; analyses: Map<string, Analysis> }) {
  const { w, h } = pageSize(design)
  const tw = 164
  const s = tw / w
  return (
    <div className='pointer-events-none overflow-hidden rounded-md border bg-white' style={{ width: tw, height: h * s }}>
      <div style={{ width: w, height: h, transform: `scale(${s})`, transformOrigin: 'top left' }}><PageView page={page} design={design} index={index} total={total} analyses={analyses} /></div>
    </div>
  )
})

const HANDLES: { h: Handle; x: number; y: number; cursor: string }[] = [
  { h: 'nw', x: 0, y: 0, cursor: 'nwse-resize' }, { h: 'n', x: 0.5, y: 0, cursor: 'ns-resize' }, { h: 'ne', x: 1, y: 0, cursor: 'nesw-resize' }, { h: 'e', x: 1, y: 0.5, cursor: 'ew-resize' },
  { h: 'se', x: 1, y: 1, cursor: 'nwse-resize' }, { h: 's', x: 0.5, y: 1, cursor: 'ns-resize' }, { h: 'sw', x: 0, y: 1, cursor: 'nesw-resize' }, { h: 'w', x: 0, y: 0.5, cursor: 'ew-resize' },
]

const typing = (t: EventTarget | null) => { const e = t as HTMLElement | null; return !!e && (e.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName) || !!e.closest('[role=dialog]')) }

/**
 * The page editor for a story: a strip of pages on the left, the page in the middle, and settings on the right.
 * Elements move, resize and rotate with the mouse, snap to the page and to each other, and every change can be undone.
 */
export function StoryEditor({ articleId, pages, design, onChange, readOnly, analyses, ensureSaved, onApi }: {
  articleId: string | null; pages: Page[]; design: Design; onChange: (pages: Page[], design: Design) => void
  readOnly: boolean; analyses: Analysis[]; ensureSaved: () => Promise<string | null>; onApi?: (api: StoryApi) => void
}) {
  const confirm = useConfirm()
  const [cur, setCur] = useState(0)
  const [sel, setSel] = useState<string[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)
  const [zoom, setZoom] = useState<'fit' | number>('fit')
  const [grid, setGrid] = useState(false)
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null })
  const [layouts, setLayouts] = useState(false)
  const [designOpen, setDesignOpen] = useState(false)
  const [presenting, setPresenting] = useState(false)
  const [pick, setPick] = useState<null | { mode: 'new' } | { mode: 'replace'; id: string } | { mode: 'bg' }>(null)
  const [insertOpen, setInsertOpen] = useState(false)
  const [stage, setStage] = useState({ w: 800, h: 500 })
  const [dragOver, setDragOver] = useState<number | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const insertBtn = useRef<HTMLButtonElement>(null)
  const past = useRef<Snap[]>([])
  const future = useRef<Snap[]>([])
  const clip = useRef<El[]>([])
  const latest = useRef<Snap>({ pages, design })
  latest.current = { pages, design }
  const drag = useRef<Drag | null>(null)
  const [, force] = useState(0)

  const page = pages[Math.min(cur, pages.length - 1)] ?? pages[0]
  const idx = Math.min(cur, pages.length - 1)
  const { w: W, h: H } = pageSize(design)
  const analysesMap = useMemo(() => new Map(analyses.map(a => [a.id, a])), [analyses])
  const selEls = page.els.filter(e => sel.includes(e.id))

  useEffect(() => { if (cur > pages.length - 1) setCur(Math.max(0, pages.length - 1)) }, [pages.length, cur])
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setStage({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el); setStage({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])
  const s = zoom === 'fit' ? Math.max(0.1, Math.min((stage.w - 56) / W, (stage.h - 56) / H)) : zoom

  /* ---------- changing things, with undo ---------- */
  const record = useCallback(() => { past.current.push(clone(latest.current)); if (past.current.length > 100) past.current.shift(); future.current = [] }, [])
  const emit = useCallback((p: Page[], d?: Design) => onChange(p, d ?? latest.current.design), [onChange])
  const edit = useCallback((fn: (pages: Page[]) => Page[], opts: { record?: boolean } = {}) => { if (opts.record !== false) record(); emit(fn(latest.current.pages)) }, [record, emit])
  const editPage = useCallback((i: number, fn: (p: Page) => Page, o?: { record?: boolean }) => edit(ps => ps.map((p, k) => (k === i ? fn(p) : p)), o), [edit])
  const editEls = useCallback((ids: string[], fn: (e: El) => El, o?: { record?: boolean }) => editPage(idx, p => ({ ...p, els: p.els.map(e => (ids.includes(e.id) ? fn(e) : e)) }), o), [editPage, idx])

  const undo = () => { const prev = past.current.pop(); if (!prev) return; future.current.push(clone(latest.current)); setEditingId(null); setSel([]); onChange(prev.pages, prev.design); force(n => n + 1) }
  const redo = () => { const next = future.current.pop(); if (!next) return; past.current.push(clone(latest.current)); setEditingId(null); setSel([]); onChange(next.pages, next.design); force(n => n + 1) }

  /* ---------- pages ---------- */
  const goto = (i: number) => { setCur(i); setSel([]); setEditingId(null) }
  const addPage = (k: LayoutKey) => { const np = pageFromLayout(k, design); edit(ps => [...ps.slice(0, idx + 1), np, ...ps.slice(idx + 1)]); setCur(idx + 1); setSel([]) }
  const dupPage = () => { const c = clone(page); c.id = uid(); c.els = c.els.map(e => ({ ...e, id: uid() })); edit(ps => [...ps.slice(0, idx + 1), c, ...ps.slice(idx + 1)]); setCur(idx + 1) }
  const delPage = async () => {
    if (pages.length <= 1) return
    if (page.els.length && !(await confirm({ title: `Delete page ${idx + 1}?`, body: 'The page and everything on it is removed. You can undo this straight afterwards.', confirmLabel: 'Delete page' }))) return
    edit(ps => ps.filter((_, k) => k !== idx)); setCur(Math.max(0, idx - 1)); setSel([])
  }
  const movePage = (from: number, to: number) => { if (to < 0 || to >= pages.length || from === to) return; edit(ps => { const a = [...ps]; const [m] = a.splice(from, 1); a.splice(to, 0, m); return a }); setCur(to) }

  /* ---------- elements ---------- */
  const addEl = (e: El) => {
    const off = (page.els.length % 6) * 18
    const placed = { ...e, x: Math.min(W - e.w, e.x + off), y: Math.min(H - e.h, e.y + off) } as El
    editPage(idx, p => ({ ...p, els: [...p.els, placed] })); setSel([placed.id]); setEditingId(null)
  }
  const removeSel = () => { const ids = selEls.filter(e => !e.locked).map(e => e.id); if (!ids.length) return; editPage(idx, p => ({ ...p, els: p.els.filter(e => !ids.includes(e.id)) })); setSel([]) }
  const dupSel = () => { if (!selEls.length) return; const copies = duplicateEls(selEls); editPage(idx, p => ({ ...p, els: [...p.els, ...copies] })); setSel(copies.map(c => c.id)) }
  const order = (how: 'front' | 'back' | 'forward' | 'backward') => editPage(idx, p => {
    const ids = new Set(sel); const els = [...p.els]
    if (how === 'front') return { ...p, els: [...els.filter(e => !ids.has(e.id)), ...els.filter(e => ids.has(e.id))] }
    if (how === 'back') return { ...p, els: [...els.filter(e => ids.has(e.id)), ...els.filter(e => !ids.has(e.id))] }
    const step = how === 'forward' ? 1 : -1
    const order = how === 'forward' ? [...els.keys()].reverse() : [...els.keys()]
    for (const i of order) { const j = i + step; if (ids.has(els[i].id) && j >= 0 && j < els.length && !ids.has(els[j].id)) [els[i], els[j]] = [els[j], els[i]] }
    return { ...p, els }
  })

  /* ---------- pointer: move, resize, rotate ---------- */
  const toPage = (cx: number, cy: number) => { const r = stageRef.current?.querySelector('[data-page-root]')?.getBoundingClientRect(); return r ? { x: (cx - r.left) / s, y: (cy - r.top) / s } : { x: 0, y: 0 } }

  useEffect(() => {
    const move = (ev: PointerEvent) => {
      const d = drag.current
      if (!d) return
      const { pages: ps, design: ds } = latest.current
      const pg = ps[idx]
      const { w: pw, h: ph } = pageSize(ds)
      if (d.mode === 'move') {
        const dx = (ev.clientX - d.sx) / s, dy = (ev.clientY - d.sy) / s
        if (!d.moved) { if (Math.hypot(dx, dy) * s < 3) return; d.moved = true; record() }
        const ids = [...d.orig.keys()]
        const boxes = ids.map(id => ({ ...d.orig.get(id)!, w: pg.els.find(e => e.id === id)!.w, h: pg.els.find(e => e.id === id)!.h }))
        const bx = Math.min(...boxes.map(b => b.x)) + dx, by = Math.min(...boxes.map(b => b.y)) + dy
        const bw = Math.max(...boxes.map(b => b.x + b.w)) - Math.min(...boxes.map(b => b.x)), bh = Math.max(...boxes.map(b => b.y + b.h)) - Math.min(...boxes.map(b => b.y))
        const others = pg.els.filter(e => !ids.includes(e.id)).map(e => ({ x: e.x, y: e.y, w: e.w, h: e.h }))
        const sn = ev.altKey ? { x: Math.round(bx), y: Math.round(by), guides: { x: null, y: null } } : snapBox({ x: bx, y: by, w: bw, h: bh }, others, pw, ph, 6 / s)
        setGuides(sn.guides)
        const sx = sn.x - Math.min(...boxes.map(b => b.x)), sy = sn.y - Math.min(...boxes.map(b => b.y))
        emit(ps.map((p, k) => (k === idx ? { ...p, els: p.els.map(e => (d.orig.has(e.id) ? { ...e, x: Math.round(d.orig.get(e.id)!.x + sx), y: Math.round(d.orig.get(e.id)!.y + sy) } : e)) } : p)))
      } else if (d.mode === 'resize') {
        const dx = (ev.clientX - d.sx) / s, dy = (ev.clientY - d.sy) / s
        if (!d.moved) { if (Math.hypot(dx, dy) * s < 2) return; d.moved = true; record() }
        let { x, y, w, h } = d.o
        if (d.h.includes('e')) w = d.o.w + dx
        if (d.h.includes('s')) h = d.o.h + dy
        if (d.h.includes('w')) { w = d.o.w - dx; x = d.o.x + dx }
        if (d.h.includes('n')) { h = d.o.h - dy; y = d.o.y + dy }
        if (ev.shiftKey && d.h.length === 2) { const r = d.o.w / d.o.h; if (Math.abs(w - d.o.w) > Math.abs(h - d.o.h)) { const nh = w / r; if (d.h.includes('n')) y = d.o.y + d.o.h - nh; h = nh } else { const nw = h * r; if (d.h.includes('w')) x = d.o.x + d.o.w - nw; w = nw } }
        if (w < 12) { if (d.h.includes('w')) x -= 12 - w; w = 12 }
        if (h < 8) { if (d.h.includes('n')) y -= 8 - h; h = 8 }
        emit(ps.map((p, k) => (k === idx ? { ...p, els: p.els.map(e => (e.id === d.id ? { ...e, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) } : e)) } : p)))
      } else {
        const p = toPage(ev.clientX, ev.clientY)
        if (!d.moved) { d.moved = true; record() }
        let a = (Math.atan2(p.y - d.cy, p.x - d.cx) * 180) / Math.PI + 90
        if (ev.shiftKey) a = Math.round(a / 15) * 15
        a = ((Math.round(a) + 540) % 360) - 180
        emit(ps.map((q, k) => (k === idx ? { ...q, els: q.els.map(e => (e.id === d.id ? { ...e, rot: a } : e)) } : q)))
      }
    }
    const up = () => { if (drag.current) { drag.current = null; setGuides({ x: null, y: null }) } }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up) }
  }, [idx, s, emit, record]) // eslint-disable-line react-hooks/exhaustive-deps

  const hooks: EditHooks | undefined = readOnly ? undefined : {
    selected: new Set(sel),
    editingId,
    onElDown: (ev, el) => {
      if (ev.button !== 0) return
      ev.stopPropagation()
      if (editingId && editingId !== el.id) setEditingId(null)
      const multi = ev.shiftKey || ev.ctrlKey || ev.metaKey
      let next = sel
      if (multi) next = sel.includes(el.id) ? sel.filter(i => i !== el.id) : [...sel, el.id]
      else if (!sel.includes(el.id)) next = [el.id]
      setSel(next)
      if (el.locked || multi) return
      const ids = next.includes(el.id) ? next : [el.id]
      drag.current = { mode: 'move', sx: ev.clientX, sy: ev.clientY, orig: new Map(page.els.filter(e => ids.includes(e.id) && !e.locked).map(e => [e.id, { x: e.x, y: e.y }])), moved: false }
    },
    onElDouble: el => { if (el.type === 'text') { setSel([el.id]); setEditingId(el.id) } },
    onCommitText: (id, html) => { setEditingId(null); if (page.els.find(e => e.id === id && e.type === 'text' && e.html === html)) return; editEls([id], e => (e.type === 'text' ? { ...e, html } : e)) },
  }
  const startResize = (ev: React.PointerEvent, h: Handle, el: El) => { ev.stopPropagation(); ev.preventDefault(); drag.current = { mode: 'resize', h, sx: ev.clientX, sy: ev.clientY, id: el.id, o: { x: el.x, y: el.y, w: el.w, h: el.h }, moved: false } }
  const startRotate = (ev: React.PointerEvent, el: El) => { ev.stopPropagation(); ev.preventDefault(); drag.current = { mode: 'rotate', id: el.id, cx: el.x + el.w / 2, cy: el.y + el.h / 2, moved: false } }

  /* ---------- keyboard ---------- */
  useEffect(() => {
    if (readOnly) return
    const key = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (typing(e.target)) return
      const k = e.key.toLowerCase()
      if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
      else if (mod && k === 'y') { e.preventDefault(); redo() }
      else if (mod && k === 'a') { e.preventDefault(); setSel(latest.current.pages[idx].els.map(x => x.id)) }
      else if (mod && k === 'd') { e.preventDefault(); dupSel() }
      else if (mod && (k === 'c' || k === 'x') && selEls.length) { clip.current = clone(selEls); if (k === 'x') removeSel() }
      else if (mod && k === 'v' && clip.current.length) { e.preventDefault(); const c = duplicateEls(clip.current); editPage(idx, p => ({ ...p, els: [...p.els, ...c] })); setSel(c.map(x => x.id)); clip.current = clone(c) }
      else if ((k === 'delete' || k === 'backspace') && sel.length) { e.preventDefault(); removeSel() }
      else if (k === 'escape') { setSel([]); setEditingId(null) }
      else if (k.startsWith('arrow') && selEls.length) {
        e.preventDefault()
        const n = e.shiftKey ? 10 : 1
        const dx = k === 'arrowleft' ? -n : k === 'arrowright' ? n : 0, dy = k === 'arrowup' ? -n : k === 'arrowdown' ? n : 0
        editEls(sel, x => (x.locked ? x : { ...x, x: x.x + dx, y: x.y + dy }))
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  /* ---------- picture picking ---------- */
  const onPicked = (ref: ImageRef, name: string) => {
    if (!pick) return
    if (pick.mode === 'new') addEl({ ...newImage(ref), alt: name })
    else if (pick.mode === 'replace') editEls([pick.id], e => (e.type === 'image' ? { ...e, src: ref, alt: e.alt || name } : e))
    else editPage(idx, p => ({ ...p, bg: { ...p.bg, kind: 'image', image: ref, dim: p.bg.dim || 0.25 } }))
  }

  /* ---------- the API for the page around the editor ---------- */
  useEffect(() => {
    onApi?.({
      addTextPage: (title, text) => { const np = pageFromLayout('text-image', design); np.name = title; np.els = [newText(design, 'heading'), newText(design, 'body')].map((e, i) => (e.type === 'text' ? { ...e, html: (i === 0 ? title : text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>'), w: pageSize(design).w - design.margin * 2, h: i === 0 ? 100 : pageSize(design).h - design.margin * 2 - 140, y: i === 0 ? design.margin : design.margin + 120, ts: { ...e.ts, size: i === 0 ? 40 : 20 } } : e)); edit(ps => [...ps, np]); setCur(pages.length) },
      selectedText: () => { const w = window.getSelection()?.toString() ?? ''; if (w.trim()) return w; const t = selEls.find(e => e.type === 'text'); return t && t.type === 'text' ? t.html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '' },
    })
  }) // eslint-disable-line react-hooks/exhaustive-deps

  const actions: InspectorActions = {
    front: () => order('front'), back: () => order('back'), forward: () => order('forward'), backward: () => order('backward'),
    duplicate: dupSel, remove: removeSel, lock: () => editEls(sel, e => ({ ...e, locked: !e.locked })),
    align: (a: Align) => editEls(sel, e => alignToPage(e, a, W, H)),
    replaceImage: () => { if (selEls[0]) setPick({ mode: 'replace', id: selEls[0].id }) }, pickBg: () => setPick({ mode: 'bg' }),
  }
  const changeTheme = (id: ThemeId) => { record(); const next = applyTheme(latest.current.pages, themeOf(latest.current.design.theme), themeOf(id)); onChange(next, { ...latest.current.design, theme: id }) }

  const INSERTS: { label: string; icon: typeof Type; make: () => El | 'image' }[] = [
    { label: 'Heading', icon: Heading1, make: () => newText(design, 'heading') }, { label: 'Subheading', icon: Heading2, make: () => newText(design, 'subheading') },
    { label: 'Text', icon: Type, make: () => newText(design, 'body') }, { label: 'Bulleted list', icon: ListIcon, make: () => newText(design, 'bullets') },
    { label: 'Quotation', icon: QuoteIcon, make: () => newText(design, 'quote') }, { label: 'Big number', icon: Hash, make: () => newText(design, 'stat') },
    { label: 'Callout box', icon: StickyNote, make: () => newText(design, 'callout') }, { label: 'Pull quote', icon: QuoteIcon, make: () => newText(design, 'pullquote') },
    { label: 'Highlight bar', icon: Heading2, make: () => newText(design, 'highlight') }, { label: 'Numbered list', icon: ListIcon, make: () => newText(design, 'numbered') },
    { label: 'Number badge', icon: Hash, make: () => newText(design, 'badge') }, { label: 'Label', icon: Tag, make: () => newText(design, 'label') },
    { label: 'Caption', icon: Captions, make: () => newText(design, 'caption') }, { label: 'Source note', icon: Captions, make: () => newText(design, 'source') }, { label: 'Picture', icon: ImagePlus, make: () => 'image' },
    { label: 'Chart from an analysis', icon: BarChart3, make: () => newChart() }, { label: 'Rectangle', icon: Square, make: () => newShape(design, 'rect') },
    { label: 'Circle', icon: Circle, make: () => newShape(design, 'ellipse') }, { label: 'Line', icon: Minus, make: () => newShape(design, 'line') },
  ]
  const tb = (label: string, icon: React.ReactNode, onClick: () => void, o: { disabled?: boolean; active?: boolean } = {}) => (
    <button type='button' aria-label={label} title={label} disabled={o.disabled} aria-pressed={o.active} onClick={onClick} className={cn('grid size-9 place-items-center rounded-lg border transition-colors disabled:opacity-40', o.active ? 'bg-primary text-primary-foreground border-transparent' : 'bg-white hover:bg-muted')}>{icon}</button>
  )

  return (
    <div className='flex flex-col gap-3'>
      <style>{STORY_CSS}</style>
      <div className='flex flex-wrap items-center gap-2' role='toolbar' aria-label='Story tools'>
        {tb('Undo', <Undo2 className='size-4' />, undo, { disabled: readOnly || past.current.length === 0 })}
        {tb('Redo', <Redo2 className='size-4' />, redo, { disabled: readOnly || future.current.length === 0 })}
        <span className='bg-border mx-1 h-6 w-px' aria-hidden='true' />
        <button ref={insertBtn} type='button' disabled={readOnly} aria-haspopup='menu' aria-expanded={insertOpen} onClick={() => setInsertOpen(o => !o)} className='bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium disabled:opacity-40'><Shapes className='size-4' aria-hidden='true' /> Insert</button>
        <Popover anchor={insertBtn} open={insertOpen} onClose={() => setInsertOpen(false)} role='menu' label='Insert' className='w-60 p-1'>
          {INSERTS.map(i => (
            <button key={i.label} type='button' role='menuitem' className='hover:bg-secondary flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm' onClick={() => { setInsertOpen(false); const m = i.make(); if (m === 'image') setPick({ mode: 'new' }); else addEl(m) }}><i.icon className='text-muted-foreground size-4' aria-hidden='true' />{i.label}</button>
          ))}
        </Popover>
        <button type='button' disabled={readOnly} onClick={() => setLayouts(true)} className='hover:bg-muted inline-flex h-9 items-center gap-1.5 rounded-lg border bg-white px-3 text-sm font-medium disabled:opacity-40'><Plus className='size-4' aria-hidden='true' /> New page</button>
        <span className='bg-border mx-1 h-6 w-px' aria-hidden='true' />
        {tb('Duplicate this page', <Copy className='size-4' />, dupPage, { disabled: readOnly })}
        {tb('Delete this page', <Trash2 className='size-4' />, () => void delPage(), { disabled: readOnly || pages.length <= 1 })}
        {tb('Move page earlier', <ArrowLeft className='size-4' />, () => movePage(idx, idx - 1), { disabled: readOnly || idx === 0 })}
        {tb('Move page later', <ArrowRight className='size-4' />, () => movePage(idx, idx + 1), { disabled: readOnly || idx === pages.length - 1 })}
        <div className='ml-auto flex items-center gap-2'>
          <span className='text-muted-foreground text-xs tabular-nums' aria-live='polite'>Page {idx + 1} of {pages.length}</span>
          <div className='w-28'><Select aria-label='Zoom' className='h-9 text-xs' value={zoom === 'fit' ? 'fit' : String(zoom)} onChange={v => setZoom(!v || v === 'fit' ? 'fit' : Number(v))} options={[{ value: 'fit', label: 'Fit to screen' }, { value: '0.5', label: '50%' }, { value: '0.75', label: '75%' }, { value: '1', label: '100%' }, { value: '1.5', label: '150%' }]} /></div>
          {tb('Show a grid', <Grid3x3 className='size-4' />, () => setGrid(g => !g), { active: grid })}
          <button type='button' onClick={() => setDesignOpen(true)} className='hover:bg-muted inline-flex h-9 items-center gap-1.5 rounded-lg border bg-white px-3 text-sm font-medium'><Palette className='size-4' aria-hidden='true' /> Design</button>
          <button type='button' onClick={() => setPresenting(true)} className='hover:bg-muted inline-flex h-9 items-center gap-1.5 rounded-lg border bg-white px-3 text-sm font-medium'><Presentation className='size-4' aria-hidden='true' /> Present</button>
        </div>
      </div>

      <div className='grid min-h-[36rem] gap-3 lg:h-[calc(100dvh-17rem)] lg:grid-cols-[11.5rem_minmax(0,1fr)_17.5rem]'>
        <nav aria-label='Pages' className='dark-scroll order-2 flex gap-3 overflow-auto rounded-xl border bg-white p-2.5 lg:order-1 lg:flex-col'>
          {pages.map((p, i) => (
            <div key={p.id} className='shrink-0'>
              <button
                type='button'
                aria-label={`Page ${i + 1}${p.name ? `: ${p.name}` : ''}`}
                aria-current={i === idx ? 'true' : undefined}
                draggable={!readOnly}
                onDragStart={e => { e.dataTransfer.setData('text/plain', String(i)); e.dataTransfer.effectAllowed = 'move' }}
                onDragOver={e => { if (!readOnly) { e.preventDefault(); setDragOver(i) } }}
                onDragLeave={() => setDragOver(null)}
                onDrop={e => { e.preventDefault(); setDragOver(null); const from = Number(e.dataTransfer.getData('text/plain')); if (Number.isFinite(from)) movePage(from, i) }}
                onClick={() => goto(i)}
                className={cn('block rounded-lg p-1 text-left transition-colors', i === idx ? 'bg-secondary ring-foreground ring-2' : 'hover:bg-muted', dragOver === i && 'ring-2 ring-blue-500')}
              >
                <Thumb page={p} design={design} index={i} total={pages.length} analyses={analysesMap} />
                <span className='text-muted-foreground mt-1 flex items-center justify-between gap-1 px-0.5 text-[11px]'><span className='tabular-nums'>{i + 1}</span><span className='truncate'>{p.name}</span></span>
              </button>
            </div>
          ))}
        </nav>

        <div
          ref={stageRef}
          className='order-1 flex min-h-[28rem] overflow-auto rounded-xl border bg-[#e7e5de] p-6 lg:order-2'
          onPointerDown={() => { if (!readOnly) { setSel([]); setEditingId(null) } }}
        >
          <div className='m-auto' style={{ width: W * s, height: H * s }}>
            <div data-page-root style={{ width: W, height: H, transform: `scale(${s})`, transformOrigin: 'top left', boxShadow: '0 10px 40px -12px rgba(0,0,0,0.35)' }} onPointerDown={e => e.stopPropagation()}>
              <PageView page={page} design={design} index={idx} total={pages.length} edit={hooks} analyses={analysesMap}>
                {grid && <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundImage: 'linear-gradient(rgba(37,99,235,.14) 1px, transparent 1px), linear-gradient(90deg, rgba(37,99,235,.14) 1px, transparent 1px)', backgroundSize: '40px 40px' }} />}
                {guides.x !== null && <div style={{ position: 'absolute', left: guides.x, top: 0, bottom: 0, width: 1 / s, background: '#2563eb', pointerEvents: 'none' }} />}
                {guides.y !== null && <div style={{ position: 'absolute', top: guides.y, left: 0, right: 0, height: 1 / s, background: '#2563eb', pointerEvents: 'none' }} />}
                {!readOnly && selEls.map(el => (
                  <div key={el.id} style={{ position: 'absolute', left: el.x, top: el.y, width: el.w, height: el.h, transform: el.rot ? `rotate(${el.rot}deg)` : undefined, outline: `${2 / s}px solid ${el.locked ? '#9ca3af' : '#2563eb'}`, pointerEvents: 'none' }}>
                    {selEls.length === 1 && !el.locked && editingId !== el.id && (
                      <>
                        {el.rot === 0 && HANDLES.map(hd => (
                          <div key={hd.h} data-handle={hd.h} onPointerDown={ev => startResize(ev, hd.h, el)} style={{ position: 'absolute', left: `calc(${hd.x * 100}% - ${6 / s}px)`, top: `calc(${hd.y * 100}% - ${6 / s}px)`, width: 12 / s, height: 12 / s, background: '#fff', border: `${1.5 / s}px solid #2563eb`, borderRadius: 3 / s, cursor: hd.cursor, pointerEvents: 'auto' }} />
                        ))}
                        <div data-handle='rotate' onPointerDown={ev => startRotate(ev, el)} title='Rotate (hold Shift to snap)' style={{ position: 'absolute', left: `calc(50% - ${7 / s}px)`, top: -30 / s, width: 14 / s, height: 14 / s, borderRadius: '50%', background: '#fff', border: `${1.5 / s}px solid #2563eb`, cursor: 'grab', pointerEvents: 'auto' }} />
                      </>
                    )}
                  </div>
                ))}
              </PageView>
            </div>
          </div>
        </div>

        <aside aria-label='Settings' className='dark-scroll order-3 overflow-y-auto rounded-xl border bg-white'>
          <div className='flex items-center gap-2 border-b px-4 py-2.5 text-xs font-semibold'><MousePointer2 className='size-3.5' aria-hidden='true' /> {selEls.length ? 'Selected' : 'Page'}<Layers className='text-muted-foreground ml-auto size-3.5' aria-hidden='true' /><span className='text-muted-foreground font-normal'>{page.els.length} on page</span></div>
          <Inspector design={design} page={page} els={selEls} editing={!!editingId} analyses={analyses} readOnly={readOnly} actions={actions}
            onEls={fn => editEls(sel, fn)} onPage={patch => editPage(idx, p => ({ ...p, ...patch }))} />
        </aside>
      </div>

      <LayoutPicker open={layouts} onClose={() => setLayouts(false)} design={design} onPick={addPage} />
      <DesignDialog open={designOpen} onClose={() => setDesignOpen(false)} design={design} onChange={d => { record(); onChange(latest.current.pages, d) }} onTheme={changeTheme} />
      <ImagePicker open={!!pick} onClose={() => setPick(null)} articleId={articleId} ensureSaved={ensureSaved} onPick={onPicked} />
      <Present open={presenting} onClose={() => setPresenting(false)} pages={pages} design={design} analyses={analysesMap} start={idx} />
    </div>
  )
}

