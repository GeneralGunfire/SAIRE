import { supabase } from '@/lib/supabase'
import type { DocNode } from '@/lib/notes/doc'
import type { Design, ImageRef, Page } from '@/lib/story/model'

/**
 * Everything the public reader site reads comes through these functions. They are the database's read-only "reader_*"
 * functions: they return only what has deliberately been published, and nothing else in SAIRE is reachable from here.
 */

export const TYPES = [
  { value: 'investigation', label: 'Investigation' },
  { value: 'article', label: 'Article' },
  { value: 'explainer', label: 'Explainer' },
  { value: 'report', label: 'Report' },
  { value: 'analysis', label: 'Analysis' },
  { value: 'briefing', label: 'Briefing' },
  { value: 'update', label: 'Update' },
  { value: 'editorial', label: 'Editorial' },
  { value: 'special', label: 'Special project' },
] as const
export type ContentType = (typeof TYPES)[number]['value']
export const typeLabel = (t: string) => TYPES.find(x => x.value === t)?.label ?? 'Article'

export type Pub = {
  id: string; slug: string; title: string; subtitle: string | null; summary: string | null; type: ContentType; format: 'document' | 'story'
  byline: string; topics: string[]; tags: string[]; investigation: string | null; cover: ImageRef | null; featured: boolean
  words: number; published_at: string; updated_at: string; size: string | null; updated: boolean
}
export type PubFull = Omit<Pub, 'featured' | 'size' | 'updated'> & {
  state: 'published'; content: DocNode | null; pages: Page[] | null; design: Design | null
  assets: { path: string; width: number | null; height: number | null }[]
  analyses: { id: string; title: string; config: Record<string, unknown>; snapshot: { columns: unknown[]; rows: unknown[] } | null }[]
  refs: PublicRef[]; updates: { at: string; note: string }[]
}
export type Retracted = { state: 'retracted'; slug: string; title: string; note: string | null; published_at: string; updated_at: string }
export type PublicRef = { id: string; title: string | null; publisher: string | null; url: string | null; date: string | null }
export type Topic = { slug: string; name: string; summary: string | null; intro: string | null; image: string | null; count: number }
export type TimelineEntry = { date: string; title: string; note?: string }
export type PublicInvestigation = { slug: string; title: string; summary: string | null; status: 'ongoing' | 'paused' | 'concluded'; image: string | null; topics: string[]; published_at: string | null; updated_at: string; count: number; latest: string | null }
export type PublicInvestigationFull = Omit<PublicInvestigation, 'count' | 'latest'> & { background: string | null; timeline: TimelineEntry[] }
export type SearchHit = { slug: string; rank: number; snippet: string }

/** Raised when the reader functions are not in the database yet (migration 011 has not been run). */
export class ReaderSetupError extends Error {
  constructor() { super('The reader site is not set up in the database yet. An administrator needs to run supabase/saire/011_readers.sql.') }
}

async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const r = await supabase.rpc(name, args)
  if (r.error) {
    if (['PGRST202', '42883', '3F000', 'PGRST106', '42501'].includes(r.error.code)) throw new ReaderSetupError()
    throw new Error('That could not be loaded. Please try again.')
  }
  return r.data as T
}

/* The catalogue is small (titles and summaries, not text), so it is fetched once and shared for a minute. */
let cache: { at: number; value: Promise<Bundle> } | null = null
export type Bundle = { pubs: Pub[]; topics: Topic[]; investigations: PublicInvestigation[] }

export function getBundle(force = false): Promise<Bundle> {
  if (!force && cache && Date.now() - cache.at < 60_000) return cache.value
  const value = Promise.all([rpc<Pub[]>('reader_catalogue'), rpc<Topic[]>('reader_topics'), rpc<PublicInvestigation[]>('reader_investigations')])
    .then(([pubs, topics, investigations]) => ({ pubs: pubs ?? [], topics: topics ?? [], investigations: investigations ?? [] }))
  cache = { at: Date.now(), value }
  value.catch(() => { if (cache?.value === value) cache = null })
  return value
}
export const dropBundle = () => { cache = null }

export const getPublication = (slug: string) => rpc<PubFull | Retracted | null>('reader_publication', { p_slug: slug })
export const getInvestigation = (slug: string) => rpc<PublicInvestigationFull | null>('reader_investigation', { p_slug: slug })
export const searchPublications = (q: string) => rpc<SearchHit[]>('reader_search', { p_q: q })
export const readerConfig = () => rpc<{ accounts: boolean }>('reader_config').catch(() => ({ accounts: false }))

export const FEEDBACK_KINDS = [
  { value: 'correction', label: 'Report an error', hint: 'Something published is wrong, out of date or misleading.' },
  { value: 'factual_concern', label: 'Question a fact', hint: 'You doubt a claim and can point to why.' },
  { value: 'question', label: 'Ask a question', hint: 'About the work or how a finding was reached.' },
  { value: 'suggestion', label: 'Make a suggestion', hint: 'Something that would make this clearer or more useful.' },
  { value: 'topic_request', label: 'Suggest a subject', hint: 'Something you would like SAIRE to examine.' },
  { value: 'other', label: 'Something else', hint: '' },
] as const
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]['value']

export async function sendFeedback(f: { slug: string | null; kind: FeedbackKind; message: string; contact: string; hp: string }) {
  const r = await supabase.rpc('reader_submit_feedback', { p_slug: f.slug, p_kind: f.kind, p_message: f.message, p_contact: f.contact || null, p_hp: f.hp || null })
  if (r.error) {
    if (['PGRST202', '42883', '3F000'].includes(r.error.code)) throw new ReaderSetupError()
    throw new Error(r.error.message && r.error.message.length < 200 ? r.error.message : 'Your message could not be sent. Please try again.')
  }
}

/* ---------- pictures ---------- */

const BASE = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').replace(/\/$/, '')
/** Where a published picture is served from: shipped pictures directly, uploaded ones from the public bucket. */
export function imageUrl(ref: ImageRef | null | undefined): string | null {
  if (!ref) return null
  if (ref.kind === 'stock') return ref.ref.startsWith('/') ? ref.ref : null
  return `${BASE}/storage/v1/object/public/saire-published/${ref.ref.split('/').map(encodeURIComponent).join('/')}`
}

/* ---------- small helpers ---------- */

export const readingMinutes = (words: number) => Math.max(1, Math.round(words / 220))
export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })
export const fmtShort = (iso: string) => new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })
export const isPortrait = (p: { size: string | null }) => p.size === 'A4'
