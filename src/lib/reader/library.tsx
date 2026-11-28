import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

import { useAuth } from '@/lib/auth/auth'
import { supabase } from '@/lib/supabase'

import { cleanPrefs, loadPrefs, prefsToVars, savePrefs, type ReaderPrefs } from './prefs'

/**
 * A reader's own things: preferences, saved pieces, reading lists, followed subjects, and reading history.
 * With no account they are kept on this device. With an account they are kept in the database under the reader's own
 * rows (nobody else can read them) and follow the reader between devices. Both behave the same to the pages.
 */

export type Save = { pubId: string; listId: string | null; at: string }
export type ReadingList = { id: string; name: string }
export type Follow = { kind: 'topic' | 'investigation'; slug: string }
export type HistoryItem = { pubId: string; progress: number; at: string }
export type LibSettings = { personalise: boolean; keepHistory: boolean; updatesSeenAt: string }
type Lib = { saves: Save[]; lists: ReadingList[]; follows: Follow[]; history: HistoryItem[]; settings: LibSettings }

const KEY = 'saire-reader-lib'
const EMPTY: Lib = { saves: [], lists: [], follows: [], history: [], settings: { personalise: true, keepHistory: true, updatesSeenAt: new Date(0).toISOString() } }
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

function readLocal(): Lib {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Lib> | null
    if (!r) return { ...EMPTY, settings: { ...EMPTY.settings, updatesSeenAt: new Date().toISOString() } }
    return { saves: r.saves ?? [], lists: r.lists ?? [], follows: r.follows ?? [], history: r.history ?? [], settings: { ...EMPTY.settings, ...(r.settings ?? {}) } }
  } catch { return EMPTY }
}
const writeLocal = (l: Lib) => { try { localStorage.setItem(KEY, JSON.stringify(l)) } catch { /* storage blocked */ } }
const hasAny = (l: Lib) => l.saves.length + l.lists.length + l.follows.length + l.history.length > 0

type Api = {
  prefs: ReaderPrefs; setPrefs: (p: Partial<ReaderPrefs>) => void; cssVars: Record<string, string>
  lib: Lib; ready: boolean; remote: boolean; error: string | null; merged: boolean
  isSaved: (pubId: string) => boolean; toggleSave: (pubId: string) => void; moveSave: (pubId: string, listId: string | null) => void
  createList: (name: string) => Promise<string | null>; renameList: (id: string, name: string) => void; deleteList: (id: string) => void
  isFollowing: (kind: Follow['kind'], slug: string) => boolean; toggleFollow: (kind: Follow['kind'], slug: string) => void
  recordProgress: (pubId: string, progress: number) => void; removeHistory: (pubId: string) => void; clearHistory: () => void
  setSettings: (s: Partial<LibSettings>) => void; markUpdatesSeen: () => void
  eraseAll: () => Promise<void>; exportAll: () => string
}
const Ctx = createContext<Api | null>(null)

export function ReaderProvider({ children }: { children: React.ReactNode }) {
  const { state } = useAuth()
  const userId = state.status === 'reader' || state.status === 'team' ? state.me.id : null
  const remote = !!userId
  const [prefs, setPrefsState] = useState<ReaderPrefs>(loadPrefs)
  const [lib, setLib] = useState<Lib>(readLocal)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [merged, setMerged] = useState(false)
  const libRef = useRef(lib)
  libRef.current = lib
  const progressTimer = useRef<Record<string, number>>({})

  /* ----- loading: the device copy, or the account copy once signed in ----- */
  useEffect(() => {
    if (state.status === 'loading') return
    let live = true
    setReady(false)
    if (!userId) { setLib(readLocal()); setReady(true); return }
    void (async () => {
      try {
        const [settings, lists, saves, follows, history] = await Promise.all([
          supabase.from('reader_settings').select('*').eq('user_id', userId).maybeSingle(),
          supabase.from('reader_lists').select('id, name').order('created_at'),
          supabase.from('reader_saves').select('publication_id, list_id, created_at').order('created_at', { ascending: false }),
          supabase.from('reader_follows').select('kind, slug'),
          supabase.from('reader_history').select('publication_id, progress, last_read_at').order('last_read_at', { ascending: false }).limit(200),
        ])
        if ([settings, lists, saves, follows, history].some(r => r.error)) throw new Error('setup')
        if (!live) return
        const s = settings.data as { prefs?: unknown; personalise: boolean; keep_history: boolean; updates_seen_at: string } | null
        let next: Lib = {
          lists: (lists.data ?? []) as ReadingList[],
          saves: ((saves.data ?? []) as { publication_id: string; list_id: string | null; created_at: string }[]).map(r => ({ pubId: r.publication_id, listId: r.list_id, at: r.created_at })),
          follows: (follows.data ?? []) as Follow[],
          history: ((history.data ?? []) as { publication_id: string; progress: number; last_read_at: string }[]).map(r => ({ pubId: r.publication_id, progress: r.progress, at: r.last_read_at })),
          settings: s ? { personalise: s.personalise, keepHistory: s.keep_history, updatesSeenAt: s.updates_seen_at } : { ...EMPTY.settings, updatesSeenAt: new Date().toISOString() },
        }
        if (s?.prefs && Object.keys(s.prefs as object).length) { const p = cleanPrefs(s.prefs); setPrefsState(p); savePrefs(p) }
        else void supabase.from('reader_settings').upsert({ user_id: userId, prefs: loadPrefs(), personalise: next.settings.personalise, keep_history: next.settings.keepHistory, updates_seen_at: next.settings.updatesSeenAt })
        // anything kept on this device before signing in is added to the account, once
        const local = readLocal()
        if (hasAny(local)) {
          const idMap = new Map<string, string>()
          for (const l of local.lists) {
            const r = await supabase.from('reader_lists').insert({ user_id: userId, name: l.name }).select('id').single()
            if (r.data) { idMap.set(l.id, r.data.id); next = { ...next, lists: [...next.lists, { id: r.data.id, name: l.name }] } }
          }
          for (const sv of local.saves) if (!next.saves.some(x => x.pubId === sv.pubId)) {
            const lid = sv.listId ? idMap.get(sv.listId) ?? null : null
            const r = await supabase.from('reader_saves').upsert({ user_id: userId, publication_id: sv.pubId, list_id: lid })
            if (!r.error) next = { ...next, saves: [{ pubId: sv.pubId, listId: lid, at: sv.at }, ...next.saves] }
          }
          for (const f of local.follows) if (!next.follows.some(x => x.kind === f.kind && x.slug === f.slug)) {
            const r = await supabase.from('reader_follows').upsert({ user_id: userId, kind: f.kind, slug: f.slug })
            if (!r.error) next = { ...next, follows: [...next.follows, f] }
          }
          for (const h of local.history) if (!next.history.some(x => x.pubId === h.pubId)) {
            const r = await supabase.from('reader_history').upsert({ user_id: userId, publication_id: h.pubId, progress: h.progress, last_read_at: h.at })
            if (!r.error) next = { ...next, history: [h, ...next.history] }
          }
          try { localStorage.removeItem(KEY) } catch { /* blocked */ }
          setMerged(true)
        }
        if (live) { setLib(next); setReady(true); setError(null) }
      } catch {
        // the reader tables are not set up yet: keep working from this device
        if (live) { setLib(readLocal()); setReady(true); setError('Your account could not load your saved reading, so it is kept on this device for now.') }
      }
    })()
    return () => { live = false }
  }, [userId, state.status])

  const useRemote = remote && !error
  const commit = useCallback((fn: (l: Lib) => Lib) => {
    const next = fn(libRef.current)
    libRef.current = next
    setLib(next)
    if (!useRemote) writeLocal(next)
  }, [useRemote])
  const fail = useCallback((what: string) => (r: { error: unknown }) => { if (r.error) setError(`${what} could not be saved. Please try again.`) }, [])

  /* ----- preferences ----- */
  const setPrefs = useCallback((p: Partial<ReaderPrefs>) => {
    setPrefsState(prev => {
      const next = cleanPrefs({ ...prev, ...p })
      savePrefs(next)
      if (useRemote && userId) void supabase.from('reader_settings').upsert({ user_id: userId, prefs: next }).then(fail('Your reading preferences'))
      return next
    })
  }, [useRemote, userId, fail])

  /* ----- saves and lists ----- */
  const isSaved = useCallback((id: string) => lib.saves.some(s => s.pubId === id), [lib.saves])
  const toggleSave = useCallback((id: string) => {
    const had = libRef.current.saves.some(s => s.pubId === id)
    commit(l => ({ ...l, saves: had ? l.saves.filter(s => s.pubId !== id) : [{ pubId: id, listId: null, at: new Date().toISOString() }, ...l.saves] }))
    if (useRemote && userId) void (had ? supabase.from('reader_saves').delete().eq('publication_id', id) : supabase.from('reader_saves').upsert({ user_id: userId, publication_id: id })).then(fail('That'))
  }, [commit, useRemote, userId, fail])
  const moveSave = useCallback((id: string, listId: string | null) => {
    commit(l => ({ ...l, saves: l.saves.map(s => (s.pubId === id ? { ...s, listId } : s)) }))
    if (useRemote) void supabase.from('reader_saves').update({ list_id: listId }).eq('publication_id', id).then(fail('That'))
  }, [commit, useRemote, fail])
  const createList = useCallback(async (name: string) => {
    const n = name.trim().slice(0, 80)
    if (!n) return null
    if (useRemote && userId) {
      const r = await supabase.from('reader_lists').insert({ user_id: userId, name: n }).select('id').single()
      if (r.error || !r.data) { setError('The list could not be created. Please try again.'); return null }
      commit(l => ({ ...l, lists: [...l.lists, { id: r.data.id, name: n }] }))
      return r.data.id as string
    }
    const id = uid()
    commit(l => ({ ...l, lists: [...l.lists, { id, name: n }] }))
    return id
  }, [commit, useRemote, userId])
  const renameList = useCallback((id: string, name: string) => {
    const n = name.trim().slice(0, 80)
    if (!n) return
    commit(l => ({ ...l, lists: l.lists.map(x => (x.id === id ? { ...x, name: n } : x)) }))
    if (useRemote) void supabase.from('reader_lists').update({ name: n }).eq('id', id).then(fail('That'))
  }, [commit, useRemote, fail])
  const deleteList = useCallback((id: string) => {
    commit(l => ({ ...l, lists: l.lists.filter(x => x.id !== id), saves: l.saves.map(s => (s.listId === id ? { ...s, listId: null } : s)) }))
    if (useRemote) void supabase.from('reader_lists').delete().eq('id', id).then(fail('That'))
  }, [commit, useRemote, fail])

  /* ----- following ----- */
  const isFollowing = useCallback((kind: Follow['kind'], slug: string) => lib.follows.some(f => f.kind === kind && f.slug === slug), [lib.follows])
  const toggleFollow = useCallback((kind: Follow['kind'], slug: string) => {
    const had = libRef.current.follows.some(f => f.kind === kind && f.slug === slug)
    commit(l => ({ ...l, follows: had ? l.follows.filter(f => !(f.kind === kind && f.slug === slug)) : [...l.follows, { kind, slug }] }))
    if (useRemote && userId) void (had ? supabase.from('reader_follows').delete().eq('kind', kind).eq('slug', slug) : supabase.from('reader_follows').upsert({ user_id: userId, kind, slug })).then(fail('That'))
  }, [commit, useRemote, userId, fail])

  /* ----- history: only while the reader allows it, and saved a few seconds after they stop scrolling ----- */
  const recordProgress = useCallback((pubId: string, progress: number) => {
    if (!libRef.current.settings.keepHistory) return
    const p = Math.max(0, Math.min(1, Math.round(progress * 100) / 100))
    const prev = libRef.current.history.find(h => h.pubId === pubId)
    const at = new Date().toISOString()
    commit(l => ({ ...l, history: [{ pubId, progress: Math.max(p, prev && Date.now() - Date.parse(prev.at) < 6 * 3600_000 ? prev.progress : 0), at }, ...l.history.filter(h => h.pubId !== pubId)].slice(0, 200) }))
    if (useRemote && userId) {
      window.clearTimeout(progressTimer.current[pubId])
      progressTimer.current[pubId] = window.setTimeout(() => {
        const h = libRef.current.history.find(x => x.pubId === pubId)
        if (h) void supabase.from('reader_history').upsert({ user_id: userId, publication_id: pubId, progress: h.progress, last_read_at: h.at })
      }, 4000)
    }
  }, [commit, useRemote, userId])
  const removeHistory = useCallback((id: string) => {
    commit(l => ({ ...l, history: l.history.filter(h => h.pubId !== id) }))
    if (useRemote) void supabase.from('reader_history').delete().eq('publication_id', id).then(fail('That'))
  }, [commit, useRemote, fail])
  const clearHistory = useCallback(() => {
    commit(l => ({ ...l, history: [] }))
    if (useRemote && userId) void supabase.from('reader_history').delete().eq('user_id', userId).then(fail('That'))
  }, [commit, useRemote, userId, fail])

  /* ----- settings ----- */
  const setSettings = useCallback((s: Partial<LibSettings>) => {
    commit(l => ({ ...l, settings: { ...l.settings, ...s } }))
    if (useRemote && userId) {
      const n = { ...libRef.current.settings }
      void supabase.from('reader_settings').upsert({ user_id: userId, personalise: n.personalise, keep_history: n.keepHistory, updates_seen_at: n.updatesSeenAt }).then(fail('That'))
    }
  }, [commit, useRemote, userId, fail])
  const markUpdatesSeen = useCallback(() => setSettings({ updatesSeenAt: new Date().toISOString() }), [setSettings])

  const eraseAll = useCallback(async () => {
    if (useRemote && userId) {
      await Promise.all([supabase.from('reader_saves').delete().eq('user_id', userId), supabase.from('reader_follows').delete().eq('user_id', userId), supabase.from('reader_history').delete().eq('user_id', userId)])
      await supabase.from('reader_lists').delete().eq('user_id', userId)
    }
    try { localStorage.removeItem(KEY) } catch { /* blocked */ }
    setLib(l => ({ ...EMPTY, settings: l.settings }))
    libRef.current = { ...EMPTY, settings: libRef.current.settings }
  }, [useRemote, userId])
  const exportAll = useCallback(() => JSON.stringify({ exportedAt: new Date().toISOString(), preferences: prefs, ...libRef.current }, null, 2), [prefs])

  const cssVars = useMemo(() => prefsToVars(prefs), [prefs])
  const value: Api = { prefs, setPrefs, cssVars, lib, ready, remote: useRemote, error, merged, isSaved, toggleSave, moveSave, createList, renameList, deleteList, isFollowing, toggleFollow, recordProgress, removeHistory, clearHistory, setSettings, markUpdatesSeen, eraseAll, exportAll }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useReader(): Api {
  const c = useContext(Ctx)
  if (!c) throw new Error('useReader must be used inside <ReaderProvider>')
  return c
}
