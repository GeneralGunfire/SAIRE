import { useSyncExternalStore } from 'react'

import type { Tool } from './ink'

/**
 * The annotation panel's own small store: which tool is selected, whether the panel is on, and the drawing
 * settings. It is separate from the session provider on purpose, so switching tools re-renders only the few
 * components that draw, not the whole session page. Settings are remembered in this browser.
 */

export const WIDTHS = { thin: 0.6, medium: 1, thick: 1.9 } as const
export type Width = keyof typeof WIDTHS
export const FADE_CHOICES = [2, 4, 8, 15] as const

/** Ink colours. "Auto" (null) uses your own colour for the session. */
export const PALETTE: { name: string; value: string }[] = [
  { name: 'Blue', value: '#2563eb' },
  { name: 'Magenta', value: '#c026d3' },
  { name: 'Red', value: '#dc2626' },
  { name: 'Orange', value: '#f59e0b' },
  { name: 'Green', value: '#16a34a' },
  { name: 'Black', value: '#111827' },
  { name: 'White', value: '#ffffff' },
]

export type Settings = {
  /** null = automatic (your colour for this session) */
  color: string | null
  width: Width
  /** Fade away after this many seconds, unless `keep` is on. */
  holdSeconds: number
  /** Keep drawings until undone or cleared, instead of fading. */
  keep: boolean
  /** Show names beside other people's pointers. */
  labels: boolean
}

export type AnnotateState = { annotating: boolean; tool: Tool; settings: Settings }

const KEY = 'saire-annotate'
const DEFAULTS: Settings = { color: null, width: 'medium', holdSeconds: 4, keep: false, labels: true }

function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Settings> | null
    if (!raw || typeof raw !== 'object') return DEFAULTS
    return {
      color: typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : null,
      width: raw.width && raw.width in WIDTHS ? raw.width : DEFAULTS.width,
      holdSeconds: (FADE_CHOICES as readonly number[]).includes(raw.holdSeconds as number) ? (raw.holdSeconds as number) : DEFAULTS.holdSeconds,
      keep: !!raw.keep,
      labels: raw.labels !== false,
    }
  } catch {
    return DEFAULTS
  }
}

let state: AnnotateState = { annotating: false, tool: 'point', settings: loadSettings() }
const listeners = new Set<() => void>()

function commit(next: AnnotateState) {
  const settingsChanged = next.settings !== state.settings
  state = next
  if (settingsChanged) {
    try {
      localStorage.setItem(KEY, JSON.stringify(next.settings))
    } catch {
      /* storage blocked */
    }
  }
  listeners.forEach(l => l())
}

export const annotate = {
  get: () => state,
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => void listeners.delete(fn)
  },
  setAnnotating: (annotating: boolean) => state.annotating !== annotating && commit({ ...state, annotating }),
  setTool: (tool: Tool) => state.tool !== tool && commit({ ...state, tool }),
  set: (patch: Partial<Settings>) => commit({ ...state, settings: { ...state.settings, ...patch } }),
  /** Back to Point with the panel off (settings are kept). */
  reset: () => (state.annotating || state.tool !== 'point') && commit({ ...state, annotating: false, tool: 'point' }),
}

export function useAnnotate(): AnnotateState {
  return useSyncExternalStore(annotate.subscribe, annotate.get)
}
