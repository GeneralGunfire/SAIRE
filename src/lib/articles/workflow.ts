import { wordCount } from '../notes/doc'
import { fingerprint } from '../story/model'

export const STATUSES = [
  { value: 'idea', label: 'Idea', hint: 'A topic worth pursuing' },
  { value: 'outline', label: 'Outline', hint: 'The argument and structure are being worked out' },
  { value: 'drafting', label: 'Drafting', hint: 'Being written' },
  { value: 'review', label: 'In review', hint: 'Waiting for a reviewer’s decision' },
  { value: 'revision', label: 'Needs changes', hint: 'A reviewer asked for changes' },
  { value: 'approved', label: 'Approved', hint: 'A reviewer approved this exact text' },
  { value: 'published', label: 'Published', hint: 'Final' },
] as const
export type ArticleStatus = (typeof STATUSES)[number]['value']
export const statusLabel = (s: string) => STATUSES.find(x => x.value === s)?.label ?? s

/** Where an article may go next. Review, approval and publication are reached only through their own actions. */
export const NEXT: Record<ArticleStatus, ArticleStatus[]> = {
  idea: ['outline', 'drafting'],
  outline: ['drafting', 'idea'],
  drafting: ['review', 'outline'],
  review: ['drafting'], // the reviewer's decision moves it to approved or revision
  revision: ['review', 'drafting'],
  approved: ['revision'], // publishing is its own action, with a checklist
  published: ['revision'],
}
export const canMove = (from: ArticleStatus, to: ArticleStatus) => NEXT[from]?.includes(to) ?? false

export type ClaimStatus = 'unchecked' | 'supported' | 'partly' | 'unsupported' | 'disputed'
export const CLAIM_STATUSES: { value: ClaimStatus; label: string; hint: string }[] = [
  { value: 'unchecked', label: 'Not checked yet', hint: 'Nobody has checked this against the evidence' },
  { value: 'supported', label: 'Supported', hint: 'The evidence listed backs this claim' },
  { value: 'partly', label: 'Partly supported', hint: 'The evidence backs only part of it' },
  { value: 'unsupported', label: 'Not supported', hint: 'No evidence found for it' },
  { value: 'disputed', label: 'Disputed', hint: 'The evidence conflicts' },
]
export const claimLabel = (s: string) => CLAIM_STATUSES.find(x => x.value === s)?.label ?? s

export type ReviewRow = { id: string; decision: 'requested' | 'approved' | 'changes_requested'; reviewer: string | null; version_id: string | null; created_by: string; created_at: string }
export type VersionRow = { id: string; body: string; created_at: string; pages?: unknown; design?: unknown }

export type Checklist = { ok: boolean; blockers: string[]; warnings: string[] }

/**
 * What must be true before an article is published. Blockers stop publication; warnings are shown and must be
 * acknowledged. Approval counts only for the exact text the reviewer saw: any change afterwards needs a new review.
 */
export function publishChecklist(a: { title: string; summary: string | null; body: string; status: string; pages?: unknown; design?: unknown }, claims: { status: ClaimStatus; refs: unknown[] }[], openComments: number, reviews: ReviewRow[], versions: VersionRow[]): Checklist {
  const blockers: string[] = []
  const warnings: string[] = []
  if (a.status !== 'approved') blockers.push('The article has not been approved by a reviewer.')
  if (!a.title.trim()) blockers.push('It has no title.')
  if (wordCount(a.body) < 1) blockers.push('It has no text.')
  const approvals = reviews.filter(r => r.decision === 'approved').sort((x, y) => y.created_at.localeCompare(x.created_at))
  const last = approvals[0]
  if (a.status === 'approved' && last) {
    const v = versions.find(x => x.id === last.version_id)
    if (!v) blockers.push('The approved version could not be found, so approval cannot be confirmed.')
    else if (fingerprint(v) !== fingerprint(a)) blockers.push('The text or layout has changed since it was approved. It needs a new review.')
  }
  const bad = claims.filter(c => c.status === 'unsupported' || c.status === 'disputed').length
  if (bad) blockers.push(`${bad} claim${bad === 1 ? ' is' : 's are'} marked not supported or disputed.`)
  const unchecked = claims.filter(c => c.status === 'unchecked').length
  if (unchecked) warnings.push(`${unchecked} claim${unchecked === 1 ? ' has' : 's have'} not been checked.`)
  const partly = claims.filter(c => c.status === 'partly').length
  if (partly) warnings.push(`${partly} claim${partly === 1 ? ' is' : 's are'} only partly supported.`)
  const bare = claims.filter(c => c.status === 'supported' && c.refs.length === 0).length
  if (bare) warnings.push(`${bare} claim${bare === 1 ? ' is' : 's are'} marked supported but list no evidence.`)
  if (!claims.length) warnings.push('No factual claims have been listed, so none have been checked.')
  if (openComments) warnings.push(`${openComments} comment${openComments === 1 ? ' is' : 's are'} still unresolved.`)
  if (!a.summary?.trim()) warnings.push('It has no summary.')
  return { ok: blockers.length === 0, blockers, warnings }
}
