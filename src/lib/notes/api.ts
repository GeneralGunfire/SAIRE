import { logActivity, must, supabase } from '../research/db'
import { cleanTags, likeTerm, type Note, type NoteKind } from '../research/types'

import { docRefs, docToText, isEmptyDoc, type DocNode, type Ref, type RefKind } from './doc'

export type NoteFilters = {
  q?: string
  kind?: string
  tag?: string
  investigationId?: string | 'none'
  archived?: boolean
  pinned?: boolean
  openFollowUps?: boolean
  mine?: string
  assignee?: string
  sort?: 'updated' | 'created' | 'title'
}
const SORTS = { updated: ['updated_at', false], created: ['created_at', false], title: ['title', true] } as const

export async function listNotes(f: NoteFilters = {}): Promise<Note[]> {
  let q = supabase.from('investigation_notes').select('*').eq('archived', !!f.archived)
  if (f.kind) q = q.eq('kind', f.kind)
  if (f.tag) q = q.contains('tags', [f.tag])
  if (f.investigationId === 'none') q = q.is('investigation_id', null)
  else if (f.investigationId) q = q.eq('investigation_id', f.investigationId)
  if (f.pinned) q = q.eq('pinned', true)
  if (f.mine) q = q.eq('created_by', f.mine)
  if (f.assignee) q = q.eq('assignee', f.assignee).eq('done', false)
  if (f.openFollowUps) q = q.eq('kind', 'follow_up').eq('done', false)
  const term = f.q ? likeTerm(f.q) : ''
  if (term) q = q.or(`title.ilike.%${term}%,body.ilike.%${term}%`)
  const [col, asc] = SORTS[f.sort ?? 'updated']
  return (must(await q.order('pinned', { ascending: false }).order(col, { ascending: asc, nullsFirst: false }).limit(500), 'load the notes') ?? []) as Note[]
}

export async function getNote(id: string): Promise<Note | null> {
  return must(await supabase.from('investigation_notes').select('*').eq('id', id).maybeSingle(), 'load the note') as Note | null
}

export type NoteDraft = {
  title: string
  kind: NoteKind
  content: DocNode
  tags: string[]
  investigation_id: string | null
}

const clean = (d: NoteDraft) => ({
  title: d.title.trim() || null,
  kind: d.kind,
  content: d.content,
  body: docToText(d.content).slice(0, 100000),
  tags: cleanTags(d.tags),
  investigation_id: d.investigation_id,
})

export async function createNote(d: NoteDraft, origin: 'researcher' | 'ai_suggested' = 'researcher'): Promise<Note> {
  if (!d.title.trim() && isEmptyDoc(d.content)) throw new Error('Write something first.')
  const row = must(await supabase.from('investigation_notes').insert({ ...clean(d), origin, reviewed: origin === 'researcher' }).select('*').single(), 'save the note') as Note
  await logActivity({ investigation_id: d.investigation_id, type: 'note_added', summary: `Added a note: ${(d.title || row.body).slice(0, 100)}` })
  return row
}

export class NoteConflict extends Error {
  constructor() {
    super('Someone else changed this note while you were editing it.')
  }
}

/**
 * Saves a note. When `expect` (the updated_at you last saw) is given, nothing is written if someone else has changed
 * the note since, and NoteConflict is thrown so the screen can ask what to do instead of silently overwriting them.
 */
export async function saveNote(id: string, d: NoteDraft, expect?: string): Promise<Note> {
  let q = supabase.from('investigation_notes').update(clean(d)).eq('id', id)
  if (expect) q = q.eq('updated_at', expect)
  const rows = must(await q.select('*'), 'save the note') as Note[] | null
  if (!rows || rows.length === 0) {
    if (expect) throw new NoteConflict()
    throw new Error('The note could not be saved. It may have been deleted.')
  }
  return rows[0]
}

export async function patchNote(id: string, p: Partial<Pick<Note, 'pinned' | 'archived' | 'done' | 'reviewed' | 'kind' | 'tags' | 'investigation_id' | 'assignee' | 'due_date'>>) {
  must(await supabase.from('investigation_notes').update(p).eq('id', id), 'save the note')
}

export async function deleteNote(id: string) {
  must(await supabase.from('investigation_notes').delete().eq('id', id), 'delete the note')
}

export async function noteTags(): Promise<[string, number][]> {
  const rows = must(await supabase.from('investigation_notes').select('tags').limit(5000), 'load tags') ?? []
  const m = new Map<string, number>()
  for (const r of rows) for (const t of (r.tags ?? []) as string[]) m.set(t, (m.get(t) ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

/* ---------- links ---------- */

export type NoteLink = { note_id: string; target_kind: RefKind | 'investigation'; target_id: string; label: string | null; added_by: string; added_at: string }

export async function linksOf(noteId: string): Promise<NoteLink[]> {
  return (must(await supabase.from('note_links').select('*').eq('note_id', noteId).order('added_at'), 'load the links') ?? []) as NoteLink[]
}

export async function notesAbout(kind: RefKind, id: string): Promise<Note[]> {
  const links = (must(await supabase.from('note_links').select('note_id').eq('target_kind', kind).eq('target_id', id), 'load notes') ?? []) as { note_id: string }[]
  if (!links.length) return []
  return (must(await supabase.from('investigation_notes').select('*').in('id', links.map(l => l.note_id)).eq('archived', false).order('updated_at', { ascending: false }), 'load notes') ?? []) as Note[]
}

export async function addLink(noteId: string, userId: string, r: Ref) {
  must(await supabase.from('note_links').upsert({ note_id: noteId, target_kind: r.kind, target_id: r.id, label: r.label.slice(0, 300), added_by: userId }, { onConflict: 'note_id,target_kind,target_id', ignoreDuplicates: true }), 'add the link')
}

export async function removeLink(noteId: string, kind: string, id: string) {
  must(await supabase.from('note_links').delete().eq('note_id', noteId).eq('target_kind', kind).eq('target_id', id), 'remove the link')
}

/** Makes sure every reference cited in the text is also in the note's link list. Links added by hand are never removed. */
export async function syncRefs(noteId: string, userId: string, content: DocNode) {
  const refs = docRefs(content)
  if (!refs.length) return
  const have = await linksOf(noteId)
  for (const r of refs) if (!have.some(l => l.target_kind === r.kind && l.target_id === r.id)) await addLink(noteId, userId, r)
}

/** Current names for linked things, so a renamed source shows its new name and a removed one is marked as gone. */
export async function resolveLinks(links: Pick<NoteLink, 'target_kind' | 'target_id' | 'label'>[]): Promise<Map<string, { label: string; gone: boolean }>> {
  const out = new Map<string, { label: string; gone: boolean }>()
  const by = (k: string) => links.filter(l => l.target_kind === k).map(l => l.target_id)
  const table: Record<string, [string, string]> = { source: ['sources', 'title'], dataset: ['datasets', 'title'], analysis: ['analyses', 'title'], finding: ['findings', 'title'], question: ['research_questions', 'question'], note: ['investigation_notes', 'title'], investigation: ['investigations', 'title'] }
  await Promise.all(
    Object.entries(table).map(async ([kind, [tbl, col]]) => {
      const ids = by(kind)
      if (!ids.length) return
      const rows = (must(await supabase.from(tbl).select(`id, ${col}`).in('id', ids), 'resolve links') ?? []) as unknown as Record<string, string>[]
      for (const id of ids) {
        const hit = rows.find(r => r.id === id)
        const fallback = links.find(l => l.target_kind === kind && l.target_id === id)?.label ?? 'Untitled'
        out.set(`${kind}:${id}`, { label: hit ? hit[col] || 'Untitled' : fallback, gone: !hit })
      }
    }),
  )
  return out
}
