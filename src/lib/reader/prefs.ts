import { FONTS, type FontKey } from '@/lib/story/model'

/** How a reader likes to read. Kept on the device, and saved to their account when they have one. */

export type ThemeKey = 'paper' | 'white' | 'sepia' | 'grey' | 'dark' | 'night'
export type ReaderTheme = { label: string; hint: string; bg: string; surface: string; fg: string; muted: string; line: string; accent: string; dark: boolean }

export const THEMES: Record<ThemeKey, ReaderTheme> = {
  paper: { label: 'Paper', hint: 'Warm white, the SAIRE default', bg: '#f6f4ee', surface: '#ece9e0', fg: '#1f1e1c', muted: '#5f5b53', line: '#dcd8cc', accent: '#1d4ed8', dark: false },
  white: { label: 'White', hint: 'Plain and bright', bg: '#ffffff', surface: '#f3f3f1', fg: '#171717', muted: '#585858', line: '#e3e3e0', accent: '#1d4ed8', dark: false },
  sepia: { label: 'Sepia', hint: 'Soft and warm, easy on the eyes', bg: '#f1e6d0', surface: '#e6d8bb', fg: '#3b2f1e', muted: '#6c5a40', line: '#d5c49f', accent: '#1e40af', dark: false },
  grey: { label: 'Grey', hint: 'Low glare, neutral', bg: '#e4e4e2', surface: '#d6d6d3', fg: '#1c1c1c', muted: '#515151', line: '#c4c4c0', accent: '#1d4ed8', dark: false },
  dark: { label: 'Dark', hint: 'Charcoal, for evenings', bg: '#1f1e1c', surface: '#2b2a27', fg: '#ece9e1', muted: '#a8a398', line: '#3a3935', accent: '#7aa7ff', dark: true },
  night: { label: 'Night', hint: 'True black, for dark rooms', bg: '#000000', surface: '#141414', fg: '#d9d6cf', muted: '#97938a', line: '#262626', accent: '#7aa7ff', dark: true },
}
export const THEME_KEYS = Object.keys(THEMES) as ThemeKey[]

export type ReadFont = Extract<FontKey, 'sans' | 'public' | 'dm' | 'source' | 'serif'>
export const READ_FONTS: ReadFont[] = ['sans', 'public', 'dm', 'source', 'serif']
export const SIZES = [16, 17.5, 19, 21, 23] as const
export const SIZE_LABELS = ['Small', 'Default', 'Large', 'Larger', 'Largest']
export const LINE_HEIGHTS = { snug: 1.55, normal: 1.72, relaxed: 1.95 } as const
export const WIDTHS = { narrow: '34rem', normal: '41rem', wide: '50rem' } as const

export type ReaderPrefs = {
  theme: ThemeKey; font: ReadFont; size: number; lh: keyof typeof LINE_HEIGHTS; width: keyof typeof WIDTHS
  progress: boolean; focus: boolean; hyphens: boolean
}
export const DEFAULT_PREFS: ReaderPrefs = { theme: 'paper', font: 'sans', size: 1, lh: 'normal', width: 'normal', progress: true, focus: false, hyphens: false }

/** Accepts anything stored or received and returns a safe, complete set of preferences. */
export function cleanPrefs(raw: unknown): ReaderPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_PREFS
  return {
    theme: THEME_KEYS.includes(r.theme as ThemeKey) ? (r.theme as ThemeKey) : d.theme,
    font: READ_FONTS.includes(r.font as ReadFont) ? (r.font as ReadFont) : d.font,
    size: Number.isInteger(r.size) && (r.size as number) >= 0 && (r.size as number) < SIZES.length ? (r.size as number) : d.size,
    lh: r.lh === 'snug' || r.lh === 'normal' || r.lh === 'relaxed' ? r.lh : d.lh,
    width: r.width === 'narrow' || r.width === 'normal' || r.width === 'wide' ? r.width : d.width,
    progress: typeof r.progress === 'boolean' ? r.progress : d.progress,
    focus: typeof r.focus === 'boolean' ? r.focus : d.focus,
    hyphens: typeof r.hyphens === 'boolean' ? r.hyphens : d.hyphens,
  }
}

/** The CSS variables a reader's choices turn into. Set on the reader's root element. */
export function prefsToVars(p: ReaderPrefs): Record<string, string> {
  const t = THEMES[p.theme]
  return {
    '--r-bg': t.bg, '--r-surface': t.surface, '--r-fg': t.fg, '--r-muted': t.muted, '--r-line': t.line, '--r-accent': t.accent,
    '--r-font': FONTS[p.font].stack, '--r-size': `${SIZES[p.size]}px`, '--r-lh': String(LINE_HEIGHTS[p.lh]), '--r-measure': WIDTHS[p.width],
    colorScheme: t.dark ? 'dark' : 'light',
  }
}

export const PREFS_KEY = 'saire-reader-prefs'
export function loadPrefs(): ReaderPrefs {
  try { return cleanPrefs(JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null')) } catch { return DEFAULT_PREFS }
}
export function savePrefs(p: ReaderPrefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)) } catch { /* storage blocked */ }
}
