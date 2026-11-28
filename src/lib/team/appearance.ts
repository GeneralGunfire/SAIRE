import { useEffect, useSyncExternalStore } from 'react'

/**
 * How the workspace looks. The same six backgrounds the reader site offers (Paper, White, Sepia, Grey, Dark, Night), plus
 * an accent colour and whether pages show a picture at the top. Typeface and text size are deliberately NOT here: they belong
 * to the articles being written, and a choice made for comfort in the workspace must never change an article.
 * Kept on this device (per person), and applied as CSS variables on the page while the workspace is open.
 */

export type LookKey = 'paper' | 'white' | 'sepia' | 'grey' | 'dark' | 'night'
export type AccentKey = 'look' | 'blue' | 'teal' | 'green' | 'plum' | 'clay'
export type Appearance = { look: LookKey; accent: AccentKey; pictures: boolean }
export const DEFAULT_APPEARANCE: Appearance = { look: 'paper', accent: 'look', pictures: true }

type Tokens = { background: string; foreground: string; card: string; secondary: string; muted: string; mutedForeground: string; accent: string; border: string; input: string; primary: string; primaryForeground: string; ring: string }
type Look = { label: string; hint: string; dark: boolean; tokens: Tokens | null }

export const LOOKS: Record<LookKey, Look> = {
  paper: { label: 'Paper', hint: 'Warm white, the default', dark: false, tokens: null },
  white: { label: 'White', hint: 'Plain and bright', dark: false, tokens: { background: '#ffffff', foreground: '#171717', card: '#ffffff', secondary: '#f1f1ef', muted: '#f5f5f3', mutedForeground: '#585858', accent: '#eeeeec', border: '#e5e5e2', input: '#dcdcd8', primary: '#1c1c1c', primaryForeground: '#fafafa', ring: '#9a9a96' } },
  sepia: { label: 'Sepia', hint: 'Soft and warm, easy on the eyes', dark: false, tokens: { background: '#f1e6d0', foreground: '#3b2f1e', card: '#f8f0df', secondary: '#e6d8bb', muted: '#ebdfc5', mutedForeground: '#6c5a40', accent: '#e6d8bb', border: '#d5c49f', input: '#cbb98f', primary: '#3b2f1e', primaryForeground: '#f8f0df', ring: '#a08c63' } },
  grey: { label: 'Grey', hint: 'Low glare, neutral', dark: false, tokens: { background: '#e9e9e7', foreground: '#1c1c1c', card: '#f4f4f3', secondary: '#d6d6d3', muted: '#dfdfdc', mutedForeground: '#515151', accent: '#d6d6d3', border: '#c4c4c0', input: '#b9b9b4', primary: '#1c1c1c', primaryForeground: '#f4f4f3', ring: '#8a8a85' } },
  dark: { label: 'Dark', hint: 'Charcoal, for evenings', dark: true, tokens: { background: '#1f1e1c', foreground: '#ece9e1', card: '#2b2a27', secondary: '#34332f', muted: '#2e2d2a', mutedForeground: '#a8a398', accent: '#3a3935', border: '#3a3935', input: '#4a4944', primary: '#ece9e1', primaryForeground: '#1f1e1c', ring: '#6b675f' } },
  night: { label: 'Night', hint: 'True black, for dark rooms', dark: true, tokens: { background: '#000000', foreground: '#d9d6cf', card: '#141414', secondary: '#1c1c1c', muted: '#171717', mutedForeground: '#97938a', accent: '#222222', border: '#262626', input: '#333333', primary: '#d9d6cf', primaryForeground: '#000000', ring: '#555555' } },
}
export const LOOK_KEYS = Object.keys(LOOKS) as LookKey[]
/** What the page's background looks like in each theme, for the preview cards. */
export const swatch = (k: LookKey) => LOOKS[k].tokens?.background ?? '#fbfaf7'
export const swatchText = (k: LookKey) => LOOKS[k].tokens?.foreground ?? '#1f1e1c'

/** Each accent has a deeper shade for light pages and a lighter one for dark pages. */
export const ACCENTS: Record<AccentKey, { label: string; light: string | null; dark: string | null }> = {
  look: { label: 'From the background', light: null, dark: null },
  blue: { label: 'Blue', light: '#1e40af', dark: '#7aa7ff' },
  teal: { label: 'Teal', light: '#0f5f5c', dark: '#5cd1c8' },
  green: { label: 'Green', light: '#1f5f3a', dark: '#6fd39a' },
  plum: { label: 'Plum', light: '#5b2a6b', dark: '#d19be3' },
  clay: { label: 'Clay', light: '#8a3b22', dark: '#f0a58a' },
}
export const ACCENT_KEYS = Object.keys(ACCENTS) as AccentKey[]
export const accentColor = (a: AccentKey, look: LookKey): string | null => (LOOKS[look].dark ? ACCENTS[a].dark : ACCENTS[a].light)

export function cleanAppearance(raw: unknown): Appearance {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_APPEARANCE
  return {
    look: LOOK_KEYS.includes(r.look as LookKey) ? (r.look as LookKey) : d.look,
    accent: ACCENT_KEYS.includes(r.accent as AccentKey) ? (r.accent as AccentKey) : d.accent,
    pictures: typeof r.pictures === 'boolean' ? r.pictures : d.pictures,
  }
}

/** The CSS variables a choice turns into: colours only. Nothing here touches type or spacing. */
export function appearanceVars(a: Appearance): Record<string, string> {
  const t = LOOKS[a.look].tokens
  const v: Record<string, string> = {}
  if (t) {
    v['--background'] = t.background; v['--foreground'] = t.foreground; v['--card'] = t.card; v['--card-foreground'] = t.foreground; v['--popover'] = t.card; v['--popover-foreground'] = t.foreground
    v['--secondary'] = t.secondary; v['--secondary-foreground'] = t.foreground; v['--muted'] = t.muted; v['--muted-foreground'] = t.mutedForeground; v['--accent'] = t.accent; v['--accent-foreground'] = t.foreground
    v['--border'] = t.border; v['--input'] = t.input; v['--primary'] = t.primary; v['--primary-foreground'] = t.primaryForeground; v['--ring'] = t.ring
  }
  const c = accentColor(a.accent, a.look)
  if (c) { v['--primary'] = c; v['--primary-foreground'] = LOOKS[a.look].dark ? '#0b0b0b' : '#ffffff'; v['--secondary-foreground'] = t?.foreground ?? '#2a2926' }
  return v
}

const key = (id: string) => `saire-appearance-${id}`
let current: Appearance = DEFAULT_APPEARANCE
let owner = ''
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(f => f())

export function loadAppearance(userId: string): Appearance {
  try { return cleanAppearance(JSON.parse(localStorage.getItem(key(userId)) ?? 'null')) } catch { return DEFAULT_APPEARANCE }
}
export function setAppearance(userId: string, patch: Partial<Appearance>) {
  current = cleanAppearance({ ...current, ...patch })
  owner = userId
  try { localStorage.setItem(key(userId), JSON.stringify(current)) } catch { /* storage blocked */ }
  emit()
}

/** The signed-in person's workspace appearance. */
export function useAppearance(userId: string): Appearance & { set: (p: Partial<Appearance>) => void; reset: () => void } {
  if (owner !== userId) { current = loadAppearance(userId); owner = userId }
  const a = useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb) } }, () => current)
  return { ...a, set: p => setAppearance(userId, p), reset: () => setAppearance(userId, DEFAULT_APPEARANCE) }
}

/** Mount once inside the workspace: writes the variables onto <html> and takes them off when the workspace unmounts. */
export function useApplyAppearance(userId: string) {
  const a = useAppearance(userId)
  useEffect(() => {
    const el = document.documentElement
    const vars = appearanceVars(a)
    for (const [k, val] of Object.entries(vars)) el.style.setProperty(k, val)
    const dark = LOOKS[a.look].dark
    if (dark) el.dataset.wsDark = '1'
    el.style.colorScheme = dark ? 'dark' : 'light'
    return () => { for (const k of Object.keys(vars)) el.style.removeProperty(k); delete el.dataset.wsDark; el.style.removeProperty('color-scheme') }
  }, [a.look, a.accent]) // eslint-disable-line react-hooks/exhaustive-deps
}
