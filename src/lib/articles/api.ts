import { logActivity, must, supabase } from '../research/db'
import { cleanTags, likeTerm } from '../research/types'
import { docToText, wordCount, type DocNode, type Ref } from '../notes/doc'

import { notify } from '../team/notifications'

import { fingerprint, storyToText, type Design, type Page } from '../story/model'

import { canMove, type ArticleStatus, type ClaimStatus, type ReviewRow } from './workflow'

export type Article = {
  id: string
  title: string
  subtitle: string | null
  status: ArticleStatus
  investigation_id: string | null
  audience: string | null
  summary: string | null
  content: DocNode | null
  format: 'document' | 'story'
  pages: Page[] | null
  design: Design | null
  body: string
  tags: string[]
  word_target: number | null
  archived: boolean
  published_at: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export type ArticleFilters = { q?: string; status?: string; investigationId?: string | 'none'; archived?: boolean; mine?: string; sort?: 'updated' | 'created' | 'title' }
const SORTS = { updated: ['updated_at', false], created: ['created_at', false], title: ['title', true] } as const

export async function listArticles(f: ArticleFilters = {}): Promise<Article[]> {
  let q = supabase.from('articles').select('*').eq('archived', !!f.archived)
  if (f.status) q = q.eq('status', f.status)
  if (f.investigationId === 'none') q = q.is('investigation_id', null)
  else if (f.investigationId) q = q.eq('investigation_id', f.investigationId)
  if (f.mine) q = q.eq('created_by', f.mine)
  const term = f.q ? likeTerm(f.q) : ''
  if (term) q = q.or(`title.ilike.%${term}%,subtitle.ilike.%${term}%,body.ilike.%${term}%`)
  const [col, asc] = SORTS[f.sort ?? 'updated']
  return (must(await q.order(col, { ascending: asc }).limit(300), 'load the articles') ?? []) as Article[]
}

export async function getArticle(id: string): Promise<Article | null> {
  return must(await supabase.from('articles').select('*').eq('id', id).maybeSingle(), 'load the article') as Article | null
}

export type ArticleDraft = { title: string; subtitle: string; summary: string; audience: string; content: DocNode; tags: string[]; investigation_id: string | null; word_target: number | null; format?: 'document' | 'story'; pages?: Page[] | null; design?: Design | null }
const nul = (s: string) => (s.trim() ? s.trim() : null)
const fields = (d: ArticleDraft) => ({
  title: d.title.trim(), subtitle: nul(d.subtitle), summary: nul(d.summary), audience: nul(d.audience), content: d.content,
  body: (d.format === 'story' ? storyToText(d.pages) : docToText(d.content)).slice(0, 300000),
  ...(d.format === 'story' ? { format: 'story' as const, pages: d.pages ?? [], design: d.design ?? null } : {}),
  tags: cleanTags(d.tags), investigation_id: d.investigation_id, word_target: d.word_target && d.word_target >= 50 ? Math.round(d.word_target) : null,
})

export async function createArticle(d: ArticleDraft): Promise<Article> {
  const row = must(await supabase.from('articles').insert(fields(d)).select('*').single(), 'save the article') as Article
  await logActivity({ investigation_id: d.investigation_id, type: 'article_created', summary: `Started the article “${(d.title || 'Untitled').slice(0, 100)}”` })
  return row
}

export class ArticleConflict extends Error {
  constructor() { super('Someone else changed this article while you were editing it.') }
}

export async function saveArticle(id: string, d: ArticleDraft, expect?: string): Promise<Article> {
  let q = supabase.from('articles').update(fields(d)).eq('id', id)
  if (expect) q = q.eq('updated_at', expect)
  const rows = must(await q.select('*'), 'save the article') as Article[] | null
  if (!rows || !rows.length) { if (expect) throw new ArticleConflict(); throw new Error('The article could not be saved. It may have been deleted.') }
  return rows[0]
}

export async function archiveArticle(id: string, archived: boolean) {
  must(await supabase.from('articles').update({ archived }).eq('id', id), 'save')
}
export async function deleteArticle(id: string) {
  must(await supabase.from('articles').delete().eq('id', id), 'delete the article')
}

export async function articleTags(): Promise<[string, number][]> {
  const rows = must(await supabase.from('articles').select('tags').limit(2000), 'load tags') ?? []
  const m = new Map<string, number>()
  for (const r of rows) for (const t of (r.tags ?? []) as string[]) m.set(t, (m.get(t) ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

/* ---------- versions ---------- */

export type Version = { pages?: Page[] | null; design?: Design | null; id: string; article_id: string; reason: 'manual' | 'status' | 'before_claude' | 'before_restore' | 'review'; label: string | null; status: string | null; title: string; content: DocNode | null; body: string; words: number; created_by: string; created_at: string }

export async function listVersions(articleId: string): Promise<Version[]> {
  return (must(await supabase.from('article_versions').select('*').eq('article_id', articleId).order('created_at', { ascending: false }).limit(200), 'load the versions') ?? []) as Version[]
}

/** Freezes the article as it stands in the database now (not a stale copy from the screen). */
export async function snapshot(articleId: string, reason: Version['reason'], label?: string): Promise<Version> {
  const a = await getArticle(articleId)
  if (!a) throw new Error('The article could not be found.')
  return must(await supabase.from('article_versions').insert({ article_id: a.id, reason, label: label?.trim() || null, status: a.status, title: a.title, content: a.content, body: a.body, words: wordCount(a.body), ...(a.format === 'story' ? { pages: a.pages, design: a.design } : {}) }).select('*').single(), 'save the version') as Version
}

export async function restoreVersion(articleId: string, v: Version): Promise<Article> {
  await snapshot(articleId, 'before_restore', 'Before restoring an earlier version')
  const rows = must(await supabase.from('articles').update({ title: v.title, content: v.content, body: v.body, ...(v.pages ? { pages: v.pages, design: v.design } : {}) }).eq('id', articleId).select('*'), 'restore the version') as Article[]
  if (!rows.length) throw new Error('The article could not be restored.')
  await logActivity({ investigation_id: rows[0].investigation_id, type: 'article_restored', summary: `Restored an earlier version of “${v.title.slice(0, 100)}”` })
  return rows[0]
}

/* ---------- workflow ---------- */

export async function moveStatus(a: Article, to: ArticleStatus): Promise<Article> {
  if (!canMove(a.status, to)) throw new Error('That change is not allowed from here.')
  await snapshot(a.id, 'status', `Moved to ${to}`)
  const rows = must(await supabase.from('articles').update({ status: to }).eq('id', a.id).select('*'), 'change the status') as Article[]
  await logActivity({ investigation_id: a.investigation_id, type: 'article_status', summary: `“${a.title.slice(0, 80)}” moved to ${to}` })
  return rows[0]
}

export async function listReviews(articleId: string): Promise<(ReviewRow & { body: string | null })[]> {
  return (must(await supabase.from('article_reviews').select('*').eq('article_id', articleId).order('created_at', { ascending: false }), 'load reviews') ?? []) as (ReviewRow & { body: string | null })[]
}

/** Freezes the text, asks a named person to review exactly that text, and moves the article to review. */
export async function requestReview(a: Article, reviewerId: string, note: string): Promise<Article> {
  if (a.status !== 'drafting' && a.status !== 'revision') throw new Error('Only a draft can be sent for review.')
  if (reviewerId === a.created_by) throw new Error('Choose someone other than the author to review it.')
  if (!a.body.trim()) throw new Error('There is nothing to review yet.')
  const v = await snapshot(a.id, 'review', 'Sent for review')
  must(await supabase.from('article_reviews').insert({ article_id: a.id, version_id: v.id, decision: 'requested', reviewer: reviewerId, body: note.trim() || null }), 'request the review')
  const rows = must(await supabase.from('articles').update({ status: 'review' }).eq('id', a.id).select('*'), 'change the status') as Article[]
  await logActivity({ investigation_id: a.investigation_id, type: 'article_review_requested', summary: `Review requested for “${a.title.slice(0, 80)}”` })
  await notify([reviewerId], { kind: 'review_requested', title: `Review requested: ${a.title || 'Untitled article'}`, body: note.trim() || null, link: `/team/studio/${a.id}`, entity_kind: 'article', entity_id: a.id })
  return rows[0]
}

/**
 * The reviewer's answer applies to the text that was sent for review. If the author has edited it since, the answer is
 * refused: the reviewer would be approving text they have not seen.
 */
export async function respondToReview(a: Article, userId: string, decision: 'approved' | 'changes_requested', body: string): Promise<Article> {
  if (a.status !== 'review') throw new Error('This article is not waiting for a review.')
  if (userId === a.created_by) throw new Error('The author cannot review their own article.')
  const reviews = await listReviews(a.id)
  const req = reviews.find(r => r.decision === 'requested')
  if (!req || !req.version_id) throw new Error('No review was requested.')
  if (req.reviewer && req.reviewer !== userId) throw new Error('This review was requested from someone else.')
  const v = (must(await supabase.from('article_versions').select('body, pages, design').eq('id', req.version_id).maybeSingle(), 'load the version') as { body: string; pages?: unknown; design?: unknown } | null)
  if (!v || fingerprint(v) !== fingerprint(a)) throw new Error('The text has changed since the review was requested. Ask for a new review.')
  if (decision === 'changes_requested' && !body.trim()) throw new Error('Say what needs to change.')
  must(await supabase.from('article_reviews').insert({ article_id: a.id, version_id: req.version_id, decision, reviewer: userId, body: body.trim() || null }), 'save the review')
  const rows = must(await supabase.from('articles').update({ status: decision === 'approved' ? 'approved' : 'revision' }).eq('id', a.id).select('*'), 'change the status') as Article[]
  await logActivity({ investigation_id: a.investigation_id, type: 'article_review', summary: `“${a.title.slice(0, 80)}” ${decision === 'approved' ? 'approved' : 'needs changes'}` })
  await notify([a.created_by], { kind: 'review_answered', title: `${decision === 'approved' ? 'Approved' : 'Changes requested'}: ${a.title || 'Untitled article'}`, body: body.trim() || null, link: `/team/studio/${a.id}`, entity_kind: 'article', entity_id: a.id })
  return rows[0]
}

export async function publishArticle(a: Article): Promise<Article> {
  if (a.status !== 'approved') throw new Error('Only an approved article can be published.')
  await snapshot(a.id, 'status', 'Published')
  const rows = must(await supabase.from('articles').update({ status: 'published', published_at: new Date().toISOString() }).eq('id', a.id).select('*'), 'publish') as Article[]
  await logActivity({ investigation_id: a.investigation_id, type: 'article_published', summary: `Published “${a.title.slice(0, 100)}”` })
  return rows[0]
}

/* ---------- comments ---------- */

export type Comment = { id: string; article_id: string; parent_id: string | null; body: string; quote: string | null; resolved: boolean; resolved_by: string | null; created_by: string; created_at: string }

export async function listComments(articleId: string): Promise<Comment[]> {
  return (must(await supabase.from('article_comments').select('*').eq('article_id', articleId).order('created_at'), 'load comments') ?? []) as Comment[]
}
export async function addComment(articleId: string, c: { body: string; quote?: string | null; parent_id?: string | null }) {
  if (!c.body.trim()) throw new Error('Write a comment first.')
  must(await supabase.from('article_comments').insert({ article_id: articleId, body: c.body.trim(), quote: c.quote?.trim().slice(0, 1000) || null, parent_id: c.parent_id ?? null }), 'save the comment')
  // tell the author and everyone already in the conversation
  try {
    const a = await getArticle(articleId)
    const prior = await listComments(articleId)
    if (a) await notify([a.created_by, ...prior.map(p => p.created_by)], { kind: 'article_comment', title: `New comment on ${a.title || 'an article'}`, body: c.body.trim().slice(0, 200), link: `/team/studio/${articleId}`, entity_kind: 'article', entity_id: articleId })
  } catch { /* best-effort */ }
}
export async function resolveComment(id: string, resolved: boolean, userId: string) {
  must(await supabase.from('article_comments').update({ resolved, resolved_by: resolved ? userId : null }).eq('id', id), 'save')
}
export async function deleteComment(id: string) {
  must(await supabase.from('article_comments').delete().eq('id', id), 'delete the comment')
}

/* ---------- claims ---------- */

export type Claim = { id: string; article_id: string; text: string; status: ClaimStatus; note: string | null; refs: Ref[]; origin: 'researcher' | 'ai_suggested'; reviewed: boolean; created_by: string; created_at: string; updated_at: string }

export async function listClaims(articleId: string): Promise<Claim[]> {
  return (must(await supabase.from('article_claims').select('*').eq('article_id', articleId).order('created_at'), 'load claims') ?? []) as Claim[]
}
export async function addClaim(articleId: string, text: string, origin: 'researcher' | 'ai_suggested' = 'researcher') {
  if (!text.trim()) throw new Error('Write the claim first.')
  must(await supabase.from('article_claims').insert({ article_id: articleId, text: text.trim().slice(0, 2000), origin, reviewed: origin === 'researcher' }), 'save the claim')
}
export async function updateClaim(id: string, p: Partial<Pick<Claim, 'text' | 'status' | 'note' | 'refs' | 'reviewed'>>) {
  must(await supabase.from('article_claims').update(p).eq('id', id), 'save the claim')
}
export async function deleteClaim(id: string) {
  must(await supabase.from('article_claims').delete().eq('id', id), 'delete the claim')
}
