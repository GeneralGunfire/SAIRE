import { useState } from 'react'

import { Sparkles } from 'lucide-react'

import { expandMarkers, RichText } from '@/components/research/assistant'
import { AiBadge, btn, btnSm, Notice, textarea } from '@/components/research/ui'
import { chat, type ChatReply } from '@/lib/research/ai'

export type Task = { id: string; label: string; prompt: string }
export const NOTE_TASKS: Task[] = [
  { id: 'summarise', label: 'Summarise this note', prompt: 'Summarise my note in a few sentences. Keep to what the note and the linked material say. Do not add claims.' },
  { id: 'gaps', label: 'Find gaps and weak claims', prompt: 'Read my note critically. Which claims are not supported by the linked sources, analyses or data? Where are the gaps, and where could I be over-reading the evidence? Quote my wording, and say what would be needed to support each point.' },
  { id: 'questions', label: 'Suggest follow-up questions', prompt: 'Suggest research questions my note raises but does not answer, and say what source or data might answer each.' },
  { id: 'structure', label: 'Suggest a structure', prompt: 'Suggest how to organise this note into a clearer structure, with headings. Reorganise only; do not add new claims.' },
  { id: 'link', label: 'Check against the linked sources', prompt: 'Compare what my note says with the linked sources. Where does the note agree with them, where does it go beyond them, and where do they contradict it? Cite the sources.' },
]

/**
 * Claude, asked about one note. It is given the note, the sources the note is linked to, and the saved analyses and datasets
 * it refers to, and may only use those. It cannot change the note: "Add to the note" inserts its text clearly labelled
 * as not yet reviewed, for you to keep, edit or delete.
 */
export function NoteAssistant({ noteText, investigationId, sourceIds, context, onInsert, tasks = NOTE_TASKS, subject = 'note' }: { noteText: string; investigationId: string | null; sourceIds: string[]; context: string; onInsert: (text: string) => void; tasks?: Task[]; subject?: 'note' | 'article' }) {
  const [reply, setReply] = useState<{ task: string; r: ChatReply } | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ask, setAsk] = useState('')
  const empty = !noteText.trim()

  const run = async (task: string, prompt: string) => {
    if (pending) return
    setPending(task)
    setError(null)
    try {
      const selection = [`THE RESEARCHER'S NOTE (their own words, not evidence):\n${noteText.slice(0, 20000)}`, context ? `\nLINKED ANALYSES AND DATA (use only the figures stated here; do not calculate new ones):\n${context.slice(0, 20000)}` : ''].join('\n')
      const r = await chat([{ role: 'user', content: prompt }], { investigationId: investigationId ?? undefined, sourceIds: sourceIds.length ? sourceIds : undefined, selection })
      setReply({ task, r })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Claude could not be reached.')
    } finally {
      setPending(null)
    }
  }

  const missing = reply?.r.quoteChecks.filter(q => !q.found) ?? []
  return (
    <div className='space-y-3'>
      <p className='text-muted-foreground text-xs'>{`Claude reads your ${subject} and the ${sourceIds.length ? `${sourceIds.length} linked source${sourceIds.length === 1 ? '' : 's'}` : 'sources you link'}. It cannot change the ${subject}.`}</p>
      <div className='flex flex-wrap gap-1.5'>
        {tasks.map(t => <button key={t.id} type='button' className={btnSm} disabled={empty || !!pending} onClick={() => void run(t.id, t.prompt)}>{pending === t.id ? 'Working…' : t.label}</button>)}
      </div>
      <form className='space-y-2' onSubmit={e => { e.preventDefault(); if (ask.trim()) void run('ask', ask.trim()) }}>
        <textarea aria-label={`Ask Claude about this ${subject}`} rows={2} className={textarea} placeholder={`Or ask your own question about this ${subject}`} value={ask} onChange={e => setAsk(e.target.value)} disabled={empty} />
        <button type='submit' className={btn} disabled={empty || !!pending || !ask.trim()}><Sparkles className='size-4' aria-hidden='true' /> Ask</button>
      </form>
      {empty && <p className='text-muted-foreground text-xs'>Write something first.</p>}
      {error && <Notice>{error}</Notice>}
      {reply && (
        <div className='space-y-2 rounded-lg border bg-white p-3'>
          <AiBadge />
          <RichText text={reply.r.content} citations={reply.r.citations} investigationId={investigationId ?? undefined} />
          {missing.length > 0 && <Notice>{missing.length} quotation{missing.length === 1 ? '' : 's'} in this answer could not be found in the source text. Check before relying on {missing.length === 1 ? 'it' : 'them'}.</Notice>}
          <button type='button' className={btnSm} onClick={() => onInsert(expandMarkers(reply.r.content, reply.r.citations))}>{`Add to the ${subject}, labelled as Claude’s`}</button>
        </div>
      )}
    </div>
  )
}
