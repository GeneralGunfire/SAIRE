// The investigation's working material: research questions, findings, notes, writing, and their links to sources.
import { logActivity, must, supabase } from './db'
import type { Activity, Doc, Finding, FindingKind, FindingSource, Note, NoteKind, Question, QuestionStatus } from './types'

const nul = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null)

/* ---------- research questions ---------- */

export async function listQuestions(investigationId: string): Promise<Question[]> {
  return (must(await supabase.from('research_questions').select('*').eq('investigation_id', investigationId).order('created_at'), 'load the questions') ?? []) as Question[]
}

export async function questionSourceLinks(questionIds: string[]): Promise<{ question_id: string; source_id: string }[]> {
  if (!questionIds.length) return []
  return (must(await supabase.from('question_sources').select('question_id, source_id').in('question_id', questionIds), 'load question links') ?? []) as { question_id: string; source_id: string }[]
}

export async function createQuestion(investigationId: string, question: string, origin: 'researcher' | 'ai_suggested' = 'researcher'): Promise<string> {
  const text = question.trim()
  if (!text) throw new Error('Write the question first.')
  if (text.length > 1000) throw new Error('The question is too long (1000 characters at most).')
  const row = must(await supabase.from('research_questions').insert({ investigation_id: investigationId, question: text, origin }).select('id').single(), 'add the question') as { id: string }
  await logActivity({ investigation_id: investigationId, type: 'question_added', summary: `Added a research question: ${text.slice(0, 120)}` })
  return row.id
}

export async function updateQuestion(id: string, patch: { question?: string; status?: QuestionStatus; notes?: string | null; origin?: 'researcher' }) {
  const row: Record<string, unknown> = { ...patch }
  if (patch.question !== undefined && !patch.question.trim()) throw new Error('A question cannot be empty.')
  if (patch.notes !== undefined) row.notes = nul(patch.notes)
  must(await supabase.from('research_questions').update(row).eq('id', id), 'save the question')
}

export async function deleteQuestion(id: string) {
  must(await supabase.from('research_questions').delete().eq('id', id), 'delete the question')
}

/** Replaces the set of sources linked to a question. */
export async function setQuestionSources(questionId: string, sourceIds: string[]) {
  must(await supabase.from('question_sources').delete().eq('question_id', questionId), 'update the links')
  if (sourceIds.length) must(await supabase.from('question_sources').insert(sourceIds.map(source_id => ({ question_id: questionId, source_id }))), 'update the links')
}

/* ---------- findings ---------- */

export type FindingInput = {
  title: string
  description?: string | null
  support?: string | null
  kind: FindingKind
  confidence?: 'low' | 'medium' | 'high' | null
  notes?: string | null
  question_id?: string | null
}

export async function listFindings(investigationId: string): Promise<Finding[]> {
  return (must(await supabase.from('findings').select('*').eq('investigation_id', investigationId).order('created_at', { ascending: false }), 'load the findings') ?? []) as Finding[]
}

export async function findingSources(findingIds: string[]): Promise<FindingSource[]> {
  if (!findingIds.length) return []
  return (must(await supabase.from('finding_sources').select('finding_id, source_id, excerpt').in('finding_id', findingIds), 'load finding sources') ?? []) as FindingSource[]
}

export async function createFinding(
  investigationId: string,
  i: FindingInput,
  sources: { source_id: string; excerpt?: string | null }[] = [],
  origin: 'researcher' | 'ai_suggested' = 'researcher',
): Promise<string> {
  const title = i.title.trim()
  if (!title) throw new Error('Give the finding a title.')
  const row = must(
    await supabase
      .from('findings')
      .insert({
        investigation_id: investigationId, title, kind: i.kind, confidence: i.confidence || null, description: nul(i.description), support: nul(i.support),
        notes: nul(i.notes), question_id: i.question_id || null, origin,
        reviewed: origin === 'researcher', // an AI-suggested finding stays "unreviewed" until a researcher adopts it
      })
      .select('id')
      .single(),
    'save the finding',
  ) as { id: string }
  if (sources.length) must(await supabase.from('finding_sources').insert(sources.map(s => ({ finding_id: row.id, source_id: s.source_id, excerpt: nul(s.excerpt) }))), 'link the sources')
  await logActivity({ investigation_id: investigationId, type: 'finding_added', summary: `Saved a finding: ${title.slice(0, 120)}` })
  return row.id
}

export async function updateFinding(id: string, userId: string, i: Partial<FindingInput> & { reviewed?: boolean }, sources?: { source_id: string; excerpt?: string | null }[]) {
  const row: Record<string, unknown> = { updated_by: userId }
  if (i.title !== undefined) {
    if (!i.title.trim()) throw new Error('A finding needs a title.')
    row.title = i.title.trim()
  }
  for (const k of ['description', 'support', 'notes'] as const) if (i[k] !== undefined) row[k] = nul(i[k])
  if (i.kind !== undefined) row.kind = i.kind
  if (i.confidence !== undefined) row.confidence = i.confidence || null
  if (i.question_id !== undefined) row.question_id = i.question_id || null
  if (i.reviewed !== undefined) row.reviewed = i.reviewed
  must(await supabase.from('findings').update(row).eq('id', id), 'save the finding')
  if (sources) {
    must(await supabase.from('finding_sources').delete().eq('finding_id', id), 'update the sources')
    if (sources.length) must(await supabase.from('finding_sources').insert(sources.map(s => ({ finding_id: id, source_id: s.source_id, excerpt: nul(s.excerpt) }))), 'update the sources')
  }
}

export async function deleteFinding(id: string) {
  must(await supabase.from('findings').delete().eq('id', id), 'delete the finding')
}

/* ---------- notes ---------- */

export async function listNotes(investigationId: string): Promise<Note[]> {
  return (must(await supabase.from('investigation_notes').select('*').eq('investigation_id', investigationId).order('created_at', { ascending: false }), 'load the notes') ?? []) as Note[]
}

export async function createNote(investigationId: string, n: { kind: NoteKind; title?: string | null; body: string }, origin: 'researcher' | 'ai_suggested' = 'researcher'): Promise<string> {
  if (!n.body.trim() && !n.title?.trim()) throw new Error('Write something first.')
  const row = must(
    await supabase.from('investigation_notes').insert({ investigation_id: investigationId, kind: n.kind, title: nul(n.title), body: n.body.trim(), origin, reviewed: origin === 'researcher' }).select('id').single(),
    'save the note',
  ) as { id: string }
  await logActivity({ investigation_id: investigationId, type: 'note_added', summary: `Added a note: ${(n.title || n.body).slice(0, 100)}` })
  return row.id
}

export async function updateNote(id: string, patch: Partial<{ kind: NoteKind; title: string | null; body: string; done: boolean; reviewed: boolean }>) {
  const row: Record<string, unknown> = { ...patch }
  if (patch.title !== undefined) row.title = nul(patch.title)
  must(await supabase.from('investigation_notes').update(row).eq('id', id), 'save the note')
}

export async function deleteNote(id: string) {
  must(await supabase.from('investigation_notes').delete().eq('id', id), 'delete the note')
}

/* ---------- writing ---------- */

export async function listDocs(investigationId: string): Promise<Doc[]> {
  return (must(await supabase.from('investigation_documents').select('*').eq('investigation_id', investigationId).order('updated_at', { ascending: false }), 'load the drafts') ?? []) as Doc[]
}

export async function createDoc(investigationId: string, title: string): Promise<string> {
  const t = title.trim() || 'Untitled draft'
  const row = must(await supabase.from('investigation_documents').insert({ investigation_id: investigationId, title: t }).select('id').single(), 'create the draft') as { id: string }
  await logActivity({ investigation_id: investigationId, type: 'draft_created', summary: `Started a draft: ${t.slice(0, 100)}` })
  return row.id
}

export async function saveDoc(id: string, userId: string, patch: { title?: string; body?: string }) {
  must(await supabase.from('investigation_documents').update({ ...patch, updated_by: userId }).eq('id', id), 'save the draft')
}

export async function deleteDoc(id: string) {
  must(await supabase.from('investigation_documents').delete().eq('id', id), 'delete the draft')
}

export async function docLinks(docId: string): Promise<{ sources: string[]; findings: string[] }> {
  const [s, f] = await Promise.all([supabase.from('document_sources').select('source_id').eq('document_id', docId), supabase.from('document_findings').select('finding_id').eq('document_id', docId)])
  return { sources: (must(s, 'load links') ?? []).map(r => r.source_id), findings: (must(f, 'load links') ?? []).map(r => r.finding_id) }
}

export async function setDocLinks(docId: string, sources: string[], findings: string[]) {
  must(await supabase.from('document_sources').delete().eq('document_id', docId), 'update links')
  must(await supabase.from('document_findings').delete().eq('document_id', docId), 'update links')
  if (sources.length) must(await supabase.from('document_sources').insert(sources.map(source_id => ({ document_id: docId, source_id }))), 'update links')
  if (findings.length) must(await supabase.from('document_findings').insert(findings.map(finding_id => ({ document_id: docId, finding_id }))), 'update links')
}

/* ---------- activity ---------- */

export async function listActivity(opts: { investigationId?: string; sourceId?: string; limit?: number }): Promise<Activity[]> {
  let q = supabase.from('activity').select('*').order('created_at', { ascending: false }).limit(opts.limit ?? 30)
  if (opts.investigationId) q = q.eq('investigation_id', opts.investigationId)
  if (opts.sourceId) q = q.eq('source_id', opts.sourceId)
  return (must(await q, 'load activity') ?? []) as Activity[]
}
