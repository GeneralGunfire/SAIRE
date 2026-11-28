import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import { useNavigate, useLocation } from 'react-router-dom'

import { useMe } from '@/lib/auth/auth'
import { supabase } from '@/lib/supabase'

export type StartPage = 'dashboard' | 'investigations' | 'notes' | 'studio' | 'data'
export type TextSize = 'normal' | 'large' | 'larger'
export type UserSettings = { start_page: StartPage; text_size: TextSize; reduce_motion: boolean; muted_kinds: string[] }
export type WorkspaceSettings = { ai_enabled: boolean; strict_publish: boolean }

export const DEFAULTS: UserSettings = { start_page: 'dashboard', text_size: 'normal', reduce_motion: false, muted_kinds: [] }
export const WORKSPACE_DEFAULTS: WorkspaceSettings = { ai_enabled: true, strict_publish: false }

export const START_PAGES: { value: StartPage; label: string; path: string }[] = [
  { value: 'dashboard', label: 'Dashboard', path: '/team' },
  { value: 'investigations', label: 'Investigations', path: '/team/investigations' },
  { value: 'notes', label: 'Analysis & Notes', path: '/team/analysis' },
  { value: 'studio', label: 'Article Studio', path: '/team/studio' },
  { value: 'data', label: 'Data & Statistics', path: '/team/data' },
]

/** The kinds of alert a person can choose to hide. */
export const ALERT_KINDS: { kind: string; label: string }[] = [
  { kind: 'review_requested', label: 'Someone asks me to review an article' },
  { kind: 'review_answered', label: 'A reviewer answers about my article' },
  { kind: 'article_comment', label: 'Someone comments on an article I wrote or commented on' },
  { kind: 'task_assigned', label: 'A note is given to me as a task' },
  { kind: 'added_to_investigation', label: 'I am added to an investigation' },
]

const cacheKey = (id: string) => `saire-settings-${id}`
const readCache = (id: string): UserSettings => { try { return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(cacheKey(id)) ?? '{}') as Partial<UserSettings>) } } catch { return DEFAULTS } }

/** Applies the appearance choices to the whole page. Plain attributes on <html>, styled in styles.css. */
export function applyAppearance(s: Pick<UserSettings, 'text_size' | 'reduce_motion'>) {
  const el = document.documentElement
  el.dataset.textSize = s.text_size
  if (s.reduce_motion) el.dataset.motion = 'reduced'
  else delete el.dataset.motion
}

type Ctx = { settings: UserSettings; workspace: WorkspaceSettings; update: (patch: Partial<UserSettings>) => Promise<string | null>; updateWorkspace: (patch: Partial<WorkspaceSettings>) => Promise<string | null>; saved: boolean }
const SettingsCtx = createContext<Ctx | null>(null)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const me = useMe()
  const [settings, setSettings] = useState<UserSettings>(() => readCache(me.id))
  const [workspace, setWorkspace] = useState<WorkspaceSettings>(WORKSPACE_DEFAULTS)
  const [saved, setSaved] = useState(true) // false while the database does not have the settings table yet: choices are kept on this device only

  useEffect(() => { applyAppearance(settings) }, [settings.text_size, settings.reduce_motion]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let live = true
    void (async () => {
      const u = await supabase.from('user_settings').select('start_page, text_size, reduce_motion, muted_kinds').eq('user_id', me.id).maybeSingle()
      if (!live) return
      if (u.error) setSaved(false)
      else if (u.data) { const next = { ...DEFAULTS, ...u.data } as UserSettings; setSettings(next); localStorage.setItem(cacheKey(me.id), JSON.stringify(next)) }
      const w = await supabase.from('workspace_settings').select('ai_enabled, strict_publish').maybeSingle()
      if (live && w.data) setWorkspace({ ...WORKSPACE_DEFAULTS, ...w.data })
    })()
    return () => { live = false }
  }, [me.id])

  const update = useCallback(async (patch: Partial<UserSettings>) => {
    const next = { ...settings, ...patch }
    setSettings(next)
    localStorage.setItem(cacheKey(me.id), JSON.stringify(next)) // applies at once and survives a failed save
    const r = await supabase.from('user_settings').upsert({ user_id: me.id, ...next }, { onConflict: 'user_id' })
    if (r.error) { setSaved(false); return 'Saved on this device only: the database could not be reached or is not set up for settings yet.' }
    setSaved(true)
    return null
  }, [settings, me.id])

  const updateWorkspace = useCallback(async (patch: Partial<WorkspaceSettings>) => {
    const before = workspace
    setWorkspace({ ...workspace, ...patch }) // shown at once; put back if the database refuses
    const r = await supabase.from('workspace_settings').update({ ...patch, updated_by: me.id }).eq('id', true).select('ai_enabled, strict_publish')
    if (r.error || !r.data?.length) { setWorkspace(before); return r.error?.code === '42501' ? 'Only an administrator can change workspace settings.' : 'The setting could not be saved. The database may not be set up for settings yet.' }
    setWorkspace({ ...WORKSPACE_DEFAULTS, ...r.data[0] })
    return null
  }, [me.id, workspace])

  const value = useMemo(() => ({ settings, workspace, update, updateWorkspace, saved }), [settings, workspace, update, updateWorkspace, saved])
  return <SettingsCtx.Provider value={value}>{children}</SettingsCtx.Provider>
}

export function useSettings() {
  const c = useContext(SettingsCtx)
  if (!c) throw new Error('useSettings must be used inside <SettingsProvider>')
  return c
}

/** Sends a person to their chosen start page, once per browser session, when they land on the dashboard. */
export function StartPageRedirect() {
  const { settings } = useSettings()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  useEffect(() => {
    if (pathname.replace(/\/$/, '') !== '/team') return
    if (sessionStorage.getItem('saire-start-done')) return
    sessionStorage.setItem('saire-start-done', '1')
    const target = START_PAGES.find(p => p.value === settings.start_page)
    if (target && target.path !== '/team') navigate(target.path, { replace: true })
  }, [pathname, settings.start_page, navigate])
  return null
}
