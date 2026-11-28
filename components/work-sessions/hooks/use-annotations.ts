'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { createClient } from '@/lib/supabase/client'
import { shapeToData, type Pt, type Shape, type Tool } from '@/lib/work-sessions/annotations'
import type { ChannelMessage } from '@/lib/work-sessions/messages'

type Op = { kind: 'add'; shape: Shape } | { kind: 'remove'; shapes: Shape[] }

type Args = {
  sessionId: string
  meId: string
  meName: string
  initial: Shape[]
  send: (m: ChannelMessage) => void
  onError: (message: string) => void
  onCleared: () => void
}

const without = <T extends Record<string, unknown>>(o: T, key: string): T => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key)) as T

export type Cursor = { name: string; at: Pt; ts: number }

/** Annotation state: persisted in the database, synchronised live, with per-person undo/redo. */
export function useAnnotations({ sessionId, meId, meName, initial, send, onError, onCleared }: Args) {
  const [shapes, setShapes] = useState<Shape[]>(initial)
  const [drafts, setDrafts] = useState<Record<string, Shape>>({})
  const [cursors, setCursors] = useState<Record<string, Cursor>>({})
  const [tool, setTool] = useState<Tool>('pen')
  const [color, setColor] = useState('#DC2626')
  const [weight, setWeight] = useState(0.0042)
  const [hist, setHist] = useState({ undo: 0, redo: 0 })
  const undoRef = useRef<Op[]>([])
  const redoRef = useRef<Op[]>([])
  const sync = useCallback(() => setHist({ undo: undoRef.current.length, redo: redoRef.current.length }), [])
  const lastProgress = useRef(0)
  const lastCursor = useRef(0)

  const persistAdd = useCallback(
    async (s: Shape) => {
      const { error } = await createClient().from('work_session_annotations').insert({
        id: s.id, session_id: sessionId, author_id: meId, tool: s.tool, color: s.color, stroke: s.stroke, data: shapeToData(s)
      })
      if (error) onError('Could not save an annotation. It is visible now but may not persist.')
    },
    [sessionId, meId, onError]
  )

  const persistDeleted = useCallback(
    async (ids: string[], deleted: boolean) => {
      if (!ids.length) return
      const { error } = await createClient()
        .from('work_session_annotations')
        .update({ deleted_at: deleted ? new Date().toISOString() : null })
        .in('id', ids)
      if (error) onError('Could not save that change to the annotations.')
    },
    [onError]
  )

  const addLocal = useCallback((s: Shape) => setShapes(prev => (prev.some(p => p.id === s.id) ? prev : [...prev, s])), [])
  const removeLocal = useCallback((ids: string[]) => setShapes(prev => prev.filter(p => !ids.includes(p.id))), [])

  // ---- local actions --------------------------------------------------------------------------------------------
  const commit = useCallback(
    (s: Shape) => {
      addLocal(s)
      undoRef.current.push({ kind: 'add', shape: s })
      redoRef.current = []
      sync()
      setDrafts(d => without(d, s.id))
      send({ t: 'ann:add', shape: s })
      void persistAdd(s)
    },
    [addLocal, persistAdd, send, sync]
  )

  const progress = useCallback(
    (s: Shape) => {
      setDrafts(d => ({ ...d, [s.id]: s }))
      const now = performance.now()
      if (now - lastProgress.current > 40) {
        lastProgress.current = now
        send({ t: 'ann:progress', shape: s })
      }
    },
    [send]
  )

  const abandon = useCallback((id: string) => setDrafts(d => without(d, id)), [])

  const erase = useCallback(
    (ids: string[]) => {
      const gone = shapes.filter(s => ids.includes(s.id))
      if (!gone.length) return
      removeLocal(ids)
      undoRef.current.push({ kind: 'remove', shapes: gone })
      redoRef.current = []
      sync()
      send({ t: 'ann:del', ids })
      void persistDeleted(ids, true)
    },
    [shapes, removeLocal, send, persistDeleted, sync]
  )

  const clearAll = useCallback(() => {
    if (!shapes.length) return
    erase(shapes.map(s => s.id))
    onCleared()
  }, [shapes, erase, onCleared])

  const undo = useCallback(() => {
    const op = undoRef.current.pop()
    if (!op) return
    if (op.kind === 'add') {
      removeLocal([op.shape.id])
      send({ t: 'ann:del', ids: [op.shape.id] })
      void persistDeleted([op.shape.id], true)
    } else {
      op.shapes.forEach(addLocal)
      send({ t: 'ann:restore', shapes: op.shapes })
      void persistDeleted(op.shapes.map(s => s.id), false)
    }
    redoRef.current.push(op)
    sync()
  }, [addLocal, removeLocal, send, persistDeleted, sync])

  const redo = useCallback(() => {
    const op = redoRef.current.pop()
    if (!op) return
    if (op.kind === 'add') {
      addLocal(op.shape)
      send({ t: 'ann:restore', shapes: [op.shape] })
      void persistDeleted([op.shape.id], false)
    } else {
      removeLocal(op.shapes.map(s => s.id))
      send({ t: 'ann:del', ids: op.shapes.map(s => s.id) })
      void persistDeleted(op.shapes.map(s => s.id), true)
    }
    undoRef.current.push(op)
    sync()
  }, [addLocal, removeLocal, send, persistDeleted, sync])

  const moveCursor = useCallback(
    (at: Pt | null) => {
      const now = performance.now()
      if (at && now - lastCursor.current < 33) return
      lastCursor.current = now
      send({ t: 'cursor', from: meId, name: meName, at })
    },
    [send, meId, meName]
  )

  // ---- remote messages ------------------------------------------------------------------------------------------
  const apply = useCallback(
    (m: ChannelMessage) => {
      if (m.t === 'ann:add') {
        addLocal(m.shape)
        setDrafts(d => without(d, m.shape.id))
      } else if (m.t === 'ann:progress') {
        setDrafts(d => ({ ...d, [m.shape.id]: m.shape }))
      } else if (m.t === 'ann:del') {
        removeLocal(m.ids)
      } else if (m.t === 'ann:restore') {
        m.shapes.forEach(addLocal)
      } else if (m.t === 'cursor') {
        setCursors(c => {
          if (!m.at) return without(c, m.from)
          return { ...c, [m.from]: { name: m.name, at: m.at, ts: Date.now() } }
        })
      }
    },
    [addLocal, removeLocal]
  )

  // Pointers that stop moving fade away.
  useEffect(() => {
    const id = setInterval(() => setCursors(c => {
      const now = Date.now()
      const next = Object.fromEntries(Object.entries(c).filter(([, v]) => now - v.ts < 4000))
      return Object.keys(next).length === Object.keys(c).length ? c : next
    }), 1500)
    return () => clearInterval(id)
  }, [])

  return {
    shapes, drafts, cursors, tool, setTool, color, setColor, weight, setWeight,
    commit, progress, abandon, erase, clearAll, undo, redo, moveCursor, apply,
    canUndo: hist.undo > 0,
    canRedo: hist.redo > 0,
    /** Replace everything with the database's version (used after a reconnect). */
    reset: (next: Shape[]) => setShapes(next)
  }
}
