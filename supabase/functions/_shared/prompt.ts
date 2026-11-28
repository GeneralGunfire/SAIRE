import { clip, type Citation, type ContextBundle, type ContextUsed, type QuoteCheck } from './types.ts'

/**
 * Builds the grounded context Claude is given, and the markers used to cite it.
 *
 * Markers: S1.. for sources, F1.. for saved findings, N1.. for notes, Q1.. for research questions.
 * Every marker maps back to a database id, so an answer can be traced to real material and nothing else.
 */

const TOTAL_BUDGET = 260_000 // characters of source text across all sources (~65k tokens)
const MIN_PER_SOURCE = 3_000
const MAX_PER_SOURCE = 60_000

export type BuiltContext = {
  text: string
  /** marker -> what it refers to */
  markers: Map<string, { kind: 'source' | 'finding' | 'note' | 'question'; id: string; label: string }>
  used: ContextUsed[]
  /** Full (untruncated) source text by marker, for checking quotations. */
  fullText: Map<string, string>
}

export function perSourceBudget(sourceCount: number, total = TOTAL_BUDGET) {
  if (sourceCount <= 0) return MAX_PER_SOURCE
  return Math.max(MIN_PER_SOURCE, Math.min(MAX_PER_SOURCE, Math.floor(total / sourceCount)))
}

const line = (label: string, v: string | null | undefined) => (v && v.trim() ? `${label}: ${v.trim()}\n` : '')

export function buildContext(b: ContextBundle): BuiltContext {
  const markers: BuiltContext['markers'] = new Map()
  const used: ContextUsed[] = []
  const fullText = new Map<string, string>()
  let out = ''

  if (b.investigation) {
    const i = b.investigation
    out += '=== INVESTIGATION ===\n'
    out += line('Title', i.title) + line('Status (a workflow label, not a statement about the facts)', i.status)
    out += line('Primary research question', i.research_question) + line('Description', i.summary)
    out += line('Background', i.background) + line('Objectives', i.objectives) + line('Scope', i.scope)
    out += line('Location', i.location) + line('Type', i.category)
    used.push({ marker: 'INV', kind: 'investigation', id: i.id, label: i.title, chars: out.length, truncated: false })
    out += '\n'
  }

  if (b.questions.length) {
    out += '=== RESEARCH QUESTIONS ===\n'
    b.questions.forEach((q, n) => {
      const m = `Q${n + 1}`
      markers.set(m, { kind: 'question', id: q.id, label: q.question })
      const linked = q.sourceIds.length ? ` | linked sources: ${q.sourceIds.length}` : ' | NO linked sources'
      out += `[${m}] (${q.status}${linked} | saved findings: ${q.findingCount}) ${q.question}\n`
      if (q.notes) out += `    notes: ${clip(q.notes, 1000)}\n`
      used.push({ marker: m, kind: 'question', id: q.id, label: q.question, chars: q.question.length, truncated: false })
    })
    out += '\n'
  }

  const budget = perSourceBudget(b.sources.length)
  const srcMarker = new Map<string, string>()
  if (b.sources.length) {
    out += '=== SOURCES (material held in SAIRE) ===\n'
    b.sources.forEach((s, n) => {
      const m = `S${n + 1}`
      srcMarker.set(s.id, m)
      markers.set(m, { kind: 'source', id: s.id, label: s.title })
      out += `--- [${m}] ${s.title}\n`
      out += line('Type', s.source_type) + line('Publisher', s.publisher) + line('Author', s.author)
      out += line('Published', s.published_at) + line('URL', s.url)
      out += `Source status (this is the standing of the SOURCE, not of each statement in it): ${s.verification_status}\n`
      out += line('Verification notes', clip(s.verification_notes, 800)) + line('Known limitations', clip(s.limitations, 800))
      out += line('Researcher notes', clip(s.notes, 1500)) + line('How this investigation uses it', clip(s.linkNote, 800))
      out += line('Description', clip(s.description, 1500))
      const full = (s.text ?? '').trim()
      if (full) {
        fullText.set(m, full)
        const cut = full.length > budget
        out += `TEXT${cut ? ` (first ${budget} of ${full.length} characters; the rest is NOT available to you)` : ''}:\n${cut ? full.slice(0, budget) : full}\n`
        used.push({ marker: m, kind: 'source', id: s.id, label: s.title, chars: Math.min(full.length, budget), truncated: cut, hasText: true })
      } else {
        out += 'TEXT: none available (only the details above). Do not describe what this source says beyond those details.\n'
        used.push({ marker: m, kind: 'source', id: s.id, label: s.title, chars: 0, truncated: false, hasText: false })
      }
      out += '\n'
    })
  }

  if (b.findings.length) {
    out += '=== SAVED FINDINGS (researcher records; type shows how each is classified) ===\n'
    b.findings.forEach((f, n) => {
      const m = `F${n + 1}`
      markers.set(m, { kind: 'finding', id: f.id, label: f.title })
      const adopted = f.origin === 'ai_suggested' && !f.reviewed ? ' | AI-suggested, NOT yet reviewed by a researcher' : ''
      out += `[${m}] ${f.title} (type: ${f.kind}${f.confidence ? `, confidence: ${f.confidence}` : ''}${adopted})\n`
      if (f.description) out += `    ${clip(f.description, 1500)}\n`
      if (f.support) out += `    support: ${clip(f.support, 1000)}\n`
      const cites = f.sources.map(s => srcMarker.get(s.id)).filter(Boolean)
      if (cites.length) out += `    relies on: ${cites.map(c => `[${c}]`).join(' ')}\n`
      used.push({ marker: m, kind: 'finding', id: f.id, label: f.title, chars: (f.description ?? '').length, truncated: false })
    })
    out += '\n'
  }

  if (b.notes.length) {
    out += "=== RESEARCHERS' NOTES (analysis and opinion, not source material) ===\n"
    b.notes.forEach((nt, n) => {
      const m = `N${n + 1}`
      markers.set(m, { kind: 'note', id: nt.id, label: nt.title || nt.kind })
      out += `[${m}] (${nt.kind}${nt.origin === 'ai_suggested' ? ', AI-suggested' : ''}) ${nt.title ? nt.title + ': ' : ''}${clip(nt.body, 2500)}\n`
      used.push({ marker: m, kind: 'note', id: nt.id, label: nt.title || nt.kind, chars: nt.body.length, truncated: nt.body.length > 2500 })
    })
    out += '\n'
  }

  if (b.document) {
    out += `=== THE DRAFT BEING WRITTEN: ${b.document.title} ===\n${clip(b.document.body, 30000)}\n\n`
  }
  if (b.selection) out += `=== TEXT THE RESEARCHER HAS SELECTED ===\n${clip(b.selection, 8000)}\n\n`

  return { text: out, markers, used, fullText }
}

export function systemPrompt(opts: { externalSearch: boolean; scope: 'investigation' | 'sources' }): string {
  return [
    'You are the research assistant inside SAIRE, the South African Institute for Research & Examination.',
    opts.scope === 'investigation'
      ? 'You are working inside ONE investigation. The material below is everything you have been given about it.'
      : 'You are helping a researcher with repository material they selected. The material below is everything you have been given.',
    '',
    'GROUNDING RULES (these matter more than being helpful-sounding):',
    '1. Use only the material provided. If the material does not support an answer, say plainly what is missing. Never fill the gap from memory and present it as research.',
    '2. Cite every statement that rests on the material with its marker in square brackets, e.g. [S2] or [S1][S3]. Markers are S (source), F (finding), N (note), Q (research question). Use ONLY markers that appear in the material. Never invent a marker, source, URL, author, date, figure or quotation.',
    '3. When you quote, copy the words exactly from the source text, put them in double quotation marks, and follow them with the marker, e.g. "exact words" [S2]. If you cannot quote exactly, paraphrase instead and do not use quotation marks.',
    '4. A source saying something is not the same as it being true. Write "S2 states…" or "according to [S2]…", not a bare assertion. Say when a source is unreviewed or questionable. Never call something a verified fact unless a saved finding of type verified_fact says so.',
    '5. Keep three things apart: what sources say, what researchers have recorded (findings, notes), and your own analysis. Label your own analysis as such.',
    '6. Sources marked "TEXT: none available" can only be described using their listed details. Say so if asked what they contain.',
    '7. Where text was truncated, say the rest was not available to you.',
    '8. Be concise and structured. Use plain British English. Do not flatter. Say when the evidence is thin.',
    '9. You cannot change anything in SAIRE. Anything you propose (questions, findings, leads, tags) is a suggestion for the researcher to accept or dismiss.',
    opts.externalSearch
      ? '10. You may use web search for discovery. Anything found by search is NOT in SAIRE and has not been reviewed. Label it "Discovered online (not yet in SAIRE)" and never mix it up with the markers above. Do not cite it with a marker.'
      : '10. You do NOT have web search in this conversation. If asked to search the internet or find new sources, say clearly that external search is not available and offer to work from the material in SAIRE.',
  ].join('\n')
}

/* ---------- citations ---------- */

const GROUP = /\[((?:[SFNQ]\d+)(?:\s*[,;]\s*[SFNQ]\d+)*)\]/g

export function parseCitations(answer: string, markers: BuiltContext['markers']): Citation[] {
  const seen = new Set<string>()
  const out: Citation[] = []
  for (const m of answer.matchAll(GROUP)) {
    for (const raw of m[1].split(/[,;]/)) {
      const marker = raw.trim()
      if (!marker || seen.has(marker)) continue
      seen.add(marker)
      const hit = markers.get(marker)
      // A marker that is not in the material is the model inventing a reference: surface it, never resolve it.
      out.push(hit ? { marker, kind: hit.kind, id: hit.id, label: hit.label } : { marker, kind: 'source', id: null, label: 'Unknown reference' })
    }
  }
  return out
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/[‐-―]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/[.,;:!?]+$/g, '')
    .trim()

/** Checks each quotation the model put next to a source marker against that source's full text. */
export function checkQuotes(answer: string, fullText: Map<string, string>): QuoteCheck[] {
  const out: QuoteCheck[] = []
  const re = /["“]([^"”]{20,500})["”]\s*\(?\[([SFNQ]\d+)\]/g
  for (const m of answer.matchAll(re)) {
    const quote = m[1].trim()
    const marker = m[2]
    const text = fullText.get(marker)
    out.push({ marker, quote, found: text ? norm(text).includes(norm(quote)) : false })
  }
  return out
}

/* ---------- JSON from a model reply ---------- */

export function extractJson<T = unknown>(raw: string): T | null {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/)
  const body = (fenced ? fenced[1] : raw).trim()
  const start = body.search(/[{[]/)
  if (start < 0) return null
  const open = body[start]
  const close = open === '{' ? '}' : ']'
  const end = body.lastIndexOf(close)
  if (end <= start) return null
  try {
    return JSON.parse(body.slice(start, end + 1)) as T
  } catch {
    return null
  }
}
