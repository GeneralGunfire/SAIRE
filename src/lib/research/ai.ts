import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'

import { must, supabase } from './db'
import type { Citation, Conversation, ContextUsed, Discovered, Message, QuoteCheck } from './types'

/**
 * Client for the saire-assistant edge function. The Anthropic key lives only in that function; the browser never
 * sees it, and the function reads research material with the caller's own login, so Claude is only ever given what
 * the signed-in team member could already read.
 */

export type Capabilities = { configured: boolean; externalSearch: boolean; model?: string; enabled?: boolean }

export class AssistantError extends Error {
  constructor(message: string, readonly kind: 'not_deployed' | 'not_configured' | 'busy' | 'failed' = 'failed') {
    super(message)
  }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('saire-assistant', { body })
  if (error) {
    if (error instanceof FunctionsFetchError) throw new AssistantError('The assistant could not be reached. It may not be deployed yet.', 'not_deployed')
    if (error instanceof FunctionsHttpError) {
      const status = error.context?.status
      let message = ''
      try {
        message = ((await error.context.json()) as { error?: string }).error ?? ''
      } catch {
        /* no body */
      }
      if (status === 404 && !message) throw new AssistantError('The assistant is not deployed yet (function saire-assistant was not found).', 'not_deployed')
      if (status === 503) throw new AssistantError(message || 'The assistant is not set up yet.', 'not_configured')
      if (status === 429) throw new AssistantError(message || 'Claude is busy right now. Please try again.', 'busy')
      throw new AssistantError(message || 'The assistant ran into a problem. Please try again.')
    }
    throw new AssistantError('The assistant ran into a problem. Please try again.')
  }
  return data as T
}

export const capabilities = () => call<Capabilities>({ mode: 'capabilities' })

export type PageDetails =
  | { kind: 'page'; finalUrl: string; title: string | null; publisher: string | null; author: string | null; publishedAt: string | null; description: string | null; text: string; truncated: boolean }
  | { kind: 'pdf'; title: string; note: string }
  | { kind: 'other'; note: string }

export const fetchUrl = (url: string) => call<PageDetails>({ mode: 'fetch_url', url })

export type ChatScope = { investigationId?: string; sourceIds?: string[]; documentId?: string; selection?: string; allowExternal?: boolean }
export type ChatReply = { content: string; citations: Citation[]; quoteChecks: QuoteCheck[]; discovered: Discovered[]; contextUsed: ContextUsed[]; externalSearch: boolean }

export const chat = (messages: { role: 'user' | 'assistant'; content: string }[], scope: ChatScope) => call<ChatReply>({ mode: 'chat', messages, ...scope })

export type DataCalculation = { id: string; spec: { kind: string; [k: string]: unknown }; columns: { name: string; type: string }[]; rows: Record<string, string | number | boolean | null>[]; notes: string[]; warnings: string[]; extra?: Record<string, unknown> }
export type DataReply = { content: string; calculations: DataCalculation[]; citedCalculations: string[]; unknownCitations: string[]; untracedFigures: string[]; stepsFailedAt: number | null }

/** Ask Claude about one dataset. Every number it states comes from a calculation the function ran on the real rows. */
export const dataChat = (datasetId: string, messages: { role: 'user' | 'assistant'; content: string }[]) => call<DataReply>({ mode: 'data_chat', datasetId, messages })

export type ClaimVerdict = { id: string; verdict: 'supported' | 'partly' | 'not_found' | 'contradicted'; explanation: string; sources: { id: string; label: string }[]; quote: string; quoteFound: boolean | null }
/** Asks Claude what the linked sources say about each claim. It reports; a person decides each claim's status. */
export const checkClaims = (claims: { id: string; text: string }[], scope: { investigationId?: string; sourceIds?: string[] }) => call<{ items: ClaimVerdict[]; checkedAgainst: number }>({ mode: 'claim_check', claims, ...scope })

export type SuggestedQuestion = { question: string }
export type SuggestedFinding = { title: string; description: string; kind: string; sources: { id: string; label: string }[]; excerpt: string }
export type SuggestedLead = { title: string; body: string }
export type SuggestedMeta = { tags: string[]; summary: string; category: string; source_type: string | null }

export const extractSuggestions = <K extends 'questions' | 'findings' | 'leads'>(kind: K, text: string, scope: ChatScope) =>
  call<{ items: (K extends 'questions' ? SuggestedQuestion : K extends 'findings' ? SuggestedFinding : SuggestedLead)[] }>({ mode: 'extract', kind, text, ...scope })

/** The factual claims an article text makes, for the researcher to review and check. */
export const suggestClaims = (text: string, scope: ChatScope = {}) => call<{ items: { text: string }[] }>({ mode: 'extract', kind: 'claims', text, ...scope })

export const suggestMeta = (sourceId: string) => call<SuggestedMeta>({ mode: 'extract', kind: 'tags_summary', sourceIds: [sourceId], text: '' })

export type RelationSuggestion = { related_id: string; title: string; relation: string; note: string }
export const suggestRelations = (sourceId: string) => call<{ items: RelationSuggestion[]; note?: string }>({ mode: 'relate', sourceId })

/* ---------- saved conversations ---------- */

export async function listConversations(scope: { investigationId?: string; sourceId?: string }): Promise<Conversation[]> {
  let q = supabase.from('ai_conversations').select('*').order('updated_at', { ascending: false }).limit(60)
  if (scope.investigationId) q = q.eq('investigation_id', scope.investigationId)
  else if (scope.sourceId) q = q.eq('source_id', scope.sourceId)
  else q = q.is('investigation_id', null).is('source_id', null)
  return (must(await q, 'load conversations') ?? []) as Conversation[]
}

export async function createConversation(scope: { investigationId?: string; sourceId?: string }, title: string, sourceIds?: string[]): Promise<Conversation> {
  return must(
    await supabase
      .from('ai_conversations')
      .insert({ investigation_id: scope.investigationId ?? null, source_id: scope.sourceId ?? null, title: title.slice(0, 120) || 'New conversation', context: sourceIds ? { sourceIds } : {} })
      .select('*')
      .single(),
    'start the conversation',
  ) as Conversation
}

export async function listMessages(conversationId: string): Promise<Message[]> {
  return (must(await supabase.from('ai_messages').select('*').eq('conversation_id', conversationId).order('created_at'), 'load the conversation') ?? []) as Message[]
}

export async function saveMessage(
  conversationId: string,
  m: { role: 'user' | 'assistant'; content: string; citations?: Citation[]; quoteChecks?: QuoteCheck[]; discovered?: Discovered[]; contextUsed?: ContextUsed[] },
): Promise<Message> {
  const row = must(
    await supabase
      .from('ai_messages')
      .insert({ conversation_id: conversationId, role: m.role, content: m.content, citations: m.citations ?? [], quote_checks: m.quoteChecks ?? [], discovered: m.discovered ?? [], context_used: m.contextUsed ?? [] })
      .select('*')
      .single(),
    'save the message',
  ) as Message
  await supabase.from('ai_conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversationId)
  return row
}

export async function renameConversation(id: string, title: string) {
  must(await supabase.from('ai_conversations').update({ title: title.trim().slice(0, 120) || 'Conversation' }).eq('id', id), 'rename the conversation')
}

export async function deleteConversation(id: string) {
  must(await supabase.from('ai_conversations').delete().eq('id', id), 'delete the conversation')
}

/** A short title from the first question. */
export const titleFrom = (q: string) => {
  const t = q.replace(/\s+/g, ' ').trim()
  return t.length > 60 ? `${t.slice(0, 57)}…` : t
}

export const SUGGESTED_PROMPTS = [
  'Summarise what we know so far.',
  'What are the biggest gaps in this investigation?',
  'Compare the sources we have collected.',
  'Create a timeline from our research.',
  'Which of our research questions remain unanswered?',
  'What claims currently lack sufficient supporting evidence?',
  'Where do our sources agree, and where do they contradict each other?',
  'Suggest new research questions we have not asked yet.',
]

export const SOURCE_PROMPTS = [
  'Summarise the key findings of this material.',
  'Extract every date mentioned, with what happened on each.',
  'Compare the conclusions of these sources.',
  'Identify conflicting claims across these sources.',
  'What are the main themes across these documents?',
  'What research questions could these materials help answer?',
]
