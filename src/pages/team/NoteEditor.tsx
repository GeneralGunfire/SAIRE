import { useCallback, useEffect, useRef, useState } from 'react'

import type { Editor } from '@tiptap/core'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Archive, Pin, Plus, X } from 'lucide-react'

import { NoteAssistant } from '@/components/notes/note-assistant'
import { ReferencePicker } from '@/components/notes/reference-picker'
import { appendFromClaude, insertReference, RichEditor } from '@/components/notes/rich-editor'
import { btn, btnGhost, btnSm, Chip, ErrorState, Field, Notice, Select, TagInput, useConfirm, useTeam } from '@/components/research/ui'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import { getAnalysis, getDataset, markOpened } from '@/lib/data/api'
import { addLink, createNote, deleteNote, getNote, linksOf, noteTags, NoteConflict, patchNote, removeLink, resolveLinks, saveNote, syncRefs } from '@/lib/notes/api'
import { docToText, emptyDoc, REF_KINDS, refKindLabel, textToDoc, wordCount, type DocNode, type Ref, type RefKind } from '@/lib/notes/doc'
import { listInvestigations } from '@/lib/research/investigations'
import { teamMembers } from '@/lib/team/members'
import { notify } from '@/lib/team/notifications'
import { fmtDateTime, NOTE_KINDS, type Note, type NoteKind } from '@/lib/research/types'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { resultToText } from '../../../supabase/functions/_shared/data-engine'
import { DatePicker } from '@/components/ui/date-picker'

type Draft = { title: string; kind: NoteKind; tags: string[]; investigation_id: string | null; content: DocNode }
type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict'

const refPath = (r: Ref, investigationId: string | null) =>
  r.kind === 'finding' ? (investigationId ? `/team/investigations/${investigationId}/evidence` : '/team/investigations')
  : r.kind === 'question' ? (investigationId ? `/team/investigations/${investigationId}/questions` : '/team/investigations')
  : (REF_KINDS.find(k => k.kind === r.kind)?.path(r.id) ?? '/team')

/** One note: write it, link it to what it is about, and (if you want) ask Claude about it. Saves as you go. */
export default function NoteEditor() {
  const { id: param = 'new' } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const me = useMe()
  const team = useTeam()
  const confirm = useConfirm()

  const idRef = useRef<string | null>(param === 'new' ? null : param)
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const note = useAsync(() => (param === 'new' ? Promise.resolve(null) : idRef.current === loadedId && loadedId ? Promise.resolve(null) : getNote(param)), [param])
  const [row, setRow] = useState<Note | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [state, setState] = useState<SaveState>('idle')
  const [err, setErr] = useState<string | null>(null)
  const [picking, setPicking] = useState<null | 'insert' | 'link'>(null)
  const [tab, setTab] = useState<'details' | 'links' | 'claude'>('details')
  const editor = useRef<Editor | null>(null)
  const [editorKey, setEditorKey] = useState(0)
  const [text, setText] = useState('')
  const known = useRef<string | undefined>(undefined)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const latest = useRef<Draft | null>(null)
  const busy = useRef(false)

  useTitle(`${draft?.title || 'Note'} — SAIRE Team`)

  // set up the draft: a blank note (with anything from the address) or the loaded note
  useEffect(() => {
    if (param === 'new') {
      const kind = NOTE_KINDS.some(k => k.value === params.get('kind')) ? (params.get('kind') as NoteKind) : 'general'
      const d: Draft = { title: '', kind, tags: [], investigation_id: params.get('investigation'), content: emptyDoc() }
      setDraft(d); latest.current = d; setText('')
      return
    }
    if (note.data && note.data.id !== loadedId) {
      const n = note.data
      const d: Draft = { title: n.title ?? '', kind: n.kind, tags: n.tags ?? [], investigation_id: n.investigation_id, content: n.content ?? textToDoc(n.body) }
      setRow(n); setDraft(d); latest.current = d; setText(n.body); known.current = n.updated_at; setLoadedId(n.id); idRef.current = n.id
      void markOpened('note', n.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [param, note.data])

  const links = useAsync(() => (idRef.current ? linksOf(idRef.current) : Promise.resolve([])), [loadedId])
  const names = useAsync(() => resolveLinks(links.data ?? []), [links.data])
  const invs = useAsync(() => listInvestigations({ sort: 'title' }), [])
  const tagList = useAsync(noteTags, [])
  const people = useAsync(teamMembers, [])

  /* ---------- saving ---------- */
  const flush = useCallback(async (force = false) => {
    const d = latest.current
    if (!d || busy.current) return
    if (!idRef.current && !d.title.trim() && !docToText(d.content).trim()) return
    busy.current = true
    setState('saving'); setErr(null)
    try {
      let saved: Note
      if (!idRef.current) {
        saved = await createNote(d)
        idRef.current = saved.id
        setLoadedId(saved.id)
        navigate(`/team/analysis/${saved.id}`, { replace: true })
        const link = params.get('link')
        if (link) {
          const [kind, id, ...rest] = link.split(':')
          if (kind && id) await addLink(saved.id, me.id, { kind: kind as RefKind, id, label: rest.join(':') || 'Linked item' }).catch(() => null)
        }
      } else {
        saved = await saveNote(idRef.current, d, force ? undefined : known.current)
      }
      known.current = saved.updated_at
      setRow(saved)
      await syncRefs(saved.id, me.id, d.content).catch(() => null)
      if (latest.current === d) setState('saved')
      else setState('dirty')
      links.reload()
    } catch (e) {
      if (e instanceof NoteConflict) setState('conflict')
      else { setState('error'); setErr(e instanceof Error ? e.message : 'It could not be saved.') }
    } finally {
      busy.current = false
    }
    if (latest.current !== d && !(latest.current === null)) schedule()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const schedule = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), 900)
  }, [flush])

  const change = (patch: Partial<Draft>) => {
    if (!latest.current) return
    latest.current = { ...latest.current, ...patch }
    setDraft(latest.current)
    setState(s => (s === 'conflict' ? s : 'dirty'))
    schedule()
  }

  // save what is pending when leaving the page
  useEffect(() => () => { clearTimeout(timer.current); if (latest.current && (idRef.current || docToText(latest.current.content).trim() || latest.current.title.trim())) void flush() }, [flush])
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (state === 'dirty' || state === 'saving') e.preventDefault() }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [state])

  /** A change made outside the text (pin, archive, done...) also moves updated_at, so take the new value or the next autosave would look like a conflict. */
  const patch = async (p: Parameters<typeof patchNote>[1]) => {
    if (!row) return
    await patchNote(row.id, p)
    const fresh = await getNote(row.id)
    if (fresh) { known.current = fresh.updated_at; setRow(fresh) }
  }

  /* ---------- context for Claude ---------- */
  const context = useAsync(async () => {
    const ls = links.data ?? []
    const parts: string[] = []
    for (const l of ls.filter(x => x.target_kind === 'analysis').slice(0, 6)) {
      const a = await getAnalysis(l.target_id)
      if (!a) continue
      parts.push(`ANALYSIS “${a.title}”${a.interpretation ? `\nResearcher's reading: ${a.interpretation}` : ''}${a.snapshot ? `\n${resultToText({ columns: a.snapshot.columns, rows: a.snapshot.rows as never, notes: [], warnings: [] }, 25)}` : ''}`)
    }
    for (const l of ls.filter(x => x.target_kind === 'dataset').slice(0, 6)) {
      const d = await getDataset(l.target_id)
      if (d) parts.push(`DATASET “${d.title}”: ${(d.row_count ?? 0).toLocaleString('en-ZA')} rows. Columns: ${d.columns.map(c => `${c.name} (${c.type})`).join(', ')}.${d.source_name ? ` Source: ${d.source_name}.` : ''}${d.description ? ` ${d.description}` : ''}`)
    }
    return parts.join('\n\n')
  }, [links.data])
  const sourceIds = (links.data ?? []).filter(l => l.target_kind === 'source').map(l => l.target_id)

  /* ---------- render ---------- */
  if (param !== 'new' && note.loading && !draft) return <div data-wide><Loading rows={5} /></div>
  if (note.error) return <div data-wide><ErrorState message='This note could not be loaded.' onRetry={note.reload} /></div>
  if (param !== 'new' && !note.loading && !note.data && !draft) return (
    <div data-wide><h1 className='text-2xl font-bold'>Note not found</h1><p className='text-muted-foreground mt-2'>It may have been deleted. <Link to='/team/analysis' className='underline underline-offset-4'>Back to Analysis &amp; Notes</Link></p></div>
  )
  if (!draft) return <div data-wide><Loading rows={5} /></div>

  const status = { idle: '', dirty: 'Unsaved changes…', saving: 'Saving…', saved: `Saved${row ? ` ${fmtDateTime(row.updated_at)}` : ''}`, error: 'Not saved', conflict: 'Not saved' }[state]
  const mine = !row || row.created_by === me.id
  const aiPending = row && row.origin === 'ai_suggested' && !row.reviewed

  return (
    <div data-wide>
      <p className='text-muted-foreground text-sm'><Link to='/team/analysis' className='hover:text-foreground underline-offset-4 hover:underline'>Analysis &amp; Notes</Link> /</p>
      <div className='mt-1 flex flex-wrap items-start justify-between gap-3'>
        <input aria-label='Title' className='placeholder:text-muted-foreground/50 min-w-0 flex-1 bg-transparent text-3xl font-bold tracking-tight outline-none sm:text-4xl' placeholder='Untitled note' value={draft.title} onChange={e => change({ title: e.target.value })} />
        <span className='text-muted-foreground pt-3 text-xs' role='status' aria-live='polite'>{status}</span>
      </div>

      {state === 'conflict' && (
        <div className='mt-4 max-w-3xl space-y-2'>
          <Notice>{team.name(row?.created_by)} or someone else changed this note while you were editing. Your changes are not saved yet.</Notice>
          <div className='flex flex-wrap gap-2'>
            <button type='button' className={btn} onClick={() => void flush(true)}>Keep my version (replace theirs)</button>
            <button type='button' className={btnGhost} onClick={async () => { const n = await getNote(idRef.current!); if (n) { const d: Draft = { title: n.title ?? '', kind: n.kind, tags: n.tags ?? [], investigation_id: n.investigation_id, content: n.content ?? textToDoc(n.body) }; latest.current = d; setDraft(d); setRow(n); setText(n.body); known.current = n.updated_at; setEditorKey(k => k + 1); setState('saved') } }}>Load their version (discard mine)</button>
          </div>
        </div>
      )}
      {state === 'error' && err && <div className='mt-4 max-w-3xl'><Notice>{err} Your text is still here. <button type='button' className='underline underline-offset-4' onClick={() => void flush()}>Try again</button></Notice></div>}
      {aiPending && (
        <div className='mt-4 flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-600/40 bg-blue-600/10 px-4 py-2.5 text-sm text-blue-900'>
          <span>This note was created from a Claude answer and has not been reviewed.</span>
          <button type='button' className={btnSm} onClick={() => void patch({ reviewed: true })}>I have reviewed it</button>
        </div>
      )}

      <div className='mt-6 grid gap-8 lg:grid-cols-[1fr_21rem]'>
        <div className='min-w-0 space-y-2'>
          <RichEditor
            key={editorKey}
            value={draft.content}
            placeholder='Write your thinking here. Use the paperclip to refer to a source, dataset, analysis or finding.'
            onChange={(doc, t) => { setText(t); change({ content: doc }) }}
            onPickReference={() => setPicking('insert')}
            onOpenReference={r => navigate(refPath(r, draft.investigation_id))}
            onEditor={e => { editor.current = e }}
          />
          <p className='text-muted-foreground text-xs'>{wordCount(text).toLocaleString('en-ZA')} words · Notes are your own thinking, kept apart from source material and from verified findings.</p>
        </div>

        <aside aria-label='About this note' className='space-y-4'>
          <div className='flex gap-1 border-b' role='tablist'>
            {(['details', 'links', 'claude'] as const).map(t => (
              <button key={t} type='button' role='tab' aria-selected={tab === t} onClick={() => setTab(t)} className={`-mb-px border-b-2 px-3 py-1.5 text-sm font-medium ${tab === t ? 'border-foreground' : 'text-muted-foreground hover:text-foreground border-transparent'}`}>
                {t === 'details' ? 'Details' : t === 'links' ? `Links${(links.data ?? []).length ? ` (${links.data!.length})` : ''}` : 'Claude'}
              </button>
            ))}
          </div>

          {tab === 'details' && (
            <div className='space-y-4'>
              <Field label='Kind' htmlFor='n-kind'><Select id='n-kind' value={draft.kind} onChange={v => v && change({ kind: v })} options={NOTE_KINDS} /></Field>
              <Field label='Investigation' hint='Optional. Findings and questions can only be cited from an investigation.' htmlFor='n-inv'>
                <Select id='n-inv' value={draft.investigation_id ?? ''} onChange={v => change({ investigation_id: v || null })} placeholder='None (a note of its own)' options={(invs.data ?? []).map(i => ({ value: i.id, label: i.title.slice(0, 60) }))} />
              </Field>
              <Field label='Tags'><TagInput value={draft.tags} onChange={t => change({ tags: t })} suggestions={(tagList.data ?? []).map(([t]) => t)} /></Field>
              {row && (
                <div className='space-y-3 border-t pt-4 text-sm'>
                  <Field label='Given to' hint='Gives this note to someone as a task. They are told.' htmlFor='n-assignee'>
                    <Select id='n-assignee' value={row.assignee ?? ''} placeholder='Nobody' onChange={async v => {
                      await patch({ assignee: v || null })
                      if (v) await notify([v], { kind: 'task_assigned', title: `Given to you: ${draft.title || row.body.slice(0, 60) || 'a note'}`, body: row.due_date ? `Due ${row.due_date}` : null, link: `/team/analysis/${row.id}`, entity_kind: 'note', entity_id: row.id })
                    }} options={(people.data ?? []).filter(p => p.active).map(p => ({ value: p.id, label: p.display_name || p.username || 'Team member' }))} />
                  </Field>
                  <Field label='Due' htmlFor='n-due'><DatePicker id='n-due' clearable placeholder='No date' value={row.due_date ?? ''} onChange={v => void patch({ due_date: v || null })} /></Field>
                  <label className='flex items-center gap-2'><input type='checkbox' className='accent-[#2a2926]' checked={!!row.pinned} onChange={e => void patch({ pinned: e.target.checked })} /> <Pin className='size-3.5' aria-hidden='true' /> Pin to the top of the list</label>
                  {draft.kind === 'follow_up' && <label className='flex items-center gap-2'><input type='checkbox' className='accent-[#2a2926]' checked={row.done} onChange={e => void patch({ done: e.target.checked })} /> This follow-up is done</label>}
                  <p className='text-muted-foreground text-xs'>Written by {team.name(row.created_by)}. Started {fmtDateTime(row.created_at)}.</p>
                  <div className='flex flex-wrap items-center gap-3 pt-1'>
                    <button type='button' className={btnSm} onClick={() => void patch({ archived: !row.archived })}><Archive className='size-3.5' aria-hidden='true' /> {row.archived ? 'Restore from archive' : 'Archive'}</button>
                    {mine && <button type='button' className='text-destructive text-xs underline underline-offset-4' onClick={async () => { if (!(await confirm({ title: 'Delete this note?', body: 'It is removed for everyone. Archiving keeps it.', confirmLabel: 'Delete note' }))) return; clearTimeout(timer.current); latest.current = null; await deleteNote(row.id); navigate('/team/analysis') }}>Delete…</button>}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'links' && (
            <div className='space-y-3'>
              <p className='text-muted-foreground text-xs'>What this note is about. Anything you cite in the text is added here too.</p>
              {(links.data ?? []).length === 0 ? <p className='text-muted-foreground text-sm'>Nothing linked yet.</p> : (
                <ul className='divide-y rounded-lg border bg-white'>
                  {(links.data ?? []).map(l => {
                    const n = names.data?.get(`${l.target_kind}:${l.target_id}`)
                    const ref: Ref = { kind: l.target_kind as RefKind, id: l.target_id, label: n?.label ?? l.label ?? '' }
                    return (
                      <li key={`${l.target_kind}:${l.target_id}`} className='flex items-start justify-between gap-2 px-3 py-2 text-sm'>
                        <span className='min-w-0'>
                          <Chip tone='soft'>{refKindLabel(l.target_kind)}</Chip>{' '}
                          {n?.gone ? <span className='text-muted-foreground' title='This is no longer available'>{ref.label} (no longer available)</span> : <Link to={refPath(ref, draft.investigation_id)} className='hover:underline'>{ref.label || '…'}</Link>}
                        </span>
                        <button type='button' aria-label={`Remove link to ${ref.label}`} className='hover:bg-muted grid size-6 shrink-0 place-items-center rounded' onClick={async () => { await removeLink(l.note_id, l.target_kind, l.target_id); links.reload() }}><X className='size-3.5' /></button>
                      </li>
                    )
                  })}
                </ul>
              )}
              <button type='button' className={btnSm} disabled={!idRef.current} onClick={() => setPicking('link')}><Plus className='size-3.5' aria-hidden='true' /> Link something</button>
              {!idRef.current && <p className='text-muted-foreground text-xs'>Start writing and the note is saved; then you can link things.</p>}
            </div>
          )}

          {tab === 'claude' && (
            <NoteAssistant noteText={text} investigationId={draft.investigation_id} sourceIds={sourceIds} context={context.data ?? ''} onInsert={t => editor.current && appendFromClaude(editor.current, t)} />
          )}
        </aside>
      </div>

      <ReferencePicker
        open={!!picking}
        onClose={() => setPicking(null)}
        investigationId={draft.investigation_id}
        onPick={async r => {
          if (picking === 'link' || !editor.current) { // from the Links tab: just link
            if (idRef.current) { await addLink(idRef.current, me.id, r).catch(() => null); links.reload() }
            return
          }
          insertReference(editor.current, r)
        }}
      />
    </div>
  )
}

export const _titleOf = (n: Pick<Note, 'title' | 'body'>) => n.title || n.body.split('\n')[0].slice(0, 80) || 'Untitled note'
