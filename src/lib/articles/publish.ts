import { logActivity, must, supabase } from '../research/db'
import { docRefs } from '../notes/doc'
import { getSourcesByIds } from '../research/sources'
import { BUCKET } from '../story/assets'
import type { ImageRef } from '../story/model'
import type { ContentType, PublicRef, TimelineEntry } from '../reader/api'

import { getArticle, snapshot, type Article } from './api'

/**
 * The team's side of publication. Publishing writes a deliberate public COPY of an approved article (the reader site reads
 * only that copy), after copying the pictures it uses into the public bucket. Nothing is published by saving, approving,
 * or by anything a tool suggests: an editor calls publishToReaders.
 */

export type Publication = {
  id: string; article_id: string | null; slug: string; state: 'published' | 'retracted' | 'unpublished'; content_type: ContentType; format: 'document' | 'story'
  title: string; byline: string; topics: string[]; investigation_slug: string | null; cover: ImageRef | null; featured: boolean
  updates: { at: string; note: string }[]; retraction_note: string | null; published_at: string; updated_at: string
}
export type PublishMeta = { content_type: ContentType; topics: string[]; byline: string; investigation_slug: string | null; featured: boolean; cover: ImageRef | null; references: PublicRef[]; update_note: string }

const PUBLISHED_BUCKET = 'saire-published'
const COLS = 'id, article_id, slug, state, content_type, format, title, byline, topics, investigation_slug, cover, featured, updates, retraction_note, published_at, updated_at'

export async function publicationFor(articleId: string): Promise<Publication | null> {
  const r = await supabase.from('publications').select(COLS).eq('article_id', articleId).maybeSingle()
  if (r.error) return null // the reader tables are not set up yet
  return r.data as Publication | null
}

/** The sources an article cites, with only the details that may be shown to readers. The editor chooses which to show. */
export async function publicRefsFor(a: Article): Promise<PublicRef[]> {
  const ids = [...new Set(docRefs(a.content).filter(r => r.kind === 'source').map(r => r.id))]
  const rows = await getSourcesByIds(ids)
  return ids.map(id => rows.find(s => s.id === id)).filter((s): s is NonNullable<typeof s> => !!s).map(s => ({ id: s.id, title: s.title, publisher: s.publisher ?? null, url: s.url ?? null, date: s.published_at ?? null }))
}

/** The uploaded pictures a story uses, so they can be copied to the public bucket. */
export function assetPaths(a: Article, cover: ImageRef | null): string[] {
  const out = new Set<string>()
  const add = (r: ImageRef | null | undefined) => { if (r && r.kind === 'asset') out.add(r.ref) }
  for (const p of a.pages ?? []) { add(p.bg.image); for (const e of p.els) if (e.type === 'image') add(e.src) }
  add(cover)
  return [...out]
}

async function copyToPublic(paths: string[]) {
  for (const path of paths) {
    const dl = await supabase.storage.from(BUCKET).download(path)
    if (dl.error || !dl.data) throw new Error('A picture in this story could not be read, so it was not published. Open the story, check its pictures and try again.')
    const up = await supabase.storage.from(PUBLISHED_BUCKET).upload(path, dl.data, { contentType: dl.data.type || 'image/jpeg', upsert: true })
    if (up.error) throw new Error('A picture could not be copied for publication. Run the reader SQL (011) if you have not, then try again.')
  }
}

export async function publishToReaders(a: Article, meta: PublishMeta): Promise<Article> {
  if (a.status !== 'approved') throw new Error('Only an approved article can be published.')
  await snapshot(a.id, 'status', 'Published')
  await copyToPublic(assetPaths(a, meta.cover))
  const r = await supabase.rpc('publish_article', { p_article: a.id, p_meta: { ...meta, update_note: meta.update_note.trim() || null } })
  if (r.error) {
    if (['PGRST202', '42883'].includes(r.error.code)) throw new Error('Publishing is not set up in the database yet. Run supabase/saire/011_readers.sql.')
    throw new Error(r.error.message.length < 200 ? r.error.message : 'The article could not be published.')
  }
  await logActivity({ investigation_id: a.investigation_id, type: 'article_published', summary: `Published “${a.title.slice(0, 100)}” to readers` })
  const fresh = await getArticle(a.id)
  if (!fresh) throw new Error('The article was published, but could not be reloaded.')
  return fresh
}

export async function unpublish(pubId: string, mode: 'unpublish' | 'retract', note = '') {
  const r = await supabase.rpc('unpublish_publication', { p_id: pubId, p_mode: mode, p_note: note || null })
  if (r.error) throw new Error(r.error.message.length < 200 ? r.error.message : 'That could not be done.')
}

/* ---------- the Publishing page ---------- */

export async function listPublications(): Promise<Publication[]> {
  return (must(await supabase.from('publications').select(COLS).order('updated_at', { ascending: false }).limit(300), 'load publications') ?? []) as Publication[]
}
export async function updatePublication(id: string, patch: Partial<Pick<Publication, 'featured' | 'topics' | 'content_type' | 'investigation_slug' | 'byline'>>) {
  must(await supabase.from('publications').update(patch).eq('id', id), 'save')
}

export type TopicRow = { slug: string; name: string; summary: string | null; intro: string | null; image: string | null; position: number }
export async function listTopics(): Promise<TopicRow[]> {
  const r = await supabase.from('topics').select('slug, name, summary, intro, image, position').order('position').order('name')
  if (r.error) return []
  return (r.data ?? []) as TopicRow[]
}
export const slugOf = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60)
export async function saveTopic(t: Omit<TopicRow, 'position'> & { position?: number }, isNew: boolean) {
  const row = { slug: t.slug, name: t.name.trim(), summary: t.summary?.trim() || null, intro: t.intro?.trim() || null, image: t.image || null, ...(t.position != null ? { position: t.position } : {}) }
  if (!row.name) throw new Error('Give the subject a name.')
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(row.slug)) throw new Error('The address can only use lower-case letters, numbers and hyphens.')
  const r = isNew ? await supabase.from('topics').insert(row) : await supabase.from('topics').update(row).eq('slug', row.slug)
  if (r.error) throw new Error(r.error.code === '23505' ? 'A subject with that address already exists.' : 'The subject could not be saved.')
}
export async function deleteTopic(slug: string) { must(await supabase.from('topics').delete().eq('slug', slug), 'delete the subject') }

export type PublicInvRow = { slug: string; title: string; summary: string | null; background: string | null; status: 'ongoing' | 'paused' | 'concluded'; image: string | null; topics: string[]; timeline: TimelineEntry[]; published: boolean; published_at: string | null }
export async function listPublicInvestigations(): Promise<PublicInvRow[]> {
  const r = await supabase.from('public_investigations').select('slug, title, summary, background, status, image, topics, timeline, published, published_at').order('updated_at', { ascending: false })
  if (r.error) return []
  return (r.data ?? []) as PublicInvRow[]
}
export async function savePublicInvestigation(i: PublicInvRow, isNew: boolean) {
  const row = {
    slug: i.slug, title: i.title.trim(), summary: i.summary?.trim() || null, background: i.background?.trim() || null, status: i.status, image: i.image || null, topics: i.topics,
    timeline: i.timeline.filter(t => t.title.trim()).map(t => ({ date: t.date, title: t.title.trim(), note: t.note?.trim() || undefined })),
    published: i.published, published_at: i.published ? i.published_at ?? new Date().toISOString() : i.published_at,
  }
  if (!row.title) throw new Error('Give the investigation a title.')
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(row.slug)) throw new Error('The address can only use lower-case letters, numbers and hyphens.')
  const r = isNew ? await supabase.from('public_investigations').insert(row) : await supabase.from('public_investigations').update(row).eq('slug', row.slug)
  if (r.error) throw new Error(r.error.code === '23505' ? 'An investigation with that address already exists.' : 'The investigation could not be saved.')
}
export async function deletePublicInvestigation(slug: string) { must(await supabase.from('public_investigations').delete().eq('slug', slug), 'delete the investigation') }

export type FeedbackRow = { id: string; publication_id: string | null; kind: string; message: string; contact: string | null; status: 'new' | 'seen' | 'resolved' | 'dismissed'; team_note: string | null; created_at: string; signed_in: boolean }
export async function listFeedback(): Promise<FeedbackRow[]> {
  const r = await supabase.from('reader_feedback').select('id, publication_id, kind, message, contact, status, team_note, created_at, user_id').order('created_at', { ascending: false }).limit(300)
  if (r.error) return []
  return ((r.data ?? []) as (FeedbackRow & { user_id: string | null })[]).map(({ user_id, ...f }) => ({ ...f, signed_in: !!user_id }))
}
export async function updateFeedback(id: string, patch: { status?: FeedbackRow['status']; team_note?: string | null }, userId: string) {
  must(await supabase.from('reader_feedback').update({ ...patch, handled_by: userId, handled_at: new Date().toISOString() }).eq('id', id), 'save')
}

/** Reader accounts switch (administrators). Read and written on its own so a missing column never breaks the other settings. */
export async function getReaderAccounts(): Promise<boolean | null> {
  const r = await supabase.from('workspace_settings').select('reader_accounts').maybeSingle()
  return r.error ? null : ((r.data as { reader_accounts: boolean } | null)?.reader_accounts ?? false)
}
export async function setReaderAccounts(on: boolean, userId: string) {
  must(await supabase.from('workspace_settings').update({ reader_accounts: on, updated_by: userId }).eq('id', true), 'save the setting')
}
