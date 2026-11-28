import { useMemo, type CSSProperties, type ReactNode } from 'react'

import { ChartView } from '@/components/data/chart-view'
import { buildChart } from '@/lib/data/charts'
import type { Analysis } from '@/lib/data/api'
import { useImageUrl } from '@/lib/story/assets'
import { escapeHtml, filterCss, FONTS, pageNumberLabel, pageSize, SHADOWS, themeOf, sanitizeHtml, type ChartEl, type Design, type El, type ImageEl, type ImageRef, type Page, type ShapeEl, type TextEl } from '@/lib/story/model'

/** Small rules for the lists inside text boxes. Included once by the editor and by every export. */
export const STORY_CSS = `
.story-text ul,.story-text ol{margin:0;padding-left:1.25em}.story-text li{margin:.15em 0}.story-text p,.story-text div{margin:0}
.story-text a{text-decoration:underline}.story-text sub,.story-text sup{font-size:.7em}
.story-page *{box-sizing:border-box}`

export type EditHooks = {
  selected: Set<string>
  editingId: string | null
  onElDown: (e: React.PointerEvent, el: El) => void
  onElDouble: (el: El) => void
  onCommitText: (id: string, html: string) => void
}

const key = (r: ImageRef) => `${r.kind}:${r.ref}`

function useUrl(ref: ImageRef | null, urls?: Map<string, string>): string | null {
  const live = useImageUrl(urls ? null : ref)
  return urls ? (ref ? (urls.get(key(ref)) ?? null) : null) : live
}

function textBoxStyle(e: TextEl): CSSProperties {
  const { ts, box } = e
  return {
    width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: e.vAlign === 'middle' ? 'center' : e.vAlign === 'bottom' ? 'flex-end' : 'flex-start',
    padding: box.pad, background: box.fill ?? 'transparent', border: box.stroke && box.strokeW ? `${box.strokeW}px solid ${box.stroke}` : undefined, borderRadius: box.radius, boxShadow: SHADOWS[box.shadow],
    fontFamily: FONTS[ts.font].stack, fontSize: ts.size, fontWeight: ts.weight, color: ts.color, textAlign: ts.align, lineHeight: ts.lh, letterSpacing: `${ts.ls}em`,
    fontStyle: ts.italic ? 'italic' : 'normal', textTransform: ts.upper ? 'uppercase' : 'none', overflow: 'hidden', wordBreak: 'break-word',
  }
}

function TextView({ el, edit }: { el: TextEl; edit?: EditHooks }) {
  const editing = edit?.editingId === el.id
  const html = useMemo(() => sanitizeHtml(el.html), [el.html])
  if (editing) {
    return (
      <div style={textBoxStyle(el)}>
        <div
          className='story-text'
          data-story-editing={el.id}
          contentEditable
          suppressContentEditableWarning
          spellCheck
          style={{ outline: 'none', minHeight: '1em', width: '100%' }}
          ref={n => { if (n && !n.dataset.ready) { n.dataset.ready = '1'; n.innerHTML = html; n.focus(); const r = document.createRange(); r.selectNodeContents(n); r.collapse(false); const s = window.getSelection(); s?.removeAllRanges(); s?.addRange(r) } }}
          onBlur={ev => edit?.onCommitText(el.id, sanitizeHtml((ev.currentTarget as HTMLElement).innerHTML))}
          onPointerDown={ev => ev.stopPropagation()}
          onKeyDown={ev => { if (ev.key === 'Escape') (ev.currentTarget as HTMLElement).blur() }}
        />
      </div>
    )
  }
  return <div style={textBoxStyle(el)}><div className='story-text' style={{ width: '100%' }} dangerouslySetInnerHTML={{ __html: html }} /></div>
}

function ImageView({ el, urls }: { el: ImageEl; urls?: Map<string, string> }) {
  const url = useUrl(el.src, urls)
  const wrap: CSSProperties = { width: '100%', height: '100%', borderRadius: el.radius, overflow: 'hidden', position: 'relative', boxShadow: SHADOWS[el.shadow], border: el.stroke && el.strokeW ? `${el.strokeW}px solid ${el.stroke}` : undefined, background: '#e4e0d5' }
  return (
    <div style={wrap}>
      {url ? (
        <img
          src={url}
          alt={el.alt}
          draggable={false}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: el.fit, objectPosition: `${el.fx}% ${el.fy}%`, transform: `scale(${el.zoom})${el.flipX ? ' scaleX(-1)' : ''}`, transformOrigin: `${el.fx}% ${el.fy}%`, filter: filterCss(el.filters), userSelect: 'none' }}
        />
      ) : (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#6b675f', fontSize: 16, fontFamily: FONTS.sans.stack, textAlign: 'center', padding: 12 }}>{el.src ? 'Loading picture…' : 'Choose a picture'}</div>
      )}
      {el.overlay && el.overlay.opacity > 0 && <div style={{ position: 'absolute', inset: 0, background: el.overlay.color, opacity: el.overlay.opacity }} />}
    </div>
  )
}

function ShapeView({ el }: { el: ShapeEl }) {
  const s: CSSProperties = { width: '100%', height: '100%', background: el.fill ?? 'transparent', border: el.stroke && el.strokeW ? `${el.strokeW}px solid ${el.stroke}` : undefined, borderRadius: el.shape === 'ellipse' ? '50%' : el.shape === 'line' ? 999 : el.radius, boxShadow: SHADOWS[el.shadow] }
  return <div style={s} />
}

function ChartBox({ el, analyses }: { el: ChartEl; analyses?: Map<string, Analysis> }) {
  const a = el.analysisId ? analyses?.get(el.analysisId) : null
  const model = useMemo(() => {
    if (!a?.snapshot) return null
    const cfg = a.config.chart && a.config.chart.type !== 'table' ? a.config.chart : { type: 'bar' as const }
    return buildChart({ columns: a.snapshot.columns, rows: a.snapshot.rows as never }, cfg, undefined)
  }, [a])
  let body: ReactNode
  if (!el.analysisId) body = <Note text='Choose a saved analysis for this chart' />
  else if (!a) body = <Note text='This analysis is no longer available' />
  else if (!model || model.error) body = <Note text={model?.error ?? 'This analysis has no saved result to draw'} />
  else body = <div style={{ flex: 1, minHeight: 0 }}><ChartView model={{ ...model, title: '' }} stacked={a.config.chart?.stacked} /></div>
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', padding: el.pad, background: el.fill ?? 'transparent', borderRadius: el.radius, fontFamily: FONTS.sans.stack, overflow: 'hidden' }}>
      {el.showTitle && a && <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 8, color: '#1f1e1c' }}>{a.config.chart?.title || a.title}</div>}
      {body}
    </div>
  )
}
const Note = ({ text }: { text: string }) => <div style={{ flex: 1, display: 'grid', placeItems: 'center', color: '#6b675f', fontSize: 15, textAlign: 'center', fontFamily: FONTS.sans.stack }}>{text}</div>

function ElView({ el, edit, urls, analyses }: { el: El; edit?: EditHooks; urls?: Map<string, string>; analyses?: Map<string, Analysis> }) {
  const inner = el.type === 'text' ? <TextView el={el} edit={edit} /> : el.type === 'image' ? <ImageView el={el} urls={urls} /> : el.type === 'shape' ? <ShapeView el={el} /> : <ChartBox el={el} analyses={analyses} />
  const editing = edit?.editingId === el.id
  return (
    <div
      data-el={el.id}
      onPointerDown={edit && !editing ? ev => edit.onElDown(ev, el) : undefined}
      onDoubleClick={edit && el.type === 'text' && !el.locked ? () => edit.onElDouble(el) : undefined}
      style={{ position: 'absolute', left: el.x, top: el.y, width: el.w, height: el.h, transform: el.rot ? `rotate(${el.rot}deg)` : undefined, opacity: el.opacity, cursor: edit ? (editing ? 'text' : el.locked ? 'default' : 'move') : undefined, touchAction: 'none' }}
    >
      {inner}
      {el.type === 'image' && el.caption && (
        <div style={{ position: 'absolute', left: 0, right: 0, top: '100%', marginTop: 6, fontSize: 13, color: '#6b675f', fontFamily: FONTS.sans.stack }}>{el.caption}</div>
      )}
    </div>
  )
}

const POS: Record<string, CSSProperties> = {
  bl: { bottom: 0, left: 0, textAlign: 'left' }, bc: { bottom: 0, left: 0, right: 0, textAlign: 'center' }, br: { bottom: 0, right: 0, textAlign: 'right' },
  tl: { top: 0, left: 0, textAlign: 'left' }, tc: { top: 0, left: 0, right: 0, textAlign: 'center' }, tr: { top: 0, right: 0, textAlign: 'right' },
}

/** One page, drawn at its true size with inline styles only (so the very same markup is used on screen, in print and in exports). */
export function PageView({ page, design, index, total, edit, urls, analyses, children }: { page: Page; design: Design; index: number; total: number; edit?: EditHooks; urls?: Map<string, string>; analyses?: Map<string, Analysis>; children?: ReactNode }) {
  const { w, h } = pageSize(design)
  const t = themeOf(design.theme)
  const bgUrl = useUrl(page.bg.kind === 'image' ? page.bg.image : null, urls)
  const bg: CSSProperties = page.bg.kind === 'gradient' ? { background: `linear-gradient(${page.bg.angle}deg, ${page.bg.color}, ${page.bg.color2})` } : page.bg.kind === 'image' && bgUrl ? { background: `center / cover no-repeat url("${bgUrl.replace(/"/g, '%22')}")` } : { background: page.bg.color }
  const label = pageNumberLabel(design, index, total, page.hideNumber)
  const m = Math.max(16, design.margin / 2)
  const mark: CSSProperties = { position: 'absolute', fontFamily: FONTS.sans.stack, fontSize: 14, color: page.bg.kind === 'color' || page.bg.kind === 'gradient' ? t.muted : '#ffffffcc', padding: `${m * 0.6}px ${m}px`, fontVariantNumeric: 'tabular-nums' }
  const sorted = page.els
  return (
    <div className='story-page' style={{ position: 'relative', width: w, height: h, overflow: 'hidden', ...bg }}>
      {page.bg.kind === 'image' && page.bg.dim > 0 && <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: page.bg.dim }} />}
      {sorted.map(el => <ElView key={el.id} el={el} edit={edit} urls={urls} analyses={analyses} />)}
      {design.header.show && design.header.text && <div style={{ ...mark, top: 0, left: 0, right: 0, textAlign: 'left' }} dangerouslySetInnerHTML={{ __html: escapeHtml(design.header.text) }} />}
      {design.footer.show && design.footer.text && <div style={{ ...mark, bottom: 0, left: 0, textAlign: 'left', ...(design.numbers.position === 'bl' && label ? { bottom: 28 } : {}) }} dangerouslySetInnerHTML={{ __html: escapeHtml(design.footer.text) }} />}
      {label && <div style={{ ...mark, ...POS[design.numbers.position] }}>{label}</div>}
      {children}
    </div>
  )
}
