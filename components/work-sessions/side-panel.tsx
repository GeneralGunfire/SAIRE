'use client'

import { useState } from 'react'

import { Check, Clock, Trash2 } from 'lucide-react'

import { formatOffset, type CaptureRow, type EventRow, type NoteRow } from '@/lib/work-sessions/types'
import type { SaveStatus } from './hooks/use-session-notes'
import { btn, inputClass } from './ui'

type Names = (id: string | null | undefined) => string
export type CaptureView = CaptureRow & { url: string | null }

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })

const SAVE_TEXT: Record<SaveStatus, string> = {
  idle: '',
  saving: 'Saving…',
  saved: 'All changes saved',
  error: 'Could not save. Your latest edit is on screen but not stored.'
}

// ---------------------------------------------------------------------------------------------------------------------
export function NotesPanel({
  notes, status, canWrite, name, onAdd, onEdit, onBlur, onToggle, onRemove
}: {
  notes: NoteRow[]
  status: SaveStatus
  canWrite: boolean
  name: Names
  onAdd: (kind: 'note' | 'task', body: string, timestamped: boolean) => void
  onEdit: (id: string, body: string) => void
  onBlur: (id: string) => void
  onToggle: (id: string) => void
  onRemove: (id: string) => void
}) {
  const [text, setText] = useState('')
  const [kind, setKind] = useState<'note' | 'task'>('note')
  const [stamp, setStamp] = useState(true)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const body = text.trim()
    if (!body) return
    onAdd(kind, body, stamp)
    setText('')
  }

  const tasks = notes.filter(n => n.kind === 'task')
  const plain = notes.filter(n => n.kind === 'note')

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {canWrite ? (
        <form onSubmit={submit} className="space-y-2 border-b p-3">
          <label htmlFor="note-input" className="sr-only">Add a note or action item</label>
          <textarea
            id="note-input"
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                submit(e)
              }
            }}
            rows={2}
            maxLength={4000}
            placeholder={kind === 'task' ? 'Add an action item…' : 'Add a note…'}
            className={`${inputClass} resize-none py-2`}
          />
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <select value={kind} onChange={e => setKind(e.target.value as 'note' | 'task')} aria-label="Type" className="border-input h-8 rounded-md border bg-white px-2">
              <option value="note">Note</option>
              <option value="task">Action item</option>
            </select>
            <label className="text-muted-foreground flex items-center gap-1.5">
              <input type="checkbox" checked={stamp} onChange={e => setStamp(e.target.checked)} /> Timestamp
            </label>
            <button type="submit" disabled={!text.trim()} className={`${btn.primary} ml-auto h-8 px-3 text-xs`}>Add</button>
          </div>
        </form>
      ) : (
        <p className="text-muted-foreground border-b p-3 text-xs">The session owner has turned off note editing for participants.</p>
      )}

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-3">
        {notes.length === 0 && <p className="text-muted-foreground text-sm">No notes yet. Notes are shared, and saved as you type.</p>}

        {tasks.length > 0 && (
          <section aria-label="Action items">
            <h3 className="text-muted-foreground mb-2 text-[11px] font-medium tracking-[0.14em] uppercase">Action items</h3>
            <ul className="space-y-2">
              {tasks.map(n => (
                <li key={n.id} className="flex items-start gap-2">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={n.done}
                    aria-label={n.done ? 'Mark as not done' : 'Mark as done'}
                    disabled={!canWrite}
                    onClick={() => onToggle(n.id)}
                    className={`mt-1 grid size-4 shrink-0 place-items-center rounded border ${n.done ? 'bg-primary border-primary text-primary-foreground' : 'bg-white'}`}
                  >
                    {n.done && <Check className="size-3" />}
                  </button>
                  <NoteField note={n} name={name} canWrite={canWrite} onEdit={onEdit} onBlur={onBlur} onRemove={onRemove} done={n.done} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {plain.length > 0 && (
          <section aria-label="Notes">
            <h3 className="text-muted-foreground mb-2 text-[11px] font-medium tracking-[0.14em] uppercase">Notes</h3>
            <ul className="space-y-3">
              {plain.map(n => (
                <li key={n.id}>
                  <NoteField note={n} name={name} canWrite={canWrite} onEdit={onEdit} onBlur={onBlur} onRemove={onRemove} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <p role="status" aria-live="polite" className={`border-t px-3 py-2 text-xs ${status === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>
        {SAVE_TEXT[status] || ' '}
      </p>
    </div>
  )
}

function NoteField({
  note, name, canWrite, onEdit, onBlur, onRemove, done
}: {
  note: NoteRow
  name: Names
  canWrite: boolean
  onEdit: (id: string, body: string) => void
  onBlur: (id: string) => void
  onRemove: (id: string) => void
  done?: boolean
}) {
  return (
    <div className="group min-w-0 flex-1">
      <textarea
        value={note.body}
        readOnly={!canWrite}
        onChange={e => onEdit(note.id, e.target.value)}
        onBlur={() => onBlur(note.id)}
        aria-label={note.kind === 'task' ? 'Action item' : 'Note'}
        rows={Math.min(8, Math.max(1, Math.ceil(note.body.length / 38)))}
        className={`w-full resize-none rounded-md bg-transparent px-1 py-0.5 text-sm leading-relaxed outline-none focus:bg-white focus:ring-1 focus:ring-black/15 ${done ? 'text-muted-foreground line-through' : ''}`}
      />
      <div className="text-muted-foreground flex items-center gap-2 px-1 text-[11px]">
        {note.at_seconds !== null && (
          <span className="inline-flex items-center gap-1"><Clock className="size-3" />{formatOffset(note.at_seconds)}</span>
        )}
        <span>{name(note.author_id)}</span>
        {canWrite && (
          <button type="button" onClick={() => onRemove(note.id)} aria-label="Delete" className="ml-auto opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 hover:text-foreground">
            <Trash2 className="size-3.5" />
          </button>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
export function CapturesPanel({ captures, name }: { captures: CaptureView[]; name: Names }) {
  if (captures.length === 0) {
    return <p className="text-muted-foreground p-3 text-sm">No captures yet. Use Capture while a screen is shared; annotations are included.</p>
  }
  return (
    <ul className="grid gap-3 overflow-y-auto p-3">
      {captures.map(c => (
        <li key={c.id} className="space-y-1.5">
          {c.url ? (
            <a href={c.url} target="_blank" rel="noreferrer" aria-label={`Open ${c.title}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage */}
              <img src={c.url} alt={c.title} className="bg-muted aspect-video w-full rounded-md border object-cover" />
            </a>
          ) : (
            <div className="bg-muted text-muted-foreground grid aspect-video place-items-center rounded-md border text-xs">Loading preview…</div>
          )}
          <p className="truncate text-sm font-medium">{c.title}</p>
          <p className="text-muted-foreground text-xs">{name(c.created_by)} · {time(c.created_at)}</p>
        </li>
      ))}
    </ul>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
const EVENT_TEXT: Record<string, string> = {
  session_created: 'created the session',
  participant_joined: 'joined',
  share_started: 'started sharing their screen',
  share_stopped: 'stopped sharing',
  capture_saved: 'saved a capture',
  annotations_cleared: 'cleared the annotations',
  invite_regenerated: 'created a new invitation',
  session_ended: 'ended the session'
}

export function ActivityPanel({ events, name }: { events: EventRow[]; name: Names }) {
  if (events.length === 0) return <p className="text-muted-foreground p-3 text-sm">Nothing has happened yet.</p>
  return (
    <ol className="space-y-3 overflow-y-auto p-3">
      {events.map(e => (
        <li key={e.id} className="flex gap-3 text-sm">
          <span className="text-muted-foreground w-11 shrink-0 text-xs tabular-nums">{time(e.created_at)}</span>
          <span>
            <span className="font-medium">{name(e.actor_id)}</span> {EVENT_TEXT[e.type] ?? e.type.replaceAll('_', ' ')}
          </span>
        </li>
      ))}
    </ol>
  )
}
