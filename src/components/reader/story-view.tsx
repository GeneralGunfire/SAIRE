import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { ChevronLeft, ChevronRight, Expand, LayoutList, Minimize, Presentation } from 'lucide-react'

import { PageView } from '@/components/story/page-view'
import type { Analysis } from '@/lib/data/api'
import { imageUrl, type PubFull } from '@/lib/reader/api'
import { pageSize, storyToText, type ImageRef } from '@/lib/story/model'
import { cn } from '@/lib/utils'

/**
 * A published story, drawn exactly as it was designed. A page keeps its own shape: a portrait page is always shown
 * portrait and a landscape one landscape. Pages are only ever scaled, never re-flowed, so nothing moves or is cut off.
 */

function useWidth(ref: React.RefObject<HTMLElement | null>) {
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)))
    ro.observe(el)
    setW(Math.floor(el.getBoundingClientRect().width))
    return () => ro.disconnect()
  }, [ref])
  return w
}

type Common = { pub: PubFull; urls: Map<string, string>; analyses: Map<string, Analysis> }

function Scaled({ pub, urls, analyses, index, scale }: Common & { index: number; scale: number }) {
  const design = pub.design!
  const page = pub.pages![index]
  const { w, h } = pageSize(design)
  return (
    <div style={{ width: Math.round(w * scale), height: Math.round(h * scale), position: 'relative', overflow: 'hidden', borderRadius: 6 }}>
      <div style={{ width: w, height: h, transform: `scale(${scale})`, transformOrigin: 'top left', position: 'absolute', top: 0, left: 0 }}>
        <PageView page={page} design={design} index={index} total={pub.pages!.length} urls={urls} analyses={analyses} />
      </div>
    </div>
  )
}

export function StoryView({ pub, onProgress }: { pub: PubFull; onProgress?: (p: number) => void }) {
  const pages = pub.pages ?? []
  const design = pub.design
  const [mode, setMode] = useState<'scroll' | 'slides'>('scroll')
  const [i, setI] = useState(0)
  const [full, setFull] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const width = useWidth(box)

  const urls = useMemo(() => {
    const m = new Map<string, string>()
    const add = (r: ImageRef | null | undefined) => { if (r) { const u = imageUrl(r); if (u) m.set(`${r.kind}:${r.ref}`, u) } }
    for (const p of pages) { add(p.bg.image); for (const e of p.els) if (e.type === 'image') add(e.src) }
    return m
  }, [pages])
  const analyses = useMemo(() => new Map(pub.analyses.map(a => [a.id, { id: a.id, title: a.title, config: a.config, snapshot: a.snapshot } as unknown as Analysis])), [pub.analyses])

  const go = useCallback((n: number) => setI(Math.max(0, Math.min(pages.length - 1, n))), [pages.length])
  useEffect(() => { if (mode === 'slides') onProgress?.(pages.length > 1 ? i / (pages.length - 1) : 1) }, [mode, i, pages.length, onProgress])
  useEffect(() => {
    const f = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', f)
    return () => document.removeEventListener('fullscreenchange', f)
  }, [])

  // swipe on touch screens
  const sx = useRef<number | null>(null)

  if (!design || pages.length === 0) return <p className='text-r-muted'>This story has no pages.</p>
  const { w, h } = pageSize(design)
  const portrait = h > w
  // a portrait page is held to a comfortable reading width; a landscape one may use the full column
  const maxW = portrait ? 620 : 1040
  const scrollW = Math.max(240, Math.min(width || maxW, maxW))
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const slideScale = Math.min((width || w) / w, ((full ? vh : Math.min(vh * 0.78, 900)) - 8) / h)

  const toggleFull = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void wrap.current?.requestFullscreen?.().catch(() => null) }

  return (
    <div ref={wrap} className={cn('r-story', full && 'bg-r-bg flex flex-col justify-center p-4')}>
      <div className='r-noprint mb-5 flex flex-wrap items-center justify-between gap-3'>
        <div role='group' aria-label='How to view this story' className='border-r-line inline-flex rounded-lg border p-0.5 text-sm'>
          <button type='button' aria-pressed={mode === 'scroll'} onClick={() => setMode('scroll')} className={cn('inline-flex h-9 items-center gap-2 rounded-md px-3 font-medium', mode === 'scroll' ? 'bg-r-fg text-r-bg' : 'hover:bg-r-surface')}><LayoutList className='size-4' aria-hidden='true' /> Scroll</button>
          <button type='button' aria-pressed={mode === 'slides'} onClick={() => { setMode('slides'); setI(0) }} className={cn('inline-flex h-9 items-center gap-2 rounded-md px-3 font-medium', mode === 'slides' ? 'bg-r-fg text-r-bg' : 'hover:bg-r-surface')}><Presentation className='size-4' aria-hidden='true' /> One page at a time</button>
        </div>
        <p className='text-r-muted text-sm'>{pages.length} page{pages.length === 1 ? '' : 's'} · {portrait ? 'portrait' : 'landscape'}</p>
      </div>

      <div ref={box} className='w-full'>
        {mode === 'scroll' ? (
          <ol className='flex flex-col items-center gap-7'>
            {pages.map((p, n) => (
              <li key={p.id} aria-label={`Page ${n + 1} of ${pages.length}`} className='shadow-[0_1px_2px_rgba(0,0,0,.12),0_8px_30px_-12px_rgba(0,0,0,.35)] rounded-md'>
                <Scaled pub={pub} urls={urls} analyses={analyses} index={n} scale={scrollW / w} />
              </li>
            ))}
          </ol>
        ) : (
          <div role='region' aria-roledescription='carousel' aria-label='Story pages' tabIndex={0}
            onKeyDown={e => { if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(i + 1) } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(i - 1) } else if (e.key === 'Home') go(0); else if (e.key === 'End') go(pages.length - 1) }}
            onPointerDown={e => { sx.current = e.clientX }} onPointerUp={e => { if (sx.current != null) { const d = e.clientX - sx.current; if (Math.abs(d) > 50) go(i + (d < 0 ? 1 : -1)); sx.current = null } }}
            className='flex flex-col items-center gap-4 outline-none'>
            <div aria-label={`Page ${i + 1} of ${pages.length}`} className='shadow-[0_1px_2px_rgba(0,0,0,.12),0_8px_30px_-12px_rgba(0,0,0,.35)] rounded-md'>
              <Scaled pub={pub} urls={urls} analyses={analyses} index={i} scale={slideScale} />
            </div>
            <div className='flex items-center gap-3'>
              <button type='button' aria-label='Previous page' disabled={i === 0} onClick={() => go(i - 1)} className='border-r-line hover:bg-r-surface grid size-10 place-items-center rounded-full border disabled:opacity-35'><ChevronLeft className='size-5' /></button>
              <p className='text-sm tabular-nums' aria-live='polite'>Page {i + 1} of {pages.length}</p>
              <button type='button' aria-label='Next page' disabled={i === pages.length - 1} onClick={() => go(i + 1)} className='border-r-line hover:bg-r-surface grid size-10 place-items-center rounded-full border disabled:opacity-35'><ChevronRight className='size-5' /></button>
              <button type='button' aria-label={full ? 'Leave full screen' : 'Full screen'} onClick={toggleFull} className='border-r-line hover:bg-r-surface grid size-10 place-items-center rounded-full border'>{full ? <Minimize className='size-4' /> : <Expand className='size-4' />}</button>
            </div>
            <div className='bg-r-line h-1 w-full max-w-md overflow-hidden rounded-full' aria-hidden='true'><div className='bg-r-accent h-full transition-[width] motion-reduce:transition-none' style={{ width: `${((i + 1) / pages.length) * 100}%` }} /></div>
          </div>
        )}
      </div>

      <details className='border-r-line r-noprint mt-8 rounded-xl border p-4'>
        <summary className='cursor-pointer text-sm font-medium'>Read this story as plain text</summary>
        <div className='r-prose mt-4 whitespace-pre-line'>{storyToText(pub.pages)}</div>
      </details>
    </div>
  )
}
