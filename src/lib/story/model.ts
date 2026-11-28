/**
 * The model for a "story": an article made of designed pages. Everything here is plain data and pure functions, so it
 * can be tested and also used to draw a page (on screen, in the thumbnails, in present mode and in the exports).
 */

export type ImageRef = { kind: 'asset' | 'stock'; ref: string } // asset: a path in the private bucket; stock: a file shipped with the app
export type Shadow = 'none' | 'soft' | 'strong'
export type FontKey = 'sans' | 'public' | 'dm' | 'manrope' | 'work' | 'source' | 'figtree' | 'serif' | 'mono'

const SANS_FALLBACK = "system-ui, -apple-system, 'Segoe UI', sans-serif"
/** The typefaces a story can use. Everything after Inter is a clean, professional sans that sits close to it; they are
 *  hosted with the site (see styles.css), so a reader sees the same letters you chose. */
export const FONTS: Record<FontKey, { label: string; stack: string }> = {
  sans: { label: 'Inter', stack: `Inter, ${SANS_FALLBACK}` },
  public: { label: 'Public Sans', stack: `'Public Sans', Inter, ${SANS_FALLBACK}` },
  dm: { label: 'DM Sans', stack: `'DM Sans', Inter, ${SANS_FALLBACK}` },
  manrope: { label: 'Manrope', stack: `Manrope, Inter, ${SANS_FALLBACK}` },
  work: { label: 'Work Sans', stack: `'Work Sans', Inter, ${SANS_FALLBACK}` },
  source: { label: 'Source Sans', stack: `'Source Sans 3', Inter, ${SANS_FALLBACK}` },
  figtree: { label: 'Figtree', stack: `Figtree, Inter, ${SANS_FALLBACK}` },
  serif: { label: 'Serif', stack: "Georgia, 'Times New Roman', serif" },
  mono: { label: 'Mono', stack: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" },
}

export type TextStyle = { font: FontKey; size: number; weight: 400 | 500 | 600 | 700 | 800; color: string; align: 'left' | 'center' | 'right' | 'justify'; lh: number; ls: number; italic: boolean; upper: boolean }
export type Box = { fill: string | null; stroke: string | null; strokeW: number; radius: number; pad: number; shadow: Shadow }
export type Filters = { brightness: number; contrast: number; saturate: number; grayscale: number; sepia: number; blur: number }

type Base = { id: string; x: number; y: number; w: number; h: number; rot: number; opacity: number; locked: boolean; name: string }
export type TextEl = Base & { type: 'text'; html: string; ts: TextStyle; box: Box; vAlign: 'top' | 'middle' | 'bottom' }
export type ImageEl = Base & { type: 'image'; src: ImageRef | null; alt: string; fit: 'cover' | 'contain'; zoom: number; fx: number; fy: number; flipX: boolean; radius: number; stroke: string | null; strokeW: number; shadow: Shadow; filters: Filters; overlay: { color: string; opacity: number } | null; caption: string }
export type ShapeEl = Base & { type: 'shape'; shape: 'rect' | 'ellipse' | 'line'; fill: string | null; stroke: string | null; strokeW: number; radius: number; shadow: Shadow }
export type ChartEl = Base & { type: 'chart'; analysisId: string | null; showTitle: boolean; fill: string | null; radius: number; pad: number }
export type El = TextEl | ImageEl | ShapeEl | ChartEl

export type PageBg = { kind: 'color' | 'gradient' | 'image'; color: string; color2: string; angle: number; image: ImageRef | null; dim: number }
export type Page = { id: string; name: string; bg: PageBg; els: El[]; notes: string; hideNumber: boolean }

export const SIZES = {
  '16:9': { label: 'Widescreen 16:9', w: 1280, h: 720 },
  '4:3': { label: 'Standard 4:3', w: 1200, h: 900 },
  square: { label: 'Square', w: 1000, h: 1000 },
  A4: { label: 'A4 portrait', w: 794, h: 1123 },
  A4L: { label: 'A4 landscape', w: 1123, h: 794 },
} as const
export type SizeKey = keyof typeof SIZES

export type NumberFormat = 'n' | 'page-n' | 'n-of-m'
export type NumberPos = 'bl' | 'bc' | 'br' | 'tl' | 'tc' | 'tr'
export type Design = {
  size: SizeKey
  theme: ThemeId
  margin: number
  numbers: { show: boolean; format: NumberFormat; position: NumberPos; start: number; skipFirst: boolean }
  header: { show: boolean; text: string }
  footer: { show: boolean; text: string }
}

export type Theme = { id: string; name: string; bg: string; surface: string; text: string; muted: string; accent: string; accent2: string }
export const THEMES = [
  { id: 'paper', name: 'Paper', bg: '#fbfaf7', surface: '#f1eee6', text: '#1f1e1c', muted: '#6b675f', accent: '#2563eb', accent2: '#1e3a8a' },
  { id: 'ink', name: 'Ink', bg: '#1f1e1c', surface: '#2c2b28', text: '#f5f2ec', muted: '#a8a398', accent: '#60a5fa', accent2: '#93c5fd' },
  { id: 'sea', name: 'Sea', bg: '#eef4fb', surface: '#dbe8f7', text: '#10243d', muted: '#4b6584', accent: '#1d4ed8', accent2: '#0f766e' },
  { id: 'sand', name: 'Sand', bg: '#f4ede1', surface: '#e8dcc6', text: '#2b2418', muted: '#7a6d58', accent: '#9a3412', accent2: '#1e40af' },
  { id: 'mono', name: 'Mono', bg: '#ffffff', surface: '#f0f0f0', text: '#111111', muted: '#6b6b6b', accent: '#111111', accent2: '#6b6b6b' },
  { id: 'slate', name: 'Slate', bg: '#f1f4f8', surface: '#e1e7ef', text: '#17212e', muted: '#566377', accent: '#3b5bdb', accent2: '#0b7285' },
  { id: 'forest', name: 'Forest', bg: '#f3f6f1', surface: '#dde7d8', text: '#14261a', muted: '#53695a', accent: '#2f7d4f', accent2: '#8a5a00' },
  { id: 'midnight', name: 'Midnight', bg: '#0f1b2d', surface: '#1b2b44', text: '#eef3fb', muted: '#9db0cc', accent: '#5aa2ff', accent2: '#7ee0c3' },
  { id: 'clay', name: 'Clay', bg: '#f7efe9', surface: '#ecd9cc', text: '#2d1b14', muted: '#7d6355', accent: '#b4442b', accent2: '#1f5f8b' },
] as const satisfies readonly Theme[]
export type ThemeId = (typeof THEMES)[number]['id']
export const themeOf = (id: string): Theme => THEMES.find(t => t.id === id) ?? THEMES[0]

let n = 0
export const uid = () => `${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

export const defaultDesign = (): Design => ({
  size: '16:9', theme: 'paper', margin: 64,
  numbers: { show: true, format: 'n', position: 'br', start: 1, skipFirst: true },
  header: { show: false, text: '' }, footer: { show: false, text: '' },
})
export const pageSize = (d: Design) => SIZES[d.size] ?? SIZES['16:9']

export const defaultFilters = (): Filters => ({ brightness: 100, contrast: 100, saturate: 100, grayscale: 0, sepia: 0, blur: 0 })
export const defaultBox = (): Box => ({ fill: null, stroke: null, strokeW: 0, radius: 0, pad: 0, shadow: 'none' })
const base = (type: El['type'], x: number, y: number, w: number, h: number, name: string): Base & { type: El['type'] } => ({ id: uid(), type, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), rot: 0, opacity: 1, locked: false, name })

export const blankPage = (d: Design, name = 'Page'): Page => {
  const t = themeOf(d.theme)
  return { id: uid(), name, bg: { kind: 'color', color: t.bg, color2: t.surface, angle: 135, image: null, dim: 0 }, els: [], notes: '', hideNumber: false }
}

/* ---------- elements people can add ---------- */

export function newText(d: Design, kind: 'heading' | 'subheading' | 'body' | 'quote' | 'stat' | 'caption' | 'label' | 'bullets' | 'callout' | 'badge' | 'source' | 'highlight' | 'pullquote' | 'numbered', at?: { x: number; y: number }): TextEl {
  const t = themeOf(d.theme)
  const { w: W } = pageSize(d)
  const m = d.margin
  const sans = (size: number, weight: TextStyle['weight'], color = t.text, extra: Partial<TextStyle> = {}): TextStyle => ({ font: 'sans', size, weight, color, align: 'left', lh: 1.35, ls: 0, italic: false, upper: false, ...extra })
  const el = (w: number, h: number, html: string, ts: TextStyle, box: Partial<Box> = {}, name: string, vAlign: TextEl['vAlign'] = 'top'): TextEl => ({
    ...base('text', at?.x ?? m, at?.y ?? m, w, h, name), type: 'text', html, ts, box: { ...defaultBox(), ...box }, vAlign,
  })
  switch (kind) {
    case 'heading': return el(W - m * 2, 120, 'A clear heading', sans(64, 700, t.text, { lh: 1.08, ls: -0.02 }), {}, 'Heading', 'middle')
    case 'subheading': return el(W - m * 2, 70, 'A supporting line', sans(28, 500, t.muted, { lh: 1.3 }), {}, 'Subheading')
    case 'body': return el(Math.min(560, W - m * 2), 220, 'Write the story here. Select the box and use the panel on the right to change the typeface, size, colour and spacing. Double-click to edit the words.', sans(20, 400, t.text, { lh: 1.55 }), {}, 'Text')
    case 'bullets': return el(Math.min(560, W - m * 2), 200, '<ul><li>First point</li><li>Second point</li><li>Third point</li></ul>', sans(22, 400, t.text, { lh: 1.5 }), {}, 'List')
    case 'quote': return el(Math.min(760, W - m * 2), 220, '“A short quotation that carries the point.”', { font: 'serif', size: 36, weight: 400, color: t.text, align: 'left', lh: 1.3, ls: 0, italic: true, upper: false }, { stroke: null }, 'Quote', 'middle')
    case 'stat': return el(320, 170, '<b>42%</b><br><span style="font-size:20px;font-weight:400">of payments were late</span>', sans(88, 800, t.accent, { lh: 1.0, ls: -0.03 }), {}, 'Big number', 'middle')
    case 'caption': return el(420, 40, 'Caption: what the picture shows, and where it is from', sans(14, 400, t.muted, { lh: 1.4 }), {}, 'Caption')
    case 'label': return el(180, 40, 'Label', sans(13, 700, t.bg, { ls: 0.1, upper: true, align: 'center' }), { fill: t.accent, radius: 999, pad: 6 }, 'Label', 'middle')
    case 'badge': return el(72, 72, '1', sans(32, 800, t.bg, { align: 'center', lh: 1 }), { fill: t.accent, radius: 999 }, 'Number badge', 'middle')
    case 'source': return el(520, 32, 'Source: name of the report or dataset, year', sans(13, 400, t.muted, { lh: 1.4, italic: true }), {}, 'Source note')
    case 'highlight': return el(520, 90, 'A sentence that deserves emphasis', sans(30, 700, '#ffffff', { lh: 1.2 }), { fill: t.accent, radius: 12, pad: 20 }, 'Highlight bar', 'middle')
    case 'pullquote': return el(Math.min(560, W - m * 2), 200, '“The figure that changes the argument.”', { font: 'serif', size: 34, weight: 400, color: t.accent, align: 'left', lh: 1.25, ls: 0, italic: true, upper: false }, { fill: t.surface, radius: 16, pad: 28 }, 'Pull quote', 'middle')
    case 'numbered': return el(Math.min(560, W - m * 2), 220, '<ol><li>First step</li><li>Second step</li><li>Third step</li></ol>', sans(24, 500, t.text, { lh: 1.5 }), {}, 'Numbered list')
    case 'callout': return el(520, 160, 'A key point worth setting apart from the rest of the text.', sans(22, 500, t.text, { lh: 1.45 }), { fill: t.surface, radius: 16, pad: 24 }, 'Callout', 'middle')
  }
}

export function newShape(d: Design, shape: ShapeEl['shape'], at?: { x: number; y: number }): ShapeEl {
  const t = themeOf(d.theme)
  const e = base('shape', at?.x ?? 120, at?.y ?? 120, shape === 'line' ? 360 : 240, shape === 'line' ? 6 : 160, shape === 'line' ? 'Line' : shape === 'ellipse' ? 'Circle' : 'Rectangle')
  return { ...e, type: 'shape', shape, fill: shape === 'line' ? t.accent : t.surface, stroke: null, strokeW: 0, radius: shape === 'rect' ? 12 : 0, shadow: 'none' }
}

export function newImage(src: ImageRef | null, at?: { x: number; y: number; w?: number; h?: number }): ImageEl {
  const e = base('image', at?.x ?? 100, at?.y ?? 100, at?.w ?? 480, at?.h ?? 320, 'Image')
  return { ...e, type: 'image', src, alt: '', fit: 'cover', zoom: 1, fx: 50, fy: 50, flipX: false, radius: 0, stroke: null, strokeW: 0, shadow: 'none', filters: defaultFilters(), overlay: null, caption: '' }
}

export function newChart(at?: { x: number; y: number }): ChartEl {
  const e = base('chart', at?.x ?? 100, at?.y ?? 100, 560, 360, 'Chart')
  return { ...e, type: 'chart', analysisId: null, showTitle: true, fill: '#ffffff', radius: 16, pad: 16 }
}

/* ---------- page layouts ---------- */

export type LayoutKey = 'blank' | 'title' | 'section' | 'text-image' | 'image-text' | 'full-image' | 'stat' | 'quote' | 'chart' | 'two-column'
  | 'cover' | 'magazine' | 'poster' | 'article' | 'infographic' | 'three-stats' | 'timeline' | 'sidebar' | 'grid' | 'agenda' | 'quote-image' | 'closing'
export type Orient = 'any' | 'portrait' | 'landscape'
export const LAYOUTS: { key: LayoutKey; label: string; hint: string; orient: Orient }[] = [
  { key: 'title', label: 'Title page', hint: 'Headline, subtitle and a strong picture', orient: 'any' },
  { key: 'section', label: 'Section break', hint: 'A large heading to start a part', orient: 'any' },
  { key: 'text-image', label: 'Text and picture', hint: 'Words on the left, a photograph on the right', orient: 'any' },
  { key: 'image-text', label: 'Picture and text', hint: 'A photograph on the left, words on the right', orient: 'any' },
  { key: 'full-image', label: 'Full picture', hint: 'A picture across the whole page with a caption', orient: 'any' },
  { key: 'stat', label: 'Big number', hint: 'One figure, with what it means', orient: 'any' },
  { key: 'quote', label: 'Quotation', hint: 'A pull quote with who said it', orient: 'any' },
  { key: 'chart', label: 'Chart', hint: 'A saved analysis with a heading', orient: 'any' },
  { key: 'two-column', label: 'Two columns', hint: 'Two blocks of text side by side', orient: 'any' },
  { key: 'cover', label: 'Photo cover', hint: 'A full-bleed photograph with the title over it', orient: 'any' },
  { key: 'magazine', label: 'Magazine cover', hint: 'A tall picture, a label and a big title', orient: 'portrait' },
  { key: 'poster', label: 'Poster', hint: 'Huge heading, a picture and one number', orient: 'portrait' },
  { key: 'article', label: 'Article page', hint: 'Heading, standfirst and two columns of text', orient: 'portrait' },
  { key: 'infographic', label: 'Infographic', hint: 'Three figures stacked down the page', orient: 'portrait' },
  { key: 'three-stats', label: 'Three figures', hint: 'Three big numbers with a line each', orient: 'any' },
  { key: 'timeline', label: 'Timeline', hint: 'Three numbered steps along a line', orient: 'any' },
  { key: 'sidebar', label: 'Sidebar', hint: 'A tinted side column and the main text', orient: 'landscape' },
  { key: 'grid', label: 'Picture grid', hint: 'Four pictures with captions', orient: 'any' },
  { key: 'agenda', label: 'Contents', hint: 'A heading and a numbered list', orient: 'any' },
  { key: 'quote-image', label: 'Quote and picture', hint: 'A picture beside a quotation on a dark panel', orient: 'landscape' },
  { key: 'closing', label: 'Closing page', hint: 'Thank you, sources and contact', orient: 'any' },
  { key: 'blank', label: 'Blank', hint: 'Start from nothing', orient: 'any' },
]

export function pageFromLayout(key: LayoutKey, d: Design): Page {
  const t = themeOf(d.theme)
  const { w: W, h: H } = pageSize(d)
  const m = d.margin
  const p = blankPage(d, LAYOUTS.find(l => l.key === key)?.label ?? 'Page')
  const at = (e: El, x: number, y: number, w: number, h: number): El => ({ ...e, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) })
  const text = (kind: Parameters<typeof newText>[1], html: string | null, x: number, y: number, w: number, h: number, patch: (e: TextEl) => TextEl = e => e): El => {
    const e = newText(d, kind)
    return at(patch({ ...e, html: html ?? e.html }), x, y, w, h)
  }
  const portrait = H > W
  switch (key) {
    case 'blank': break
    case 'title':
      p.els = portrait
        ? [at(newImage(null), 0, 0, W, H * 0.5), text('heading', 'The title of the story', m, H * 0.56, W - m * 2, 200, e => ({ ...e, vAlign: 'top' })), text('subheading', 'A line that says what it is about', m, H * 0.56 + 210, W - m * 2, 80)]
        : [at(newImage(null), W * 0.5, 0, W * 0.5, H), text('heading', 'The title of the story', m, H * 0.3, W * 0.5 - m * 1.5, 200), text('subheading', 'A line that says what it is about', m, H * 0.3 + 210, W * 0.5 - m * 1.5, 80)]
      break
    case 'section':
      p.bg = { ...p.bg, color: t.text === '#111111' ? '#111111' : t.accent2, color2: t.accent, kind: 'gradient' }
      p.els = [text('heading', 'Part one', m, H * 0.38, W - m * 2, 160, e => ({ ...e, ts: { ...e.ts, color: '#ffffff', size: 84 } })), text('subheading', 'What this part covers', m, H * 0.38 + 170, W - m * 2, 70, e => ({ ...e, ts: { ...e.ts, color: '#ffffffcc' } }))]
      break
    case 'text-image':
      p.els = [text('heading', 'Heading', m, m, W * 0.5 - m * 1.5, 110, e => ({ ...e, ts: { ...e.ts, size: 44 } })), text('body', null, m, m + 130, W * 0.5 - m * 1.5, H - m * 2 - 130), at(newImage(null), W * 0.5 + m * 0.25, m, W * 0.5 - m * 1.25, H - m * 2)]
      break
    case 'image-text':
      p.els = [at(newImage(null), m, m, W * 0.5 - m * 1.25, H - m * 2), text('heading', 'Heading', W * 0.5 + m * 0.25, m, W * 0.5 - m * 1.25, 110, e => ({ ...e, ts: { ...e.ts, size: 44 } })), text('body', null, W * 0.5 + m * 0.25, m + 130, W * 0.5 - m * 1.25, H - m * 2 - 130)]
      break
    case 'full-image':
      p.els = [at(newImage(null), 0, 0, W, H), text('caption', 'Caption: what the picture shows', m, H - m - 36, W - m * 2, 40, e => ({ ...e, ts: { ...e.ts, color: '#ffffff', size: 16 } }))]
      break
    case 'stat':
      p.els = [text('stat', null, m, H * 0.28, W * 0.5 - m, 260, e => ({ ...e, ts: { ...e.ts, size: 140 } })), text('body', 'Say what the figure measures, over what period, and where it comes from.', W * 0.5, H * 0.34, W * 0.5 - m, 200)]
      break
    case 'quote':
      p.els = [text('quote', null, m * 1.5, H * 0.25, W - m * 3, 300, e => ({ ...e, ts: { ...e.ts, size: 48 } })), text('caption', '— Name, role', m * 1.5, H * 0.25 + 320, W - m * 3, 40, e => ({ ...e, ts: { ...e.ts, size: 18 } }))]
      break
    case 'chart':
      p.els = [text('heading', 'What the numbers show', m, m, W - m * 2, 90, e => ({ ...e, ts: { ...e.ts, size: 40 } })), at(newChart(), m, m + 110, W - m * 2, H - m * 2 - 110)]
      break
    case 'two-column':
      p.els = [text('heading', 'Heading', m, m, W - m * 2, 90, e => ({ ...e, ts: { ...e.ts, size: 40 } })), text('body', null, m, m + 110, (W - m * 3) / 2, H - m * 2 - 110), text('body', null, m * 2 + (W - m * 3) / 2, m + 110, (W - m * 3) / 2, H - m * 2 - 110)]
      break
    case 'cover': {
      const white = (e: TextEl): TextEl => ({ ...e, ts: { ...e.ts, color: '#ffffff' } })
      p.els = [at(newImage(null), 0, 0, W, H), at({ ...newShape(d, 'rect'), fill: '#000000', opacity: 0.35, radius: 0 } as El, 0, H * 0.45, W, H * 0.55), text('heading', 'The title of the story', m, H - m - 300, W - m * 2, 200, e => white({ ...e, vAlign: 'bottom', ts: { ...e.ts, size: portrait ? 72 : 80 } })), text('subheading', 'A line that says what it is about', m, H - m - 90, W - m * 2, 70, e => white(e))]
      break
    }
    case 'magazine':
      p.els = [at(newImage(null), 0, 0, W, H * 0.58), text('label', 'Investigation', m, H * 0.58 + m * 0.5, 190, 40), text('heading', 'The title of the story', m, H * 0.58 + m * 0.5 + 60, W - m * 2, H * 0.2, e => ({ ...e, ts: { ...e.ts, size: portrait ? 64 : 56 } })), text('subheading', 'A line that says what it is about', m, H - m - 90, W - m * 2, 80)]
      break
    case 'poster':
      p.els = [text('heading', 'One bold claim', m, m, W - m * 2, H * 0.22, e => ({ ...e, ts: { ...e.ts, size: portrait ? 84 : 72, weight: 800 } })), at(newImage(null), m, H * 0.3, W - m * 2, H * 0.34), text('stat', null, m, H * 0.68, (W - m * 2) * 0.5, H * 0.2, e => ({ ...e, ts: { ...e.ts, size: 96 } })), text('body', 'What the number measures, and where it comes from.', m + (W - m * 2) * 0.52, H * 0.7, (W - m * 2) * 0.48, H * 0.18), text('source', null, m, H - m - 28, W - m * 2, 30)]
      break
    case 'article': {
      const cw = (W - m * 3) / 2
      p.els = [text('label', 'Feature', m, m, 150, 36), text('heading', 'A headline that earns the read', m, m + 56, W - m * 2, 190, e => ({ ...e, ts: { ...e.ts, size: portrait ? 56 : 48 } })), text('subheading', 'A standfirst: the story in two lines.', m, m + 260, W - m * 2, 90), text('body', null, m, m + 370, cw, H - m * 2 - 410), text('body', null, m * 2 + cw, m + 370, cw, H - m * 2 - 410), text('source', null, m, H - m - 28, W - m * 2, 30)]
      break
    }
    case 'infographic': {
      const rowH = (H - m * 2 - 160) / 3
      p.els = [text('heading', 'The picture in three numbers', m, m, W - m * 2, 130, e => ({ ...e, ts: { ...e.ts, size: 48 } })),
        ...[0, 1, 2].flatMap(i => [text('stat', null, m, m + 150 + i * rowH, (W - m * 2) * 0.42, rowH - 20, e => ({ ...e, ts: { ...e.ts, size: 76 } })), text('body', 'What this figure shows and why it matters.', m + (W - m * 2) * 0.46, m + 150 + i * rowH + 20, (W - m * 2) * 0.54, rowH - 40)]),
        text('source', null, m, H - m - 28, W - m * 2, 30)]
      break
    }
    case 'three-stats': {
      const gap = m * 0.6
      const cw = (W - m * 2 - gap * 2) / 3
      const rowH = (H - m * 2 - 130) / 3
      p.els = [text('heading', 'The numbers', m, m, W - m * 2, 100, e => ({ ...e, ts: { ...e.ts, size: 44 } })), ...[0, 1, 2].flatMap(i => portrait
        ? [text('stat', null, m, m + 130 + i * rowH, W - m * 2, 130, e => ({ ...e, ts: { ...e.ts, size: 84 } })), text('body', 'What it measures', m, m + 270 + i * rowH, W - m * 2, 60)]
        : [text('stat', null, m + i * (cw + gap), H * 0.3, cw, 200, e => ({ ...e, ts: { ...e.ts, size: 96 } })), text('body', 'What it measures', m + i * (cw + gap), H * 0.3 + 210, cw, 120)])]
      break
    }
    case 'timeline': {
      const gap = m * 0.5
      const cw = (W - m * 2 - gap * 2) / 3
      const rowH = (H - m * 2 - 140) / 3
      p.els = [text('heading', 'How it unfolded', m, m, W - m * 2, 100, e => ({ ...e, ts: { ...e.ts, size: 44 } })),
        ...(portrait ? [] : [at(newShape(d, 'line'), m, H * 0.38 + 33, W - m * 2, 4)]),
        ...[0, 1, 2].flatMap(i => {
          const x = portrait ? m : m + i * (cw + gap)
          const y = portrait ? m + 140 + i * rowH : H * 0.38
          const tx = portrait ? x + 96 : x
          const tw = portrait ? W - m * 2 - 96 : cw
          return [
            text('badge', String(i + 1), x, y, 72, 72),
            text('subheading', ['Early', 'Middle', 'Now'][i], tx, portrait ? y : y + 90, tw, 50, e => ({ ...e, ts: { ...e.ts, color: t.text, weight: 700, size: 26 } })),
            text('body', 'What happened at this point, in a sentence or two.', tx, portrait ? y + 50 : y + 140, tw, 140, e => ({ ...e, ts: { ...e.ts, size: 18 } })),
          ]
        })]
      break
    }
    case 'sidebar': {
      const sw = W * 0.3
      p.els = [at({ ...newShape(d, 'rect'), fill: t.surface, radius: 0 } as El, 0, 0, sw, H), text('heading', 'Heading', m * 0.6, m, sw - m * 1.2, 220, e => ({ ...e, ts: { ...e.ts, size: 36 } })), text('caption', 'A short note about the source or the method.', m * 0.6, H - m - 120, sw - m * 1.2, 120), text('body', null, sw + m, m, W - sw - m * 2, H - m * 2)]
      break
    }
    case 'grid': {
      const gap = m * 0.4
      const cw = (W - m * 2 - gap) / 2
      const ch = (H - m * 2 - gap - 70) / 2
      p.els = [text('heading', 'In pictures', m, m * 0.5, W - m * 2, 60, e => ({ ...e, ts: { ...e.ts, size: 32 } })), ...[0, 1, 2, 3].map(i => ({ ...newImage(null), x: Math.round(m + (i % 2) * (cw + gap)), y: Math.round(m * 0.5 + 70 + Math.floor(i / 2) * (ch + gap)), w: Math.round(cw), h: Math.round(ch) - 22, caption: `Caption ${i + 1}` } as El))]
      break
    }
    case 'agenda':
      p.els = [text('heading', 'In this story', m, m, W - m * 2, 110, e => ({ ...e, ts: { ...e.ts, size: 52 } })), text('numbered', '<ol><li>The question</li><li>What the records show</li><li>Who is affected</li><li>What happens next</li></ol>', m, m + 150, Math.min(W - m * 2, 720), H - m * 2 - 150, e => ({ ...e, ts: { ...e.ts, size: 30, lh: 1.7 } }))]
      break
    case 'quote-image':
      p.els = [at(newImage(null), 0, 0, W * 0.5, H), at({ ...newShape(d, 'rect'), fill: t.text, radius: 0 } as El, W * 0.5, 0, W * 0.5, H), text('quote', null, W * 0.5 + m, H * 0.28, W * 0.5 - m * 2, 300, e => ({ ...e, ts: { ...e.ts, size: 40, color: t.bg } })), text('caption', '— Name, role', W * 0.5 + m, H * 0.28 + 320, W * 0.5 - m * 2, 40, e => ({ ...e, ts: { ...e.ts, color: t.muted, size: 18 } }))]
      break
    case 'closing':
      p.els = [text('heading', 'Thank you', m, H * 0.3, W - m * 2, 140, e => ({ ...e, ts: { ...e.ts, align: 'center', size: 72 } })), text('subheading', 'Questions, corrections and sources: research@example.org', m, H * 0.3 + 160, W - m * 2, 70, e => ({ ...e, ts: { ...e.ts, align: 'center' } })), text('source', 'Data and sources are listed in the full report.', m, H - m - 40, W - m * 2, 32, e => ({ ...e, ts: { ...e.ts, align: 'center' } }))]
      break
  }
  return p
}

export const defaultPages = (d: Design): Page[] => [pageFromLayout('title', d)]

/* ---------- text ---------- */

const ALLOWED = new Set(['b', 'strong', 'i', 'em', 'u', 'br', 'ul', 'ol', 'li', 'span', 'a', 'div', 'p', 'sub', 'sup'])

function cleanStyle(style: string): string {
  const out: string[] = []
  for (const decl of style.split(';')) {
    const [k, ...rest] = decl.split(':')
    const key = k?.trim().toLowerCase()
    const val = rest.join(':').trim()
    if (!key || !val) continue
    if (key === 'color' && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(val)) out.push(`color:${val}`)
    else if (key === 'font-size' && /^\d{1,3}(\.\d+)?px$/.test(val)) out.push(`font-size:${val}`)
    else if (key === 'font-weight' && /^(normal|bold|[1-9]00)$/.test(val)) out.push(`font-weight:${val}`)
    else if (key === 'font-style' && /^(normal|italic)$/.test(val)) out.push(`font-style:${val}`)
    else if (key === 'text-decoration' && /^(none|underline|line-through)$/.test(val)) out.push(`text-decoration:${val}`)
    else if (key === 'text-align' && /^(left|right|center|justify)$/.test(val)) out.push(`text-align:${val}`)
  }
  return out.join(';')
}

/** Keeps only the formatting a story can show. Scripts, handlers, other styles and unsafe links are removed. */
export function sanitizeHtml(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|iframe|object|embed)[\s\S]*?<\/\1\s*>/gi, '').replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^<>]*?)?)\s*\/?>/g, (tag, name: string, attrs: string) => {
    const t = name.toLowerCase()
    if (!ALLOWED.has(t)) return ''
    if (tag.startsWith('</')) return `</${t}>`
    if (t === 'br') return '<br>'
    let out = ''
    const style = /\sstyle\s*=\s*("([^"]*)"|'([^']*)')/i.exec(` ${attrs}`)
    const s = style ? cleanStyle((style[2] ?? style[3] ?? '').replace(/&quot;/g, '"')) : ''
    if (s && (t === 'span' || t === 'div' || t === 'p' || t === 'li' || t === 'ul' || t === 'ol' || t === 'a')) out += ` style="${s}"`
    if (t === 'a') {
      const href = /\shref\s*=\s*("([^"]*)"|'([^']*)')/i.exec(` ${attrs}`)
      const h = (href?.[2] ?? href?.[3] ?? '').trim()
      if (/^https?:\/\//i.test(h)) out += ` href="${h.replace(/"/g, '&quot;')}" target="_blank" rel="noopener noreferrer"`
    }
    return `<${t}${out}>`
  })
}

export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const decode = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')

/** Plain text of a text box: line breaks, list bullets and block ends are kept. */
export function htmlToText(html: string): string {
  return decode(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '- ')
      .replace(/<\/(li|p|div|ul|ol)>/gi, '\n')
      .replace(/<[^>]*>/g, ''),
  ).replace(/\n{3,}/g, '\n\n').trim()
}

/** All the words in a story, page by page in reading order, for searching, review, claims and Claude. */
export function storyToText(pages: Page[] | null | undefined): string {
  return (pages ?? []).map((pg, i) => {
    const els = [...pg.els].sort((a, b) => Math.round(a.y / 40) - Math.round(b.y / 40) || a.x - b.x)
    const parts: string[] = []
    for (const e of els) {
      if (e.type === 'text') { const t = htmlToText(e.html); if (t) parts.push(t) }
      else if (e.type === 'image') { if (e.caption.trim()) parts.push(e.caption.trim()); else if (e.alt.trim()) parts.push(`[Image: ${e.alt.trim()}]`) }
    }
    return `Page ${i + 1}${pg.name && pg.name !== 'Page' ? `: ${pg.name}` : ''}\n\n${parts.join('\n\n')}`.trim()
  }).join('\n\n---\n\n')
}

/** Everything that makes an article what a reviewer saw: the words AND the layout. Used so approval covers both. */
export const fingerprint = (a: { body: string; pages?: unknown; design?: unknown }) => `${a.body}\u0000${JSON.stringify(a.pages ?? null)}\u0000${JSON.stringify(a.design ?? null)}`

/* ---------- page numbers, header and footer ---------- */

export function pageNumberLabel(d: Design, index: number, total: number, hidden = false): string {
  if (!d.numbers.show || hidden) return ''
  if (index === 0 && d.numbers.skipFirst) return ''
  const n = d.numbers.start + index
  const last = d.numbers.start + total - 1
  return d.numbers.format === 'page-n' ? `Page ${n}` : d.numbers.format === 'n-of-m' ? `${n} / ${last}` : String(n)
}

/* ---------- editing helpers ---------- */

export const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

export function duplicateEls(els: El[], offset = 24): El[] {
  return els.map(e => ({ ...clone(e), id: uid(), x: e.x + offset, y: e.y + offset, name: e.name }))
}

export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
export function alignToPage(e: El, how: Align, W: number, H: number): El {
  switch (how) {
    case 'left': return { ...e, x: 0 }
    case 'center': return { ...e, x: Math.round((W - e.w) / 2) }
    case 'right': return { ...e, x: W - e.w }
    case 'top': return { ...e, y: 0 }
    case 'middle': return { ...e, y: Math.round((H - e.h) / 2) }
    case 'bottom': return { ...e, y: H - e.h }
  }
}

/** Snap a moving box to the page edges and centre and to other boxes. Returns the adjusted position and the guide lines to draw. */
export function snapBox(box: { x: number; y: number; w: number; h: number }, others: { x: number; y: number; w: number; h: number }[], W: number, H: number, tol = 6) {
  const xs = [0, W / 2, W, ...others.flatMap(o => [o.x, o.x + o.w / 2, o.x + o.w])]
  const ys = [0, H / 2, H, ...others.flatMap(o => [o.y, o.y + o.h / 2, o.y + o.h])]
  const pick = (vals: number[], targets: number[]) => {
    let best: { d: number; at: number; shift: number } | null = null
    for (const v of vals) for (const t of targets) { const d = Math.abs(t - v); if (d <= tol && (!best || d < best.d)) best = { d, at: t, shift: t - v } }
    return best
  }
  const sx = pick([box.x, box.x + box.w / 2, box.x + box.w], xs)
  const sy = pick([box.y, box.y + box.h / 2, box.y + box.h], ys)
  return { x: Math.round(box.x + (sx?.shift ?? 0)), y: Math.round(box.y + (sy?.shift ?? 0)), guides: { x: sx?.at ?? null, y: sy?.at ?? null } }
}

/** Re-colours a story from one theme to another: backgrounds, text and accent fills that used the old theme's colours. */
export function applyTheme(pages: Page[], from: Theme, to: Theme): Page[] {
  const map = new Map<string, string>([[from.bg, to.bg], [from.surface, to.surface], [from.text, to.text], [from.muted, to.muted], [from.accent, to.accent], [from.accent2, to.accent2]].map(([a, b]) => [a.toLowerCase(), b] as [string, string]))
  const m = (c: string | null) => (c ? (map.get(c.toLowerCase()) ?? c) : c)
  return pages.map(p => ({
    ...p,
    bg: { ...p.bg, color: m(p.bg.color) ?? p.bg.color, color2: m(p.bg.color2) ?? p.bg.color2 },
    els: p.els.map(e => e.type === 'text' ? { ...e, ts: { ...e.ts, color: m(e.ts.color) ?? e.ts.color }, box: { ...e.box, fill: m(e.box.fill), stroke: m(e.box.stroke) } }
      : e.type === 'shape' ? { ...e, fill: m(e.fill), stroke: m(e.stroke) }
      : e.type === 'image' ? { ...e, stroke: m(e.stroke) } : e),
  }))
}

export const SHADOWS: Record<Shadow, string> = { none: 'none', soft: '0 6px 20px -6px rgba(0,0,0,0.25)', strong: '0 18px 40px -10px rgba(0,0,0,0.45)' }
export const filterCss = (f: Filters) => `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturate}%) grayscale(${f.grayscale}%) sepia(${f.sepia}%) blur(${f.blur}px)`
