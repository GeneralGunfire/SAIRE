// SAIRE research assistant: a Supabase Edge Function that holds the Anthropic key and builds grounded context.
//
// WHY A SERVER: the browser must never hold an Anthropic key. This function also reads the research material with
// the CALLER's own JWT, so Row Level Security decides what Claude can see: it can only be given what the signed-in
// team member could already read in SAIRE.
//
// DEPLOY (by hand, to the SAIRE project only; see docs/research-setup.md):
//   supabase secrets set ANTHROPIC_API_KEY=...        (optional: ANTHROPIC_MODEL, EXTERNAL_SEARCH=1)
//   supabase functions deploy saire-assistant
//
// Modes: capabilities | fetch_url | chat | extract | relate | data_chat | claim_check

// @ts-nocheck  (Deno runtime: URL imports and the Deno global are not known to the project's TypeScript config)
import { createClient } from 'npm:@supabase/supabase-js@2'

import { buildContext, checkQuotes, extractJson, parseCitations, systemPrompt } from '../_shared/prompt.ts'
import { RELATIONS, SOURCE_TYPES, SUGGESTABLE_KINDS, clip } from '../_shared/types.ts'
import { applySteps, describeStep, profileTable } from '../_shared/data-engine.ts'
import { CALCULATE_TOOL, dataContext, dataSystemPrompt, profileText, runCalculate, untracedFigures } from '../_shared/data-tool.ts'
import { extractPageMeta, isBlockedHost, parsePublicUrl } from '../_shared/web.ts'

const MODEL = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-5-5'
const KEY = Deno.env.get('ANTHROPIC_API_KEY') ?? ''
const EXTERNAL = Deno.env.get('EXTERNAL_SEARCH') === '1'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const fail = (status: number, error: string) => json({ error }, status)

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return fail(405, 'Use POST.')

  const auth = req.headers.get('Authorization')
  if (!auth) return fail(401, 'Not signed in.')
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
    db: { schema: 'saire' },
    auth: { persistSession: false },
  })
  const { data: userData } = await db.auth.getUser()
  if (!userData?.user) return fail(401, 'Not signed in.')
  const { data: profile } = await db.from('profiles').select('account_type').eq('id', userData.user.id).maybeSingle()
  if (profile?.account_type !== 'team') return fail(403, 'The assistant is for SAIRE team accounts.')

  let body: any
  try {
    body = await req.json()
  } catch {
    return fail(400, 'Invalid request.')
  }

  // An administrator can switch Claude off for the whole workspace (Settings). Reading a web page is not Claude, so it stays.
  const { data: ws } = await db.from('workspace_settings').select('ai_enabled').maybeSingle()
  const aiOff = ws?.ai_enabled === false
  if (aiOff && body.mode !== 'capabilities' && body.mode !== 'fetch_url') return fail(403, 'Claude has been switched off for this workspace by an administrator.')

  try {
    switch (body.mode) {
      case 'capabilities':
        return json({ configured: Boolean(KEY), externalSearch: Boolean(KEY) && EXTERNAL, model: MODEL, enabled: !aiOff })
      case 'fetch_url':
        return await fetchUrl(String(body.url ?? ''))
      case 'chat':
        return await chat(db, body)
      case 'extract':
        return await extract(db, body)
      case 'relate':
        return await relate(db, body)
      case 'data_chat':
        return await dataChat(db, body)
      case 'claim_check':
        return await claimCheck(db, body)
      default:
        return fail(400, 'Unknown mode.')
    }
  } catch (e) {
    console.error('saire-assistant', e instanceof Error ? e.message : e)
    return fail(500, 'The assistant ran into a problem. Please try again.')
  }
})

/* ------------------------------------------------------------------ Anthropic ------------------------------------------------------------------ */

async function claude(system: string, messages: { role: string; content: string }[], opts: { maxTokens?: number; search?: boolean } = {}) {
  if (!KEY) throw new Error('not_configured')
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: opts.maxTokens ?? 4096,
      system,
      messages,
      ...(opts.search ? { tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }] } : {}),
    }),
  })
  if (!res.ok) {
    console.error('anthropic', res.status, (await res.text()).slice(0, 300))
    throw new Error(res.status === 429 ? 'rate_limited' : 'upstream')
  }
  const data = await res.json()
  let text = ''
  const discovered: { url: string; title: string }[] = []
  for (const block of data.content ?? []) {
    if (block.type === 'text') text += block.text
    if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
      for (const r of block.content) if (r.url && !discovered.some(d => d.url === r.url)) discovered.push({ url: r.url, title: r.title ?? r.url })
    }
  }
  return { text: text.trim(), discovered }
}

const apiError = (e: unknown) =>
  e instanceof Error && e.message === 'not_configured'
    ? fail(503, 'The assistant is not set up yet: the Anthropic key has not been added to the function.')
    : e instanceof Error && e.message === 'rate_limited'
      ? fail(429, 'Claude is busy right now. Please try again in a moment.')
      : fail(502, 'Claude could not be reached. Please try again.')

/* ------------------------------------------------------------------ context gathering (under the caller's RLS) ------------------------------------------------------------------ */

const SRC_COLS = 'id, title, source_type, publisher, author, url, published_at, verification_status, verification_notes, limitations, notes, description, extracted_text'
const toSource = (s: any, linkNote: string | null = null) => ({ ...s, text: s.extracted_text ?? null, linkNote })

async function gather(db: any, body: any) {
  const bundle: any = { questions: [], sources: [], findings: [], notes: [] }
  const ids: string[] | 'all' | undefined = body.sourceIds

  if (body.investigationId) {
    const id = String(body.investigationId)
    const [inv, qs, links, fs, ns] = await Promise.all([
      db.from('investigations').select('id, title, status, research_question, summary, background, objectives, scope, location, category').eq('id', id).maybeSingle(),
      db.from('research_questions').select('id, question, status, notes').eq('investigation_id', id).order('created_at'),
      db.from('investigation_sources').select('source_id, relevance_note').eq('investigation_id', id),
      db.from('findings').select('id, title, kind, confidence, description, support, origin, reviewed, question_id').eq('investigation_id', id).order('created_at'),
      db.from('investigation_notes').select('id, kind, title, body, origin').eq('investigation_id', id).eq('archived', false).order('created_at').limit(80),
    ])
    if (!inv.data) throw new Error('not_found')
    bundle.investigation = inv.data

    const linkNote = new Map((links.data ?? []).map((l: any) => [l.source_id, l.relevance_note]))
    let sourceIds = (links.data ?? []).map((l: any) => l.source_id)
    if (Array.isArray(ids) && ids.length) sourceIds = sourceIds.filter((s: string) => ids.includes(s))
    const [srcs, qsl, fsl] = await Promise.all([
      sourceIds.length ? db.from('sources').select(SRC_COLS).in('id', sourceIds) : { data: [] },
      (qs.data ?? []).length ? db.from('question_sources').select('question_id, source_id').in('question_id', qs.data.map((q: any) => q.id)) : { data: [] },
      (fs.data ?? []).length ? db.from('finding_sources').select('finding_id, source_id, excerpt').in('finding_id', fs.data.map((f: any) => f.id)) : { data: [] },
    ])
    bundle.sources = (srcs.data ?? []).map((s: any) => toSource(s, linkNote.get(s.id) ?? null))
    bundle.questions = (qs.data ?? []).map((q: any) => ({
      ...q,
      sourceIds: (qsl.data ?? []).filter((l: any) => l.question_id === q.id).map((l: any) => l.source_id),
      findingCount: (fs.data ?? []).filter((f: any) => f.question_id === q.id).length,
    }))
    bundle.findings = (fs.data ?? []).map((f: any) => ({
      id: f.id, title: f.title, kind: f.kind, confidence: f.confidence, description: f.description, support: f.support,
      origin: f.origin, reviewed: f.reviewed, questionId: f.question_id,
      sources: (fsl.data ?? []).filter((l: any) => l.finding_id === f.id).map((l: any) => ({ id: l.source_id, excerpt: l.excerpt })),
    }))
    bundle.notes = ns.data ?? []
    if (body.documentId) {
      const d = await db.from('investigation_documents').select('title, body').eq('id', String(body.documentId)).maybeSingle()
      bundle.document = d.data ?? null
    }
  } else if (Array.isArray(ids) && ids.length) {
    const { data } = await db.from('sources').select(SRC_COLS).in('id', ids.slice(0, 40))
    bundle.sources = (data ?? []).map((s: any) => toSource(s))
  }
  if (body.selection) bundle.selection = String(body.selection)
  return bundle
}

/* ------------------------------------------------------------------ chat ------------------------------------------------------------------ */

async function chat(db: any, body: any) {
  const msgs = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m: any) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-20)
    .map((m: any) => ({ role: m.role, content: clip(m.content, 20000) }))
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return fail(400, 'Ask a question first.')

  let bundle
  try {
    bundle = await gather(db, body)
  } catch (e) {
    return e instanceof Error && e.message === 'not_found' ? fail(404, 'That investigation was not found, or you cannot access it.') : fail(500, 'Could not read the research material.')
  }
  const ctx = buildContext(bundle)
  const search = EXTERNAL && body.allowExternal === true
  const system = `${systemPrompt({ externalSearch: search, scope: body.investigationId ? 'investigation' : 'sources' })}\n\n${ctx.text || '(No material was provided. Say so if the question needs material.)'}`

  try {
    const out = await claude(system, msgs, { search })
    return json({
      content: out.text,
      citations: parseCitations(out.text, ctx.markers),
      quoteChecks: checkQuotes(out.text, ctx.fullText),
      discovered: out.discovered,
      contextUsed: ctx.used,
      externalSearch: search,
    })
  } catch (e) {
    return apiError(e)
  }
}

/* ------------------------------------------------------------------ data_chat: Claude works on a dataset and CALCULATES with a tool ------------------------------------------------------------------ */

const MAX_DATA_BYTES = 25 * 1024 * 1024
const MAX_TOOL_ROUNDS = 8

async function dataChat(db: any, body: any) {
  const msgs = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m: any) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-16)
    .map((m: any) => ({ role: m.role, content: clip(m.content, 12000) }))
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return fail(400, 'Ask a question first.')
  if (!KEY) return fail(503, 'The assistant is not set up yet: the Anthropic key has not been added to the function.')

  // The dataset row and its stored file are read with the CALLER's login, so access rules apply.
  const { data: ds } = await db.from('datasets').select('id, title, description, source_name, source_url, coverage_start, coverage_end, notes, steps, data_path, parent_id').eq('id', String(body.datasetId ?? '')).maybeSingle()
  if (!ds) return fail(404, 'That dataset was not found, or you cannot access it.')
  if (!ds.data_path) return fail(422, 'This dataset has no stored data.')
  const file = await db.storage.from('saire-repository').download(ds.data_path)
  if (file.error || !file.data) return fail(422, 'The data file could not be read.')
  if (file.data.size > MAX_DATA_BYTES) return fail(413, 'This dataset is too large for Claude to calculate on. Filter or summarise it into a smaller derived dataset first.')
  let base
  try {
    base = JSON.parse(await file.data.text())
  } catch {
    return fail(422, 'The stored data is not readable.')
  }
  const applied = applySteps(base, Array.isArray(ds.steps) ? ds.steps : [])
  const working = applied.table
  const system = `${dataSystemPrompt()}\n\n${dataContext({ title: ds.title, description: ds.description, source_name: ds.source_name, source_url: ds.source_url, coverage_start: ds.coverage_start, coverage_end: ds.coverage_end, notes: ds.notes, stepsDescribed: (Array.isArray(ds.steps) ? ds.steps : []).map(describeStep) }, working)}`

  const calcs: any[] = []
  const traced: string[] = [profileText(profileTable(working), working.rows.length)]
  const convo: any[] = msgs.map((m: any) => ({ role: m.role, content: m.content }))
  let text = ''
  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: MODEL, max_tokens: 3000, system, messages: convo, tools: round < MAX_TOOL_ROUNDS ? [CALCULATE_TOOL] : undefined }),
      })
      if (!res.ok) {
        console.error('anthropic', res.status, (await res.text()).slice(0, 300))
        throw new Error(res.status === 429 ? 'rate_limited' : 'upstream')
      }
      const data = await res.json()
      const blocks = data.content ?? []
      text = blocks.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim()
      const uses = blocks.filter((b: any) => b.type === 'tool_use')
      if (data.stop_reason !== 'tool_use' || !uses.length) break
      convo.push({ role: 'assistant', content: blocks })
      const results = uses.map((u: any) => {
        const out = runCalculate(working, u.input)
        if (out.ok) {
          const id = `C${calcs.length + 1}`
          calcs.push({ id, ...out.calc })
          traced.push(out.text)
          return { type: 'tool_result', tool_use_id: u.id, content: `[${id}]\n${out.text}` }
        }
        return { type: 'tool_result', tool_use_id: u.id, is_error: true, content: out.text }
      })
      convo.push({ role: 'user', content: results })
    }
  } catch (e) {
    return apiError(e)
  }
  if (!text) text = 'I could not complete that calculation. Please rephrase the question or ask for something narrower.'
  const cited = new Set([...text.matchAll(/\[(C\d+)\]/g)].map(m => m[1]))
  return json({
    content: text,
    calculations: calcs,
    citedCalculations: [...cited].filter(id => calcs.some(c => c.id === id)),
    unknownCitations: [...cited].filter(id => !calcs.some(c => c.id === id)),
    untracedFigures: untracedFigures(text, traced),
    stepsFailedAt: applied.failedAt,
  })
}

/* ------------------------------------------------------------------ claim_check: does the material support each claim? ------------------------------------------------------------------ */

const norm = (t: string) => t.toLowerCase().replace(/[\s ]+/g, ' ').replace(/[“”"‘’']/g, '').trim()

async function claimCheck(db: any, body: any) {
  const claims = (Array.isArray(body.claims) ? body.claims : [])
    .filter((c: any) => typeof c?.id === 'string' && typeof c?.text === 'string' && c.text.trim())
    .slice(0, 25)
    .map((c: any) => ({ id: c.id, text: clip(c.text, 1500) }))
  if (!claims.length) return fail(400, 'There are no claims to check.')
  let bundle
  try {
    bundle = await gather(db, body)
  } catch {
    return fail(404, 'That investigation was not found, or you cannot access it.')
  }
  if (!bundle.sources.length) return fail(422, 'There are no sources to check the claims against. Link sources first.')
  const ctx = buildContext(bundle)
  const system = `${systemPrompt({ externalSearch: false, scope: body.investigationId ? 'investigation' : 'sources' })}

${ctx.text}`
  const ask = `For EACH claim below, decide whether the material above supports it. Reply with ONLY JSON: {"items":[{"id":"the claim id","verdict":"supported|partly|not_found|contradicted","explanation":"one or two sentences saying what the material says about it","sources":["S1"],"quote":"exact words copied from one source that bear on the claim, or empty"}]}.
Rules: "supported" only if a source states it. "partly" if a source supports only some of it. "not_found" if the material says nothing about it (this is NOT the same as false). "contradicted" only if a source says the opposite. Never use outside knowledge. "sources" may only contain markers from the material. Do not decide that a claim is true: you are reporting what the supplied material says.

CLAIMS:
${claims.map((c: any) => `[${c.id}] ${c.text}`).join('\n')}`
  try {
    const out = await claude(system, [{ role: 'user', content: ask }], { maxTokens: 4000 })
    const parsed: any = extractJson(out.text)
    if (!parsed || !Array.isArray(parsed.items)) return fail(502, 'Claude did not return something usable. Please try again.')
    const VERDICTS = ['supported', 'partly', 'not_found', 'contradicted']
    const items = parsed.items.filter((i: any) => claims.some((c: any) => c.id === i.id)).map((i: any) => {
      const sources = (Array.isArray(i.sources) ? i.sources : []).map((m: string) => ({ marker: String(m).replace(/[\[\]\s]/g, '') })).map((m: any) => ({ m: m.marker, hit: ctx.markers.get(m.marker) })).filter((x: any) => x.hit?.kind === 'source')
      const quote = clip(String(i.quote ?? ''), 600)
      const quoteFound = quote ? sources.some((x: any) => norm(ctx.fullText.get(x.m) ?? '').includes(norm(quote))) : null
      // a verdict of "supported" with no source to point at is not accepted
      let verdict = VERDICTS.includes(i.verdict) ? i.verdict : 'not_found'
      if ((verdict === 'supported' || verdict === 'partly') && !sources.length) verdict = 'not_found'
      return { id: i.id, verdict, explanation: clip(String(i.explanation ?? ''), 1200), sources: sources.map((x: any) => ({ id: x.hit.id, label: x.hit.label })), quote, quoteFound }
    })
    return json({ items, checkedAgainst: ctx.used.length })
  } catch (e) {
    return apiError(e)
  }
}

/* ------------------------------------------------------------------ extract: structured suggestions ------------------------------------------------------------------ */

const EXTRACT: Record<string, string> = {
  questions:
    'From the answer below and the material, propose NEW research questions the researcher has not already listed. Reply with ONLY JSON: {"items":[{"question":"..."}]}. At most 8. Each must be a genuine open question.',
  findings:
    `From the answer below, propose draft findings the researcher could review. Reply with ONLY JSON: {"items":[{"title":"...","description":"...","kind":"one of ${SUGGESTABLE_KINDS.join('|')}","sources":["S1"],"excerpt":"exact words copied from a source, or empty"}]}. NEVER use kind "verified_fact": a researcher must verify. Use "source_claim" for what a source says, "hypothesis" for your inference. "sources" must only contain markers from the material. At most 8.`,
  claims:
    'From the ARTICLE TEXT below, list the distinct factual claims it makes: statements of fact, number, date, quotation or cause that could be checked against evidence. Skip opinions, questions and headings. Copy each claim as written, or shorten it without changing its meaning. Reply with ONLY JSON: {"items":[{"text":"..."}]}. At most 25.',
  leads:
    'From the answer below, propose research leads worth following (people, bodies, records, documents or events to look into). Reply with ONLY JSON: {"items":[{"title":"...","body":"why it is worth following and what to look for"}]}. At most 8.',
  tags_summary:
    `For the single source in the material, propose reviewable metadata. Reply with ONLY JSON: {"tags":["lowercase tag"],"summary":"a neutral summary of what the source states, in 3 to 6 sentences","category":"short category or empty","source_type":"one of ${SOURCE_TYPES.join('|')}"}. Use only what the material shows. At most 8 tags.`,
}

async function extract(db: any, body: any) {
  const kind = String(body.kind ?? '')
  const instruction = EXTRACT[kind]
  if (!instruction) return fail(400, 'Unknown extraction.')
  let bundle
  try {
    bundle = await gather(db, body)
  } catch {
    return fail(404, 'That investigation was not found, or you cannot access it.')
  }
  const ctx = buildContext(bundle)
  const system = `${systemPrompt({ externalSearch: false, scope: body.investigationId ? 'investigation' : 'sources' })}\n\n${ctx.text}`
  try {
    const out = await claude(system, [{ role: 'user', content: `${instruction}\n\nANSWER TO WORK FROM:\n${clip(String(body.text ?? ''), 30000) || '(none: work from the material)'}` }], { maxTokens: 3000 })
    const parsed: any = extractJson(out.text)
    if (!parsed) return fail(502, 'Claude did not return something usable. Please try again.')

    if (kind === 'tags_summary') {
      return json({
        tags: (Array.isArray(parsed.tags) ? parsed.tags : []).map((t: any) => String(t).toLowerCase().trim().slice(0, 40)).filter(Boolean).slice(0, 8),
        summary: clip(String(parsed.summary ?? ''), 4000),
        category: clip(String(parsed.category ?? ''), 100),
        source_type: SOURCE_TYPES.includes(parsed.source_type) ? parsed.source_type : null,
      })
    }
    if (kind === 'claims') {
      return json({ items: (Array.isArray(parsed.items) ? parsed.items : []).slice(0, 25).map((i: any) => ({ text: clip(String(i.text ?? ''), 1500) })).filter((i: any) => i.text.trim()) })
    }
    const items = (Array.isArray(parsed.items) ? parsed.items : []).slice(0, 8).map((i: any) => {
      if (kind === 'questions') return { question: clip(String(i.question ?? ''), 1000) }
      if (kind === 'leads') return { title: clip(String(i.title ?? ''), 300), body: clip(String(i.body ?? ''), 4000) }
      const sources = (Array.isArray(i.sources) ? i.sources : [])
        .map((m: string) => ctx.markers.get(String(m).replace(/[\[\]\s]/g, '')))
        .filter((m: any) => m?.kind === 'source')
        .map((m: any) => ({ id: m.id, label: m.label }))
      const k = SUGGESTABLE_KINDS.includes(i.kind) ? i.kind : 'hypothesis' // verified_fact is never accepted from Claude
      return { title: clip(String(i.title ?? ''), 500), description: clip(String(i.description ?? ''), 4000), kind: k, sources, excerpt: clip(String(i.excerpt ?? ''), 2000) }
    })
    return json({ items: items.filter((i: any) => (i.question ?? i.title)?.length) })
  } catch (e) {
    return apiError(e)
  }
}

/* ------------------------------------------------------------------ relate: suggested links between sources ------------------------------------------------------------------ */

async function relate(db: any, body: any) {
  const id = String(body.sourceId ?? '')
  const [target, others] = await Promise.all([
    db.from('sources').select(SRC_COLS + ', ai_summary').eq('id', id).maybeSingle(),
    db.from('sources').select('id, title, source_type, publisher, author, published_at, tags, description, ai_summary, extracted_text').neq('id', id).neq('verification_status', 'archived').order('created_at', { ascending: false }).limit(120),
  ])
  if (!target.data) return fail(404, 'That source was not found.')
  if (!(others.data ?? []).length) return json({ items: [], note: 'There are no other sources to compare with yet.' })

  const cands = others.data.map((s: any, n: number) => ({ marker: `R${n + 1}`, id: s.id, s }))
  const t = target.data
  const material =
    `TARGET SOURCE\n${t.title}\nType: ${t.source_type}; publisher: ${t.publisher ?? 'unknown'}; author: ${t.author ?? 'unknown'}; published: ${t.published_at ?? 'unknown'}\n${clip(t.description, 800)}\n${clip(t.ai_summary, 1500)}\nTEXT: ${clip(t.extracted_text, 6000) || 'none available'}\n\nCANDIDATES\n` +
    cands.map((c: any) => `[${c.marker}] ${c.s.title} | ${c.s.source_type} | ${c.s.publisher ?? '?'} | ${c.s.author ?? '?'} | ${c.s.published_at ?? '?'} | tags: ${(c.s.tags ?? []).join(', ')}\n    ${clip(c.s.ai_summary || c.s.description || c.s.extracted_text, 350).replace(/\s+/g, ' ')}`).join('\n')

  const system =
    'You help a research team find genuine relationships between sources in their library. Use only the details given. ' +
    `Reply with ONLY JSON: {"items":[{"candidate":"R3","relation":"one of ${RELATIONS.join('|')}","note":"one sentence saying why, using only the details given"}]}. ` +
    'Suggest at most 10, and only where the evidence in the details is real: same organisation or author, the same event, the same dataset, a source citing the other, or claims that appear to conflict. If nothing is clearly related, return {"items":[]}. These are suggestions for a researcher to confirm.'
  try {
    const out = await claude(system, [{ role: 'user', content: material }], { maxTokens: 2000 })
    const parsed: any = extractJson(out.text)
    const items = (Array.isArray(parsed?.items) ? parsed.items : [])
      .map((i: any) => ({ cand: cands.find((c: any) => c.marker === String(i.candidate).replace(/[\[\]\s]/g, '')), relation: i.relation, note: clip(String(i.note ?? ''), 500) }))
      .filter((i: any) => i.cand && RELATIONS.includes(i.relation))
      .slice(0, 10)
      .map((i: any) => ({ related_id: i.cand.id, title: i.cand.s.title, relation: i.relation, note: i.note }))
    return json({ items })
  } catch (e) {
    return apiError(e)
  }
}

/* ------------------------------------------------------------------ fetch_url: page details for the Add URL form ------------------------------------------------------------------ */

async function resolvesPrivately(host: string) {
  if (/^[\d.]+$/.test(host) || host.includes(':')) return false // already checked as a literal
  for (const type of ['A', 'AAAA']) {
    try {
      for (const ip of await Deno.resolveDns(host, type)) if (isBlockedHost(ip)) return true
    } catch {
      /* no record of this type */
    }
  }
  return false
}

async function fetchUrl(input: string) {
  const parsed = parsePublicUrl(input)
  if (!parsed.ok) return fail(400, parsed.reason)
  let url = parsed.url
  let res: Response | null = null
  for (let hop = 0; hop < 4; hop++) {
    if (isBlockedHost(url.hostname) || (await resolvesPrivately(url.hostname))) return fail(400, 'That address is not a public website.')
    res = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: { 'User-Agent': 'SAIRE-research-bot/1.0 (+metadata fetch)', Accept: 'text/html,text/plain;q=0.9,*/*;q=0.1' },
    }).catch(() => null)
    if (!res) return fail(502, 'That page could not be reached.')
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      const next = parsePublicUrl(new URL(res.headers.get('location')!, url).toString())
      if (!next.ok) return fail(400, 'That page redirects somewhere that cannot be fetched.')
      url = next.url
      continue
    }
    break
  }
  if (!res || !res.ok) return fail(502, `The site answered with an error (${res?.status ?? 'no response'}).`)

  const type = (res.headers.get('content-type') ?? '').toLowerCase()
  if (type.includes('pdf')) return json({ kind: 'pdf', title: decodeURIComponent(url.pathname.split('/').pop() || url.hostname), note: 'This address is a PDF. Download it and upload the file so its text can be read and searched.' })
  if (!type.includes('html') && !type.includes('text/plain')) return json({ kind: 'other', note: 'This address is not a web page, so no details could be read.' })

  // Read at most 1.5 MB.
  const reader = res.body!.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (size < 1_500_000) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    size += value.length
  }
  await reader.cancel().catch(() => {})
  const html = new TextDecoder().decode(await new Blob(chunks).arrayBuffer())
  const meta = extractPageMeta(html, url)
  return json({ kind: 'page', finalUrl: url.toString(), ...meta, text: clip(meta.text, 300000), truncated: size >= 1_500_000 })
}
