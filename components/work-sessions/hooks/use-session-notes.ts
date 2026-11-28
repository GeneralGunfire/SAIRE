'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { createClient } from '@/lib/supabase/client'
import type { ChannelMessage } from '@/lib/work-sessions/messages'
import type { NoteRow } from '@/lib/work-sessions/types'

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

type Args = {
  sessionId: string
  meId: string
  initial: NoteRow[]
  startedAt: string | null
  createdAt: string
  send: (m: ChannelMessage) => void
}

const SAVE_DELAY = 700

/**
 * Shared notes and action items. Each note is its own row, so two people can edit different notes at the same
 * moment. Edits autosave after a short pause; the save status reflects the real database write.
 */
export function useSessionNotes({ sessionId, meId, initial, startedAt, createdAt, send }: Args) {
  const [notes, setNotes] = useState<NoteRow[]>(initial)
  const [status, setStatus] = useState<SaveStatus>('idle')
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const editing = useRef<string | null>(null)
  const pending = useRef(0)

  const track = useCallback(async (job: PromiseLike<{ error: unknown }>) => {
    pending.current += 1
    setStatus('saving')
    const { error } = await job
    pending.current -= 1
    if (error) setStatus('error')
    else if (pending.current === 0) setStatus('saved')
    return !error
  }, [])

  const upsertLocal = useCallback((n: NoteRow) => {
    setNotes(prev => (prev.some(p => p.id === n.id) ? prev.map(p => (p.id === n.id ? n : p)) : [...prev, n]))
  }, [])

  const add = useCallback(
    async (kind: 'note' | 'task', body: string, timestamped: boolean) => {
      const base = startedAt ?? createdAt
      const row: NoteRow = {
        id: crypto.randomUUID(), session_id: sessionId, author_id: meId, kind, body, done: false,
        at_seconds: timestamped ? Math.max(0, Math.floor((Date.now() - new Date(base).getTime()) / 1000)) : null,
        created_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted_at: null
      }
      upsertLocal(row)
      const ok = await track(
        createClient().from('work_session_notes').insert({
          id: row.id, session_id: sessionId, author_id: meId, kind, body, at_seconds: row.at_seconds
        })
      )
      if (ok) send({ t: 'note:upsert', note: row })
    },
    [sessionId, meId, startedAt, createdAt, upsertLocal, track, send]
  )

  const save = useCallback(
    async (id: string, patch: Partial<Pick<NoteRow, 'body' | 'done' | 'deleted_at'>>) => {
      const ok = await track(createClient().from('work_session_notes').update(patch).eq('id', id))
      if (ok) {
        setNotes(prev => {
          const n = prev.find(p => p.id === id)
          if (n) send({ t: 'note:upsert', note: { ...n, ...patch } })
          return prev
        })
      }
    },
    [track, send]
  )

  /** Called on every keystroke: updates the screen at once, saves after a pause. */
  const edit = useCallback(
    (id: string, body: string) => {
      editing.current = id
      setNotes(prev => prev.map(n => (n.id === id ? { ...n, body } : n)))
      clearTimeout(timers.current.get(id))
      setStatus('saving')
      timers.current.set(id, setTimeout(() => { timers.current.delete(id); void save(id, { body }) }, SAVE_DELAY))
    },
    [save]
  )

  const blur = useCallback((id: string) => {
    if (editing.current === id) editing.current = null
  }, [])

  const toggle = useCallback(
    (id: string) => {
      const n = notes.find(p => p.id === id)
      if (!n) return
      setNotes(prev => prev.map(p => (p.id === id ? { ...p, done: !p.done } : p)))
      void save(id, { done: !n.done })
    },
    [notes, save]
  )

  const remove = useCallback(
    (id: string) => {
      const when = new Date().toISOString()
      setNotes(prev => prev.filter(p => p.id !== id))
      void save(id, { deleted_at: when })
    },
    [save]
  )

  /** A note changed on someone else's screen. Never overwrite the note you are typing in. */
  const apply = useCallback(
    (n: NoteRow) => {
      if (n.deleted_at) {
        setNotes(prev => prev.filter(p => p.id !== n.id))
      } else if (editing.current === n.id) {
        setNotes(prev => prev.map(p => (p.id === n.id ? { ...p, done: n.done } : p)))
      } else {
        upsertLocal(n)
      }
    },
    [upsertLocal]
  )

  const reload = useCallback(async () => {
    const { data } = await createClient()
      .from('work_session_notes').select('*').eq('session_id', sessionId).is('deleted_at', null).order('created_at')
    if (data) setNotes(prev => (editing.current ? prev : (data as NoteRow[])))
  }, [sessionId])

  useEffect(() => {
    const t = timers.current
    return () => t.forEach(clearTimeout)
  }, [])

  return { notes, status, add, edit, blur, toggle, remove, apply, reload }
}
