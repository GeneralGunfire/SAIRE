import { logActivity, must, supabase, uuid } from './db'
import { extractFromFile, MAX_FILE_BYTES, type Extraction } from './extract'
import { cleanTags, likeTerm, type InvestigationSource, type Relation, type Source, type SourceRow, type SourceType, type Verification } from './types'

export const BUCKET = 'saire-repository'

/** Columns for list views: everything except the (large) extracted text. */
const LIST_COLS =
  'id, title, source_type, publisher, author, url, published_at, retrieved_at, description, category, tags, notes, verification_status, verification_notes, limitations, file_path, file_name, file_mime, file_size, extraction_status, extraction_note, ai_summary, created_by, created_at, updated_at'

export type SourceSort = 'added' | 'published' | 'title' | 'updated'
export type SourceFilters = {
  q?: string
  type?: string
  tag?: string
  publisher?: string
  from?: string
  to?: string
  status?: string
  /** include archived sources */
  archived?: boolean
  sort?: SourceSort
}

const SORTS: Record<SourceSort, { col: string; asc: boolean }> = {
  added: { col: 'created_at', asc: false },
  published: { col: 'published_at', asc: false },
  title: { col: 'title', asc: true },
  updated: { col: 'updated_at', asc: false },
}

/** Search matches title, publisher and the full-text index (which covers description, notes, tags and document text). */
export async function listSources(f: SourceFilters = {}): Promise<SourceRow[]> {
  let q = supabase.from('sources').select(LIST_COLS)
  if (f.status) q = q.eq('verification_status', f.status)
  else if (!f.archived) q = q.neq('verification_status', 'archived')
  if (f.type) q = q.eq('source_type', f.type)
  if (f.tag) q = q.contains('tags', [f.tag])
  if (f.publisher) q = q.ilike('publisher', `%${likeTerm(f.publisher)}%`)
  if (f.from) q = q.gte('published_at', f.from)
  if (f.to) q = q.lte('published_at', f.to)
  const term = f.q ? likeTerm(f.q) : ''
  if (term) {
    const words = term.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean).join(' ')
    q = q.or([`title.ilike.%${term}%`, `publisher.ilike.%${term}%`, ...(words ? [`search.wfts(english).${words}`] : [])].join(','))
  }
  const s = SORTS[f.sort ?? 'added']
  q = q.order(s.col, { ascending: s.asc, nullsFirst: false }).limit(1000)
  return must(await q, 'load the repository') as SourceRow[]
}

export async function getSource(id: string): Promise<Source | null> {
  return must(await supabase.from('sources').select('*').eq('id', id).maybeSingle(), 'load the source') as Source | null
}

export async function getSourcesByIds(ids: string[]): Promise<SourceRow[]> {
  if (!ids.length) return []
  return (must(await supabase.from('sources').select(LIST_COLS).in('id', ids), 'load sources') ?? []) as SourceRow[]
}

/** Which investigations use which sources. */
export async function listUsage(): Promise<Map<string, string[]>> {
  const rows = must(await supabase.from('investigation_sources').select('investigation_id, source_id').limit(20000), 'load usage') ?? []
  const m = new Map<string, string[]>()
  for (const r of rows) m.set(r.source_id, [...(m.get(r.source_id) ?? []), r.investigation_id])
  return m
}

export async function listTags(): Promise<[string, number][]> {
  const rows = must(await supabase.from('sources').select('tags').limit(5000), 'load tags') ?? []
  const n = new Map<string, number>()
  for (const r of rows) for (const t of r.tags ?? []) n.set(t, (n.get(t) ?? 0) + 1)
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

export async function renameTag(scope: 'sources' | 'investigations', oldTag: string, newTag: string): Promise<number> {
  return must(await supabase.rpc('rename_tag', { p_scope: scope, p_old: oldTag, p_new: newTag }), 'change the tag') as number
}

/* ---------- creating ---------- */

export type SourceInput = {
  title: string
  source_type: SourceType
  publisher?: string | null
  author?: string | null
  url?: string | null
  published_at?: string | null
  retrieved_at?: string | null
  description?: string | null
  category?: string | null
  tags?: string[]
  notes?: string | null
  extracted_text?: string | null
  extraction_status?: 'none' | 'ok' | 'failed' | 'unsupported'
  extraction_note?: string | null
}

const nul = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null)

function row(i: SourceInput) {
  const title = i.title.trim()
  if (!title) throw new Error('Give the source a title.')
  if (title.length > 500) throw new Error('The title is too long (500 characters at most).')
  if (i.url && !/^https?:\/\//i.test(i.url.trim())) throw new Error('The web address must start with http:// or https://.')
  return {
    title, source_type: i.source_type, publisher: nul(i.publisher), author: nul(i.author), url: nul(i.url),
    published_at: i.published_at || null, retrieved_at: i.retrieved_at || null, description: nul(i.description), category: nul(i.category),
    tags: cleanTags(i.tags ?? []), notes: nul(i.notes),
    ...(i.extracted_text !== undefined ? { extracted_text: i.extracted_text, extraction_status: i.extraction_status ?? 'ok', extraction_note: nul(i.extraction_note) } : {}),
  }
}

export async function createSource(i: SourceInput, file?: File): Promise<string> {
  if (file && file.size > MAX_FILE_BYTES) throw new Error('That file is larger than 50 MB.')
  const id = uuid()
  must(await supabase.from('sources').insert({ id, ...row(i) }), 'add the source')

  if (file) {
    const path = `${id}/${safeName(file.name)}`
    const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false })
    if (up.error) {
      await supabase.from('sources').delete().eq('id', id) // do not leave a source that claims a file it does not have
      throw new Error('The file could not be uploaded. Nothing was added. Please try again.')
    }
    const upd = await supabase.from('sources').update({ file_path: path, file_name: file.name, file_mime: file.type || null, file_size: file.size }).eq('id', id)
    if (upd.error) {
      await supabase.storage.from(BUCKET).remove([path])
      await supabase.from('sources').delete().eq('id', id)
      throw new Error('The file was uploaded but could not be attached. Nothing was added. Please try again.')
    }
  }
  await logActivity({ source_id: id, type: 'source_added', summary: `Added “${i.title.trim().slice(0, 120)}” to the repository` })
  return id
}

/** Reads a file, extracts its text, and returns what the add form needs to prefill and what to save. */
export async function prepareFile(file: File): Promise<Extraction> {
  return extractFromFile(file)
}

const safeName = (n: string) => n.normalize('NFKD').replace(/[^\w.\- ]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || 'file'

/* ---------- editing ---------- */

export type SourcePatch = Partial<Omit<SourceInput, 'extracted_text'>> & {
  verification_status?: Verification
  verification_notes?: string | null
  limitations?: string | null
  ai_summary?: string | null
}

export async function updateSource(id: string, p: SourcePatch, note?: string) {
  const r: Record<string, unknown> = {}
  if (p.title !== undefined) {
    if (!p.title.trim()) throw new Error('A source needs a title.')
    r.title = p.title.trim()
  }
  if (p.source_type !== undefined) r.source_type = p.source_type
  for (const k of ['publisher', 'author', 'url', 'description', 'category', 'notes', 'verification_notes', 'limitations', 'ai_summary'] as const) if (p[k] !== undefined) r[k] = nul(p[k])
  if (p.published_at !== undefined) r.published_at = p.published_at || null
  if (p.retrieved_at !== undefined) r.retrieved_at = p.retrieved_at || null
  if (p.tags !== undefined) r.tags = cleanTags(p.tags)
  if (p.verification_status !== undefined) r.verification_status = p.verification_status
  if (p.url && !/^https?:\/\//i.test(p.url.trim())) throw new Error('The web address must start with http:// or https://.')
  must(await supabase.from('sources').update(r).eq('id', id), 'save the source')
  await logActivity({ source_id: id, type: p.verification_status ? 'verification_changed' : 'source_updated', summary: note ?? 'Updated the source details' })
}

export async function setSourceText(id: string, text: string | null, status: 'ok' | 'failed' | 'unsupported' | 'none', note?: string | null) {
  must(await supabase.from('sources').update({ extracted_text: text, extraction_status: status, extraction_note: nul(note) }).eq('id', id), 'save the text')
}

export async function deleteSource(id: string, filePath: string | null) {
  if (filePath) await supabase.storage.from(BUCKET).remove([filePath])
  must(await supabase.from('sources').delete().eq('id', id), 'delete the source')
}

/* ---------- files ---------- */

export async function signedUrl(path: string, download?: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600, download ? { download } : undefined)
  if (error || !data) throw new Error('The file could not be opened. It may have been removed.')
  return data.signedUrl
}

export async function downloadText(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).download(path)
  if (error || !data) throw new Error('The file could not be opened.')
  return data.text()
}

/* ---------- investigation links ---------- */

export async function listInvestigationSources(investigationId: string): Promise<{ link: InvestigationSource; source: SourceRow }[]> {
  const links = (must(await supabase.from('investigation_sources').select('*').eq('investigation_id', investigationId).order('added_at', { ascending: false }), 'load sources') ?? []) as InvestigationSource[]
  const sources = await getSourcesByIds(links.map(l => l.source_id))
  return links.flatMap(l => {
    const source = sources.find(s => s.id === l.source_id)
    return source ? [{ link: l, source }] : []
  })
}

export async function linkSources(investigationId: string, userId: string, sourceIds: string[], note?: string) {
  if (!sourceIds.length) return
  must(
    await supabase.from('investigation_sources').upsert(sourceIds.map(source_id => ({ investigation_id: investigationId, source_id, added_by: userId, relevance_note: nul(note) })), { onConflict: 'investigation_id,source_id', ignoreDuplicates: true }),
    'add the sources',
  )
  await logActivity({ investigation_id: investigationId, type: 'source_linked', summary: `Added ${sourceIds.length} source${sourceIds.length === 1 ? '' : 's'} to the investigation` })
}

export async function unlinkSource(investigationId: string, sourceId: string) {
  // Removes only the link. The repository source, and every other investigation's use of it, are untouched.
  must(await supabase.from('investigation_sources').delete().eq('investigation_id', investigationId).eq('source_id', sourceId), 'remove the source')
  await logActivity({ investigation_id: investigationId, type: 'source_unlinked', summary: 'Removed a source from the investigation' })
}

export async function setLinkNote(investigationId: string, sourceId: string, note: string) {
  must(await supabase.from('investigation_sources').update({ relevance_note: nul(note) }).eq('investigation_id', investigationId).eq('source_id', sourceId), 'save the note')
}

/** Everything one source is used for: its investigations, and the questions and findings that rely on it. */
export async function sourceUsage(sourceId: string) {
  const [links, qs, fs] = await Promise.all([
    supabase.from('investigation_sources').select('*').eq('source_id', sourceId),
    supabase.from('question_sources').select('question_id').eq('source_id', sourceId),
    supabase.from('finding_sources').select('finding_id, excerpt').eq('source_id', sourceId),
  ])
  const linkRows = (must(links, 'load usage') ?? []) as InvestigationSource[]
  const qids = (must(qs, 'load usage') ?? []).map(r => r.question_id)
  const fRows = (must(fs, 'load usage') ?? []) as { finding_id: string; excerpt: string | null }[]
  const [invs, questions, findings] = await Promise.all([
    linkRows.length ? supabase.from('investigations').select('id, title, status').in('id', linkRows.map(l => l.investigation_id)) : { data: [], error: null },
    qids.length ? supabase.from('research_questions').select('id, investigation_id, question, status').in('id', qids) : { data: [], error: null },
    fRows.length ? supabase.from('findings').select('id, investigation_id, title, kind').in('id', fRows.map(f => f.finding_id)) : { data: [], error: null },
  ])
  return {
    links: linkRows,
    investigations: (must(invs, 'load usage') ?? []) as { id: string; title: string; status: string }[],
    questions: (must(questions, 'load usage') ?? []) as { id: string; investigation_id: string; question: string; status: string }[],
    findings: ((must(findings, 'load usage') ?? []) as { id: string; investigation_id: string; title: string; kind: string }[]).map(f => ({ ...f, excerpt: fRows.find(r => r.finding_id === f.id)?.excerpt ?? null })),
  }
}

/* ---------- relations between sources ---------- */

export async function listRelations(sourceId: string): Promise<Relation[]> {
  return (must(await supabase.from('source_relations').select('*').or(`source_id.eq.${sourceId},related_id.eq.${sourceId}`).neq('status', 'dismissed').order('created_at', { ascending: false }), 'load related sources') ?? []) as Relation[]
}

export async function addRelation(userId: string, r: { source_id: string; related_id: string; relation: string; note?: string | null; origin?: 'researcher' | 'ai_suggested' }) {
  const origin = r.origin ?? 'researcher'
  must(
    await supabase.from('source_relations').upsert(
      { source_id: r.source_id, related_id: r.related_id, relation: r.relation, note: nul(r.note), origin, status: origin === 'ai_suggested' ? 'suggested' : 'confirmed', created_by: userId },
      { onConflict: 'source_id,related_id,relation', ignoreDuplicates: true },
    ),
    'save the relationship',
  )
}

export async function setRelationStatus(id: string, status: 'confirmed' | 'dismissed') {
  must(await supabase.from('source_relations').update({ status }).eq('id', id), 'save the relationship')
}

export async function deleteRelation(id: string) {
  must(await supabase.from('source_relations').delete().eq('id', id), 'remove the relationship')
}

/** An existing source with the same web address, so the same material is not added twice. */
export async function findByUrl(url: string): Promise<{ id: string; title: string } | null> {
  const u = url.trim()
  if (!u) return null
  const rows = (must(await supabase.from('sources').select('id, title').eq('url', u).limit(1), 'check the address') ?? []) as { id: string; title: string }[]
  return rows[0] ?? null
}
