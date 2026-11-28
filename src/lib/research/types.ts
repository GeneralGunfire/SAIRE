// Types, vocabularies and labels for Investigations and the Research Repository. Plain words first.

export type Opt<T extends string = string> = { value: T; label: string; hint?: string }

/* ---------- investigations ---------- */

export const INVESTIGATION_STATUSES = [
  { value: 'proposed', label: 'Proposed', hint: 'An idea or a question not yet started' },
  { value: 'active', label: 'Active', hint: 'Work is under way' },
  { value: 'researching', label: 'Researching', hint: 'Gathering sources and evidence' },
  { value: 'analysis', label: 'Analysis', hint: 'Weighing and interpreting what has been gathered' },
  { value: 'writing', label: 'Writing', hint: 'Drafting the article or report' },
  { value: 'review', label: 'Review', hint: 'Being checked before publication' },
  { value: 'completed', label: 'Completed', hint: 'Work finished. This does not mean every claim is verified' },
  { value: 'archived', label: 'Archived', hint: 'Kept for the record' },
] as const satisfies readonly Opt[]
export type InvestigationStatus = (typeof INVESTIGATION_STATUSES)[number]['value']

/** Values the database may still hold before migration 004 maps them. */
const LEGACY_STATUS: Record<string, InvestigationStatus> = { draft: 'proposed', paused: 'active', complete: 'completed' }
export const normaliseStatus = (s: string): InvestigationStatus => (LEGACY_STATUS[s] ?? (s as InvestigationStatus))
export const statusLabel = (s: string) => INVESTIGATION_STATUSES.find(x => x.value === normaliseStatus(s))?.label ?? s
export const isClosed = (s: string) => ['completed', 'archived'].includes(normaliseStatus(s))

export const CATEGORIES = [
  { value: 'investigative_story', label: 'Investigative story' },
  { value: 'research_project', label: 'Research project' },
  { value: 'public_interest', label: 'Public-interest investigation' },
  { value: 'event_or_issue', label: 'Event or issue' },
  { value: 'research_question', label: 'Research question' },
  { value: 'long_term', label: 'Long-running project' },
] as const satisfies readonly Opt[]
export const categoryLabel = (c: string | null) => CATEGORIES.find(x => x.value === c)?.label ?? null

export const PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
] as const satisfies readonly Opt[]

export type Investigation = {
  id: string
  title: string
  summary: string | null
  objectives: string | null
  research_question: string | null
  background: string | null
  scope: string | null
  location: string | null
  category: string | null
  priority: string
  tags: string[]
  target_date: string | null
  status: string
  created_by: string
  created_at: string
  updated_at: string
}

export type Member = { investigation_id: string; user_id: string; role: 'lead' | 'member'; added_at: string }
export type Person = { id: string; display_name: string | null; username: string | null }

/* ---------- research questions ---------- */

export const QUESTION_STATUSES = [
  { value: 'unanswered', label: 'Unanswered' },
  { value: 'researching', label: 'Researching' },
  { value: 'answered', label: 'Answered' },
  { value: 'unresolved', label: 'Unresolved' },
] as const satisfies readonly Opt[]
export type QuestionStatus = (typeof QUESTION_STATUSES)[number]['value']

export type Question = {
  id: string
  investigation_id: string
  question: string
  status: QuestionStatus
  notes: string | null
  origin: 'researcher' | 'ai_suggested'
  created_by: string
  created_at: string
  updated_at: string
}

/* ---------- findings ---------- */

export const FINDING_KINDS = [
  { value: 'allegation', label: 'Allegation', hint: 'Claimed by someone, not established' },
  { value: 'observation', label: 'Observation', hint: 'Something the researcher saw or noticed' },
  { value: 'source_claim', label: 'Source claim', hint: 'What a source states; the source may be wrong' },
  { value: 'verified_fact', label: 'Verified fact', hint: 'Checked against reliable evidence by a researcher' },
  { value: 'interpretation', label: 'Interpretation', hint: 'A reading of the evidence' },
  { value: 'hypothesis', label: 'Hypothesis', hint: 'A possible explanation still to be tested' },
  { value: 'unresolved', label: 'Unresolved question', hint: 'Something the evidence does not settle' },
] as const satisfies readonly Opt[]
export type FindingKind = (typeof FINDING_KINDS)[number]['value']
export const findingKindLabel = (k: string) => FINDING_KINDS.find(x => x.value === k)?.label ?? k

export const CONFIDENCES = [
  { value: 'low', label: 'Low confidence' },
  { value: 'medium', label: 'Medium confidence' },
  { value: 'high', label: 'High confidence' },
] as const satisfies readonly Opt[]

export type Finding = {
  id: string
  investigation_id: string
  title: string
  description: string | null
  support: string | null
  kind: FindingKind
  confidence: 'low' | 'medium' | 'high' | null
  notes: string | null
  question_id: string | null
  origin: 'researcher' | 'ai_suggested'
  reviewed: boolean
  created_by: string
  updated_by: string | null
  created_at: string
  updated_at: string
}
export type FindingSource = { finding_id: string; source_id: string; excerpt: string | null }

/* ---------- notes ---------- */

export const NOTE_KINDS = [
  { value: 'general', label: 'General note' },
  { value: 'analysis', label: 'Analytical observation' },
  { value: 'hypothesis', label: 'Hypothesis' },
  { value: 'interpretation', label: 'Interpretation' },
  { value: 'lead', label: 'Research lead' },
  { value: 'contradiction', label: 'Contradiction' },
  { value: 'question', label: 'Question to follow up' },
  { value: 'meeting', label: 'Meeting or Work Session' },
  { value: 'follow_up', label: 'Follow-up item' },
  { value: 'data', label: 'Data note' },
] as const satisfies readonly Opt[]
export type NoteKind = (typeof NOTE_KINDS)[number]['value']
export const noteKindLabel = (k: string) => NOTE_KINDS.find(x => x.value === k)?.label ?? k

export type Note = {
  id: string
  /** a note may stand alone (null) or belong to one investigation */
  investigation_id: string | null
  kind: NoteKind
  title: string | null
  body: string
  done: boolean
  origin: 'researcher' | 'ai_suggested'
  reviewed: boolean
  /** the rich document (editor JSON). Older notes have none and show their plain body */
  content?: import('../notes/doc').DocNode | null
  tags?: string[]
  pinned?: boolean
  archived?: boolean
  assignee?: string | null
  due_date?: string | null
  created_by: string
  created_at: string
  updated_at: string
}

/* ---------- writing ---------- */

export type Doc = {
  id: string
  investigation_id: string
  title: string
  body: string
  created_by: string
  updated_by: string | null
  created_at: string
  updated_at: string
}

/* ---------- repository sources ---------- */

export const SOURCE_TYPES = [
  { value: 'web_article', label: 'Web article' },
  { value: 'news_report', label: 'News report' },
  { value: 'website', label: 'Website' },
  { value: 'pdf', label: 'PDF' },
  { value: 'report', label: 'Report' },
  { value: 'document', label: 'Document' },
  { value: 'public_record', label: 'Public record' },
  { value: 'research_paper', label: 'Research paper' },
  { value: 'image', label: 'Image' },
  { value: 'dataset', label: 'Dataset' },
  { value: 'spreadsheet', label: 'Spreadsheet' },
  { value: 'transcript', label: 'Transcript' },
  { value: 'note', label: 'Research note' },
  { value: 'other', label: 'Other' },
] as const satisfies readonly Opt[]
export type SourceType = (typeof SOURCE_TYPES)[number]['value']
export const sourceTypeLabel = (t: string) => SOURCE_TYPES.find(x => x.value === t)?.label ?? t
export const DATA_TYPES: readonly string[] = ['dataset', 'spreadsheet']

export const VERIFICATION = [
  { value: 'unreviewed', label: 'Unreviewed', hint: 'Nobody has assessed this source yet' },
  { value: 'reviewed', label: 'Reviewed', hint: 'Looked at; no firm conclusion about reliability' },
  { value: 'verified', label: 'Verified', hint: 'Checked and found reliable for what it is used for. Not every statement in it is therefore true' },
  { value: 'questionable', label: 'Questionable', hint: 'Reliability concerns; see the notes' },
  { value: 'archived', label: 'Archived', hint: 'Kept for the record, hidden from normal browsing' },
] as const satisfies readonly Opt[]
export type Verification = (typeof VERIFICATION)[number]['value']
export const verificationLabel = (v: string) => VERIFICATION.find(x => x.value === v)?.label ?? v

export type ExtractionStatus = 'none' | 'ok' | 'failed' | 'unsupported'

export type Source = {
  id: string
  title: string
  source_type: SourceType
  publisher: string | null
  author: string | null
  url: string | null
  published_at: string | null
  retrieved_at: string | null
  description: string | null
  category: string | null
  tags: string[]
  notes: string | null
  verification_status: Verification
  verification_notes: string | null
  limitations: string | null
  file_path: string | null
  file_name: string | null
  file_mime: string | null
  file_size: number | null
  extracted_text: string | null
  extraction_status: ExtractionStatus
  extraction_note: string | null
  ai_summary: string | null
  created_by: string
  created_at: string
  updated_at: string
}
/** The columns for list views: everything except the (large) extracted text. */
export type SourceRow = Omit<Source, 'extracted_text'> & { has_text?: boolean }

export type InvestigationSource = { investigation_id: string; source_id: string; relevance_note: string | null; added_by: string; added_at: string }

export const RELATIONS = [
  { value: 'similar_topic', label: 'Similar topic' },
  { value: 'same_organisation', label: 'Same organisation' },
  { value: 'same_entity', label: 'Same person or entity' },
  { value: 'related_event', label: 'Related event' },
  { value: 'similar_claims', label: 'Similar claims' },
  { value: 'shared_dataset', label: 'Shared dataset' },
  { value: 'may_contradict', label: 'May contradict' },
  { value: 'cites', label: 'Cites' },
] as const satisfies readonly Opt[]
export const relationLabel = (r: string) => RELATIONS.find(x => x.value === r)?.label ?? r

export type Relation = {
  id: string
  source_id: string
  related_id: string
  relation: string
  note: string | null
  origin: 'researcher' | 'ai_suggested'
  status: 'suggested' | 'confirmed' | 'dismissed'
  created_by: string
  created_at: string
}

/* ---------- Claude ---------- */

export type Citation = { marker: string; kind: 'source' | 'finding' | 'note' | 'question'; id: string | null; label: string }
export type QuoteCheck = { marker: string; quote: string; found: boolean }
export type Discovered = { url: string; title: string }
export type ContextUsed = { marker: string; kind: string; id: string; label: string; chars: number; truncated: boolean; hasText?: boolean }

export type Conversation = {
  id: string
  investigation_id: string | null
  source_id: string | null
  title: string
  context: { sourceIds?: string[] }
  created_by: string
  created_at: string
  updated_at: string
}
export type Message = {
  id: string
  conversation_id: string
  role: 'user' | 'assistant'
  content: string
  citations: Citation[]
  quote_checks: QuoteCheck[]
  discovered: Discovered[]
  context_used: ContextUsed[]
  created_by: string
  created_at: string
}

export type Activity = { id: string; investigation_id: string | null; source_id: string | null; actor_id: string; type: string; summary: string; created_at: string }

/* ---------- shared helpers ---------- */

export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : ''

export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Lower-case, trimmed, de-duplicated tags, at most 30. */
export function cleanTags(input: string[]): string[] {
  return [...new Set(input.map(t => t.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 40)).filter(Boolean))].slice(0, 30)
}

/** Escapes LIKE wildcards and PostgREST filter punctuation in a search term. */
export const likeTerm = (q: string) =>
  q
    .slice(0, 100)
    .replace(/[\\%_]/g, m => `\\${m}`)
    .replace(/[,()*]/g, ' ')
    .trim()
