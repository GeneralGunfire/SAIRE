// Shared, framework-free types and helpers for the saire-assistant edge function and its tests.
// Nothing here touches Deno, the network or the database, so it can be unit-tested with vitest.

export type SourceCtx = {
  id: string
  title: string
  source_type: string
  publisher: string | null
  author: string | null
  url: string | null
  published_at: string | null
  verification_status: string
  verification_notes: string | null
  limitations: string | null
  notes: string | null
  description: string | null
  text: string | null // extracted text, if any
  linkNote?: string | null // how the investigation uses it
}

export type QuestionCtx = { id: string; question: string; status: string; notes: string | null; sourceIds: string[]; findingCount: number }
export type FindingCtx = {
  id: string
  title: string
  kind: string
  confidence: string | null
  description: string | null
  support: string | null
  origin: string
  reviewed: boolean
  questionId: string | null
  sources: { id: string; excerpt: string | null }[]
}
export type NoteCtx = { id: string; kind: string; title: string | null; body: string; origin: string }

export type InvestigationCtx = {
  id: string
  title: string
  status: string
  research_question: string | null
  summary: string | null
  background: string | null
  objectives: string | null
  scope: string | null
  location: string | null
  category: string | null
}

export type ContextBundle = {
  investigation?: InvestigationCtx
  questions: QuestionCtx[]
  sources: SourceCtx[]
  findings: FindingCtx[]
  notes: NoteCtx[]
  document?: { title: string; body: string } | null
  selection?: string | null
}

export type Citation = { marker: string; kind: 'source' | 'finding' | 'note' | 'question'; id: string | null; label: string }
export type QuoteCheck = { marker: string; quote: string; found: boolean }
export type ContextUsed = { marker: string; kind: 'source' | 'finding' | 'note' | 'question' | 'investigation'; id: string; label: string; chars: number; truncated: boolean; hasText?: boolean }

export const SOURCE_TYPES = ['web_article', 'news_report', 'website', 'pdf', 'report', 'document', 'public_record', 'research_paper', 'image', 'dataset', 'spreadsheet', 'transcript', 'note', 'other']
export const RELATIONS = ['similar_topic', 'same_organisation', 'same_entity', 'related_event', 'similar_claims', 'shared_dataset', 'may_contradict', 'cites']
/** Kinds Claude may suggest. `verified_fact` is deliberately absent: only a researcher can verify. */
export const SUGGESTABLE_KINDS = ['allegation', 'observation', 'source_claim', 'interpretation', 'hypothesis', 'unresolved']

export const clip = (s: string | null | undefined, n: number) => {
  const t = (s ?? '').trim()
  return t.length > n ? t.slice(0, n) : t
}
