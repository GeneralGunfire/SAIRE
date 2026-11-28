import { useEffect, useSyncExternalStore } from 'react'

/**
 * How the workspace looks: its colours and layout. Typeface and text size are deliberately NOT here: they belong to the
 * articles being written, and a choice made for comfort in the workspace must never change what an article looks like.
 * Kept on this device (per person), and applied as CSS variables on the page while the workspace is open.
 */

export type LookKey = 'calm' | 'sage' | 'sand' | 'slate' | 'clay' | 'plain'
export type AccentKey = 'look' | 'blue' | 'teal' | 'green' | 'plum' | 'clay' | 'ink'
export type Appearance = { look: LookKey; accent: AccentKey; pictures: boolean }
export const DEFAULT_APPEARANCE: Appearance = { look: 'calm', accent: 'look', pictures: true }

type Look = { label: string; hint: string; page: string; tones: { secondary: string; muted: string; accent: string; border: string; input: string } | null; primary: string }
export const LOOKS: Record<LookKey, Look> = {
  calm: { label: 'Calm', hint: 'Warm white (the default)', page: '#fbfaf7', tones: null, primary: '#2a2926' },
  sage: { label: 'Sage', hint: 'Quiet green', page: '#f6f9f5', tones: { secondary: '#e1e9df', muted: '#e9eee7', accent: '#dfe7dc', border: '#d9e0d6', input: '#d2dacf' }, primary: '#23342b' },
  sand: { label: 'Sand', hint: 'Warm and bright', page: '#fbf6ec', tones: { secondary: '#eadfc9', muted: '#f0e8d6', accent: '#ece1cb', border: '#e4d9c0', input: '#dccfb2' }, primary: '#3a2c17' },
  slate: { label: 'Slate', hint: 'Cool, neutral grey', page: '#f6f7f9', tones: { secondary: '#e3e6eb', muted: '#eceef2', accent: '#e5e8ed', border: '#dde0e6', input: '#d3d7de' }, primary: '#1f2937' },
  clay: { label: 'Clay', hint: 'Soft terracotta', page: '#fbf6f3', tones: { secondary: '#eadad2', muted: '#f0e5df', accent: '#ecdfd8', border: '#e4d4cb', input: '#dccbc1' }, primary: '#4a2a20' },
  plain: { label: 'Plain', hint: 'Plain white', page: '#ffffff', tones: { secondary: '#efefed', muted: '#f5f5f3', accent: '#eeeeec', border: '#e4e4e1', input: '#dadad6' }, primary: '#1c1c1c' },
}
export const LOOK_KEYS = Object.keys(LOOKS) as LookKey[]

export const ACCENTS: Record<AccentKey, { label: string; color: string | null }> = {
  look: { label: 'From the look', color: null },
  blue: { label: 'Blue', color: '#1e40af' },
  teal: { label: 'Teal', color: '#0f5f5c' },
  green: { label: 'Green', color: '#1f5f3a' },
  plum: { label: 'Plum', color: '#5b2a6b' },
  clay: { label: 'Clay', color: '#8a3b22' },
  ink: { label: 'Ink', color: '#111827' },
}
export const ACCENT_KEYS = Object.keys(ACCENTS) as AccentKey[]

export function cleanAppearance(raw: unknown): Appearance {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_APPEARANCE
  return {
    look: LOOK_KEYS.includes(r.look as LookKey) ? (r.look as LookKey) : d.look,
    accent: ACCENT_KEYS.includes(r.accent as AccentKey) ? (r.accent as AccentKey) : d.accent,
    pictures: typeof r.pictures === 'boolean' ? r.pictures : d.pictures,
  }
}

/** The CSS variables a choice turns into: the page colour, soft greys and accent. Nothing here touches type or spacing. */
export function appearanceVars(a: Appearance): Record<string, string> {
  const l = LOOKS[a.look]
  const v: Record<string, string> = { '--background': l.page }
  if (l.tones) {
    v['--secondary'] = l.tones.secondary; v['--muted'] = l.tones.muted; v['--accent'] = l.tones.accent; v['--border'] = l.tones.border; v['--input'] = l.tones.input
  }
  const primary = ACCENTS[a.accent].color ?? l.primary
  if (primary !== LOOKS.calm.primary) { v['--primary'] = primary; v['--secondary-foreground'] = primary }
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

/** The signed-in person's workspace appearance. Also applies it to the page, and removes it again when the workspace closes. */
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
    return () => { for (const k of Object.keys(vars)) el.style.removeProperty(k) }
  }, [a.look, a.accent]) // eslint-disable-line react-hooks/exhaustive-deps
}
