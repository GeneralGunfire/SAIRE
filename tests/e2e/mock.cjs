// An in-memory stand-in for the parts of Supabase the app talks to: auth, PostgREST tables, RPC, storage, and the
// saire-assistant function. It is a TEST DOUBLE: it proves the app's behaviour, not the real database or Claude.
const crypto = require('node:crypto')

const ME = { id: '11111111-1111-4111-8111-111111111111', username: 'tessy', display_name: 'Tessy' }
const OTHER = { id: '22222222-2222-4222-8222-222222222222', username: 'rajen', display_name: 'Rajen' }
const uid = () => crypto.randomUUID()
const now = () => new Date().toISOString()

function makeDb() {
  const t = {
    profiles: [
      { id: ME.id, account_type: 'team', username: ME.username, display_name: ME.display_name, team_role: 'admin', active: true, must_change_password: false, created_at: '2025-01-01T00:00:00Z' },
      { id: OTHER.id, account_type: 'team', username: OTHER.username, display_name: OTHER.display_name, team_role: 'editor', active: true, must_change_password: false, created_at: '2025-02-01T00:00:00Z' },
    ],
    investigations: [], investigation_members: [], research_questions: [], question_sources: [], findings: [], finding_sources: [],
    investigation_notes: [], investigation_documents: [], document_sources: [], document_findings: [], sources: [], investigation_sources: [],
    source_relations: [], ai_conversations: [], ai_messages: [], activity: [], work_sessions: [],
    datasets: [], analyses: [], investigation_datasets: [], recent_items: [], note_links: [], notifications: [], user_settings: [], workspace_settings: [{ id: true, ai_enabled: true, strict_publish: false, updated_by: null, updated_at: '2025-01-01T00:00:00Z' }], articles: [], article_versions: [], article_comments: [], article_reviews: [], article_claims: [], article_assets: [],
  }
  return t
}

const DEFAULTS = {
  investigations: () => ({ status: 'proposed', priority: 'normal', tags: [], summary: null, objectives: null, research_question: null, background: null, scope: null, location: null, category: null, target_date: null }),
  research_questions: () => ({ status: 'unanswered', notes: null, origin: 'researcher' }),
  findings: () => ({ kind: 'observation', confidence: null, description: null, support: null, notes: null, question_id: null, origin: 'researcher', reviewed: true, updated_by: null }),
  investigation_notes: () => ({ kind: 'general', title: null, body: '', done: false, origin: 'researcher', reviewed: true, content: null, tags: [], pinned: false, archived: false, investigation_id: null }),
  note_links: () => ({ label: null }),
  notifications: () => ({ body: null, link: null, entity_kind: null, entity_id: null, read_at: null }),
  articles: () => ({ format: 'document', pages: null, design: null, subtitle: null, status: 'idea', investigation_id: null, audience: null, summary: null, content: null, body: '', tags: [], word_target: null, archived: false, published_at: null, title: '' }),
  article_versions: () => ({ pages: null, design: null, reason: 'manual', label: null, status: null, title: '', content: null, body: '', words: 0 }),
  article_comments: () => ({ parent_id: null, quote: null, resolved: false, resolved_by: null }),
  article_reviews: () => ({ version_id: null, reviewer: null, body: null }),
  article_claims: () => ({ status: 'unchecked', note: null, refs: [], origin: 'researcher', reviewed: true }),
  investigation_documents: () => ({ body: '', updated_by: null }),
  sources: () => ({ source_type: 'other', publisher: null, author: null, url: null, published_at: null, retrieved_at: null, description: null, category: null, tags: [], notes: null, verification_status: 'unreviewed', verification_notes: null, limitations: null, file_path: null, file_name: null, file_mime: null, file_size: null, extracted_text: null, extraction_status: 'none', extraction_note: null, ai_summary: null }),
  investigation_sources: () => ({ relevance_note: null }),
  finding_sources: () => ({ excerpt: null }),
  source_relations: () => ({ note: null, origin: 'researcher', status: 'confirmed' }),
  ai_conversations: () => ({ context: {}, source_id: null, investigation_id: null }),
  ai_messages: () => ({ citations: [], quote_checks: [], discovered: [], context_used: [] }),
  activity: () => ({ investigation_id: null, source_id: null }),
  datasets: () => ({ description: null, source_name: null, source_url: null, tags: [], coverage_start: null, coverage_end: null, steps: [], import_notes: [], original_path: null, original_name: null, original_mime: null, original_size: null, parent_id: null, notes: null, archived: false }),
  analyses: () => ({ investigation_id: null, question_id: null, interpretation: null, notes: null, snapshot: null, steps_at_save: [] }),
  investigation_datasets: () => ({ question_id: null, note: null }),
}
const HAS_CREATED_BY = new Set(['investigations', 'research_questions', 'findings', 'investigation_notes', 'investigation_documents', 'sources', 'source_relations', 'ai_conversations', 'ai_messages', 'datasets', 'analyses', 'articles', 'article_versions', 'article_comments', 'article_reviews', 'article_claims', 'article_assets'])
const HAS_UPDATED = new Set(['investigations', 'research_questions', 'findings', 'investigation_notes', 'investigation_documents', 'sources', 'ai_conversations', 'datasets', 'analyses', 'articles', 'article_comments', 'article_claims'])
const CHILD_OF_INV = new Set(['research_questions', 'findings', 'investigation_notes', 'investigation_documents', 'investigation_sources'])
const PK = { investigation_members: ['investigation_id', 'user_id'], investigation_sources: ['investigation_id', 'source_id'], question_sources: ['question_id', 'source_id'], finding_sources: ['finding_id', 'source_id'], document_sources: ['document_id', 'source_id'], document_findings: ['document_id', 'finding_id'], source_relations: ['source_id', 'related_id', 'relation'], investigation_datasets: ['investigation_id', 'dataset_id'], recent_items: ['kind', 'item_id'], user_settings: ['user_id'], note_links: ['note_id', 'target_kind', 'target_id'] }

/* ---- filter evaluation ---- */
function like(pattern, value, ci) {
  const re = '^' + pattern.replace(/\\([%_])/g, '\u0000$1').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.').replace(/\u0000(.)/g, (_, c) => (c === '%' ? '%' : '_')) + '$'
  return new RegExp(re, ci ? 'is' : 's').test(String(value ?? ''))
}
function evalOp(row, col, spec) {
  const m = spec.match(/^(not\.)?(\w+)(?:\([^)]*\))?\.(.*)$/s)
  if (!m) return true
  const neg = !!m[1]
  const op = m[2]
  const arg = m[3]
  const v = row[col]
  let r
  if (op === 'eq') r = String(v) === arg
  else if (op === 'neq') r = String(v) !== arg
  else if (op === 'gte') r = v != null && v >= arg
  else if (op === 'lte') r = v != null && v <= arg
  else if (op === 'is') r = arg === 'null' ? v == null : String(v) === arg
  else if (op === 'in') r = arg.replace(/^\(|\)$/g, '').split(',').map(x => x.replace(/^"|"$/g, '')).includes(String(v))
  else if (op === 'ilike') r = like(arg, v, true)
  else if (op === 'like') r = like(arg, v, false)
  else if (op === 'cs') { const want = arg.replace(/^\{|\}$/g, '').split(','); r = Array.isArray(v) && want.every(x => v.includes(x)) }
  else if (op === 'wfts') {
    // approximates websearch full-text search over title + the text columns
    const words = arg.toLowerCase().split(/\s+/).filter(Boolean)
    const hay = [row.title, row.publisher, row.author, row.description, row.notes, (row.tags ?? []).join(' '), row.extracted_text].join(' ').toLowerCase()
    r = words.every(w => hay.includes(w))
  } else r = true
  return neg ? !r : r
}
function splitTop(s) {
  const out = []; let depth = 0; let cur = ''
  for (const c of s) { if (c === '(' || c === '{') depth++; if (c === ')' || c === '}') depth--; if (c === ',' && depth === 0) { out.push(cur); cur = '' } else cur += c }
  if (cur) out.push(cur)
  return out
}
function matches(row, params) {
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue
    if (k === 'or') {
      const parts = splitTop(v.replace(/^\(|\)$/g, ''))
      if (!parts.some(p => { const i = p.indexOf('.'); return evalOp(row, p.slice(0, i), p.slice(i + 1)) })) return false
    } else if (!evalOp(row, k, v)) return false
  }
  return true
}

/* ---- the handler ---- */
function install(page, base, db, state) {
  const files = new Map()
  const log = state.log
  page.route(`${base}/**`, async route => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    const method = req.method()
    const json = (status, body, headers = {}) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', ...headers }, body: JSON.stringify(body) })
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    log.push(`${method} ${path}${url.search.slice(0, 120)}`)

    /* auth */
    if (path === '/auth/v1/token') {
      const body = JSON.parse(req.postData() || '{}')
      if (body.email === `${ME.username}@team.saire.invalid` && body.password === (state.password ?? 'correct')) {
        const exp = Math.floor(Date.now() / 1000) + 3600
        const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
        return json(200, { access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: ME.id, exp, role: 'authenticated' })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user: { id: ME.id, aud: 'authenticated', email: body.email, app_metadata: {}, user_metadata: {}, created_at: now() } })
      }
      return json(400, { error: 'invalid_grant', error_description: 'Invalid login credentials' })
    }
    if (path === '/auth/v1/user' && method === 'PUT') { const b = JSON.parse(req.postData() || '{}'); if (b.password) state.password = b.password }
    if (path === '/auth/v1/user') return json(200, { id: ME.id, aud: 'authenticated', email: `${ME.username}@team.saire.invalid`, app_metadata: {}, user_metadata: {}, created_at: now() })
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })

    /* functions: a stand-in for the saire-assistant edge function */
    if (path === '/functions/v1/saire-assistant') {
      const b = JSON.parse(req.postData() || '{}')
      if (state.assistant === 'missing') return json(404, {}, {})
      const ws = db.workspace_settings?.[0]
      if (ws && ws.ai_enabled === false && b.mode !== 'capabilities' && b.mode !== 'fetch_url') return json(403, { error: 'Claude has been switched off for this workspace by an administrator.' })
      if (b.mode === 'capabilities') return json(200, { configured: !state.noKey, externalSearch: false, model: 'test-model', enabled: !(ws && ws.ai_enabled === false) })
      if (b.mode === 'fetch_url') return json(200, { kind: 'page', finalUrl: b.url, title: 'Audit finds late payments', publisher: 'Daily Example', author: 'A. Reporter', publishedAt: '2024-03-12', description: 'Payments were late.', text: 'The department made payments after the due date.\nA second paragraph.', truncated: false })
      if (b.mode === 'chat') {
        const invId = b.investigationId
        const linked = invId ? db.investigation_sources.filter(l => l.investigation_id === invId).map(l => db.sources.find(s => s.id === l.source_id)).filter(Boolean) : db.sources.filter(s => (b.sourceIds ?? []).includes(s.id))
        const s1 = linked[0]
        const content = s1 ? `The material states that payments were late [S1]. The source says "payments were made after the due date" [S1] and also "the minister approved everything personally" [S1].` : 'There is no material to work from yet.'
        return json(200, {
          content,
          citations: s1 ? [{ marker: 'S1', kind: 'source', id: s1.id, label: s1.title }] : [],
          quoteChecks: s1 ? [{ marker: 'S1', quote: 'payments were made after the due date', found: true }, { marker: 'S1', quote: 'the minister approved everything personally', found: false }] : [],
          discovered: [], contextUsed: s1 ? [{ marker: 'S1', kind: 'source', id: s1.id, label: s1.title, chars: 40, truncated: false, hasText: true }] : [], externalSearch: false,
        })
      }
      if (b.mode === 'extract') {
        if (b.kind === 'questions') return json(200, { items: [{ question: 'Who approved the late payments?' }, { question: 'Were penalties charged?' }] })
        if (b.kind === 'findings') {
          const s = db.sources.find(x => (b.sourceIds ?? []).includes(x.id)) ?? db.investigation_sources.filter(l => l.investigation_id === b.investigationId).map(l => db.sources.find(x => x.id === l.source_id))[0]
          return json(200, { items: [{ title: 'Payments were made late', description: 'According to the source.', kind: 'source_claim', sources: s ? [{ id: s.id, label: s.title }] : [], excerpt: 'payments were made after the due date' }] })
        }
        if (b.kind === 'claims') return json(200, { items: [{ text: 'Payments were made after the due date.' }, { text: 'The minister approved everything personally.' }] })
        if (b.kind === 'leads') return json(200, { items: [{ title: 'Check the treasury ledger', body: 'It should show the payment dates.' }] })
        if (b.kind === 'tags_summary') return json(200, { tags: ['payments', 'audit'], summary: 'The report says payments were late.', category: 'Finance', source_type: 'report' })
      }
      if (b.mode === 'relate') {
        const other = db.sources.find(s => s.id !== b.sourceId)
        return json(200, { items: other ? [{ related_id: other.id, title: other.title, relation: 'similar_topic', note: 'Both concern late payments.' }] : [] })
      }
      if (b.mode === 'claim_check') {
        if (state.claimCheck === 'nosources' || !(b.sourceIds ?? []).length) return json(422, { error: 'There are no sources to check the claims against. Link sources first.' })
        const s1 = db.sources.find(x => b.sourceIds.includes(x.id))
        return json(200, { checkedAgainst: 1, items: b.claims.map((c, i) => i === 0 ? { id: c.id, verdict: 'supported', explanation: 'The source states that payments were made after the due date.', sources: [{ id: s1.id, label: s1.title }], quote: 'payments were made after the due date', quoteFound: false } : { id: c.id, verdict: 'not_found', explanation: 'The sources say nothing about this.', sources: [], quote: '', quoteFound: null }) })
      }
      if (b.mode === 'data_chat') {
        if (state.dataChat === 'down') return json(503, { error: 'The assistant is not set up yet: the Anthropic key has not been added to the function.' })
        return json(200, { content: 'Region A has the largest total [C1]. That is about 45% of everything, and [C9] shows more.', calculations: [{ id: 'C1', spec: { kind: 'aggregate', groupBy: ['region'], measures: [{ col: 'amount', fn: 'sum' }] }, columns: [{ name: 'region', type: 'text' }, { name: 'sum_amount', type: 'number' }], rows: [{ region: 'A', sum_amount: 2000 }, { region: 'B', sum_amount: 500 }], notes: ['1 row with no amount was left out.'], warnings: [] }], citedCalculations: ['C1'], unknownCitations: ['C9'], untracedFigures: ['45%'], stepsFailedAt: null })
      }
      return json(400, { error: 'Unknown mode.' })
    }

    /* functions: a stand-in for the saire-admin edge function */
    if (path === '/functions/v1/saire-admin') {
      const b = JSON.parse(req.postData() || '{}')
      const me = db.profiles.find(p => p.id === ME.id)
      if (state.admin === 'missing') return json(404, {})
      if (me.team_role !== 'admin') return json(403, { error: 'Only an administrator can do this.' })
      if (b.mode === 'create_member') {
        if (!/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(String(b.username ?? '').toLowerCase())) return json(400, { error: 'The username must be 3 to 32 characters: lower-case letters, numbers, dots, dashes and underscores, starting with a letter or number.' })
        if (db.profiles.some(p => p.username === b.username)) return json(409, { error: 'That username is already taken.' })
        const id = uid()
        db.profiles.push({ id, account_type: 'team', username: b.username, display_name: b.display_name, team_role: b.role, active: true, must_change_password: true, created_at: now() })
        return json(200, { id, username: b.username, temporaryPassword: 'Temp-Pass-4821-x' })
      }
      if (b.mode === 'reset_password') { if (b.userId === ME.id) return json(400, { error: 'Change your own password in Settings.' }); const t = db.profiles.find(p => p.id === b.userId); if (!t) return json(404, { error: 'That person was not found.' }); t.must_change_password = true; return json(200, { temporaryPassword: 'Reset-Pass-7733-y' }) }
      if (b.mode === 'set_active') {
        if (b.userId === ME.id) return json(400, { error: 'You cannot deactivate your own account.' })
        const t = db.profiles.find(p => p.id === b.userId)
        if (!t) return json(404, { error: 'That person was not found.' })
        if (!b.active && t.team_role === 'admin' && db.profiles.filter(p => p.team_role === 'admin' && p.active && p.id !== t.id).length === 0) return json(400, { error: 'There must always be at least one active administrator.' })
        t.active = !!b.active
        return json(200, { ok: true })
      }
      return json(400, { error: 'Unknown mode.' })
    }

    /* storage */
    const sm = path.match(/^\/storage\/v1\/object\/(?:(sign)\/)?([^/]+)\/(.+)$/)
    if (sm) {
      const [, sign, bucket, objectPath] = sm
      const key = decodeURIComponent(objectPath)
      if (method === 'POST' && sign) return json(200, { signedURL: `/object/sign/${bucket}/${objectPath}?token=t` })
      if (method === 'POST') {
        const buf = req.postDataBuffer() ?? Buffer.alloc(0)
        const text = buf.toString('utf8')
        const m = text.match(/filename="[^"]*"\r\nContent-Type: [^\r\n]*\r\n\r\n([\s\S]*?)\r\n--/)
        files.set(key, m ? m[1] : text)
        if (state.failUpload) return json(400, { statusCode: '400', error: 'Bad', message: 'fail' })
        return json(200, { Key: `${bucket}/${key}` })
      }
      if (method === 'GET') {
        if (!files.has(key)) return json(404, { error: 'not found' })
        return route.fulfill({ status: 200, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: files.get(key) })
      }
    }
    if (path.startsWith('/storage/v1/object/') && method === 'DELETE') return json(200, [])

    /* rpc */
    const rpc = path.match(/^\/rest\/v1\/rpc\/(\w+)$/)
    if (rpc) {
      const b = JSON.parse(req.postData() || '{}')
      if (rpc[1] === 'team_directory') return json(200, db.profiles.filter(p => p.account_type === 'team' && p.active !== false).map(p => ({ id: p.id, display_name: p.display_name, username: p.username })))
      if (rpc[1] === 'team_members') { if (state.noTeamMembers) return json(404, { code: 'PGRST202', message: 'no function' }); const admin = db.profiles.find(p => p.id === ME.id).team_role === 'admin'; return json(200, db.profiles.filter(p => p.account_type === 'team').map(p => ({ id: p.id, display_name: p.display_name, username: p.username, team_role: p.team_role, active: p.active, must_change_password: admin ? p.must_change_password : null, created_at: p.created_at }))) }
      if (rpc[1] === 'set_team_role') {
        const me = db.profiles.find(p => p.id === ME.id)
        if (me.team_role !== 'admin') return json(400, { code: 'P0001', message: 'Only an administrator can change roles.' })
        const t = db.profiles.find(p => p.id === b.p_user)
        if (!t) return json(400, { code: 'P0001', message: 'That person was not found.' })
        if (t.team_role === 'admin' && b.p_role !== 'admin' && db.profiles.filter(p => p.team_role === 'admin' && p.active).length <= 1) return json(400, { code: 'P0001', message: 'There must always be at least one active administrator.' })
        t.team_role = b.p_role
        return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })
      }
      if (rpc[1] === 'password_changed') { db.profiles.find(p => p.id === ME.id).must_change_password = false; return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }) }
      if (rpc[1] === 'create_work_session') { const id = uid(); db.work_sessions.push({ id, title: b.p_title, status: 'waiting', investigation_id: b.p_investigation ?? null, created_at: now() }); return json(200, { id, code: 'ABCDEF1234' }) }
      if (rpc[1] === 'rename_tag') {
        let n = 0
        for (const row of db[b.p_scope]) if (row.tags?.includes(b.p_old)) { n++; row.tags = [...new Set(row.tags.flatMap(x => (x === b.p_old ? (b.p_new ? [b.p_new] : []) : [x])))] }
        return json(200, n)
      }
      return json(404, { code: 'PGRST202', message: 'no function' })
    }

    /* tables */
    const tm = path.match(/^\/rest\/v1\/(\w+)$/)
    if (!tm) return json(404, { message: 'not found' })
    const table = tm[1]
    const rows = db[table]
    if (!rows) return json(404, { code: 'PGRST205', message: `no table ${table}` })
    const accept = req.headers()['accept'] ?? ''
    const prefer = req.headers()['prefer'] ?? ''
    const wantsObject = accept.includes('vnd.pgrst.object')
    const params = [...url.searchParams.entries()]

    const respond = (list, status = 200) => {
      if (wantsObject) return list.length === 1 ? json(status, list[0]) : json(406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' })
      return json(status, list)
    }

    if (method === 'GET' || method === 'HEAD') {
      let out = rows.filter(r => matches(r, params) && (table !== 'notifications' || r.user_id === ME.id))
      const total = out.length
      const order = url.searchParams.get('order')
      if (order) {
        const keys = order.split(',').map(k => k.split('.'))
        out = [...out].sort((a, b) => {
          for (const [col, dir] of keys) {
            const x = a[col], y = b[col]
            if (x == y) continue
            if (x == null) return 1
            if (y == null) return -1
            return (x < y ? -1 : 1) * (dir === 'desc' ? -1 : 1)
          }
          return 0
        })
      }
      const lim = url.searchParams.get('limit')
      if (lim) out = out.slice(0, Number(lim))
      const headers = prefer.includes('count=exact') ? { 'content-range': `0-${Math.max(0, out.length - 1)}/${total}` } : {}
      if (method === 'HEAD') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', ...(prefer.includes('count=exact') ? { 'content-range': `*/${total}` } : {}) } })
      if (wantsObject) return out.length === 1 ? json(200, out[0], headers) : json(406, { code: 'PGRST116', message: 'no rows' }, headers)
      return json(200, out, headers)
    }

    if (method === 'POST') {
      const body = JSON.parse(req.postData() || '[]')
      const list = Array.isArray(body) ? body : [body]
      const created = []
      for (const item of list) {
        const row = { ...(DEFAULTS[table]?.() ?? {}), ...item }
        if (!row.id && !PK[table]) row.id = uid()
        if (HAS_CREATED_BY.has(table) && !row.created_by) row.created_by = ME.id
        if (table === 'investigation_datasets' && !row.added_at) row.added_at = now()
        if (table === 'note_links') { row.added_at = row.added_at ?? now(); row.added_by = row.added_by ?? ME.id }
        if (table === 'investigation_sources' && !row.added_by) row.added_by = ME.id
        if (table === 'investigation_sources' && !row.added_at) row.added_at = now()
        if (table === 'investigation_members' && !row.added_at) row.added_at = now()
        if (table === 'activity') row.actor_id = ME.id
        if (!row.created_at && table !== 'investigation_members' && table !== 'investigation_sources' && !PK[table]) row.created_at = now()
        if (HAS_UPDATED.has(table) && !row.updated_at) row.updated_at = row.created_at
        if (state.failTable === table) return json(400, { code: '23514', message: 'check' })
        const pk = PK[table]
        if (pk && rows.some(r => pk.every(k => r[k] === row[k]))) {
          if (prefer.includes('ignore-duplicates')) continue
          if (prefer.includes('merge-duplicates')) { Object.assign(rows.find(r => pk.every(k => r[k] === row[k])), row); continue }
          return json(409, { code: '23505', message: 'duplicate' })
        }
        rows.push(row)
        created.push(row)
        if (table === 'investigations') db.investigation_members.push({ investigation_id: row.id, user_id: row.created_by, role: 'lead', added_at: now() })
        if (CHILD_OF_INV.has(table)) { const inv = db.investigations.find(i => i.id === row.investigation_id); if (inv) inv.updated_at = now() }
      }
      if (prefer.includes('return=representation')) return respond(created, 201)
      return route.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' } })
    }

    if (method === 'PATCH') {
      const patch = JSON.parse(req.postData() || '{}')
      const hit = rows.filter(r => matches(r, params))
      for (const r of hit) { Object.assign(r, patch); if (HAS_UPDATED.has(table)) r.updated_at = now(); if (CHILD_OF_INV.has(table)) { const inv = db.investigations.find(i => i.id === r.investigation_id); if (inv) inv.updated_at = now() } }
      if (prefer.includes('return=representation')) return respond(hit)
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })
    }

    if (method === 'DELETE') {
      const keep = rows.filter(r => !matches(r, params))
      const removed = rows.length - keep.length
      rows.length = 0
      rows.push(...keep)
      // cascades the database would do
      const cascade = (tbl, col, ids) => { db[tbl] = db[tbl].filter(r => !ids.includes(r[col])) }
      const gone = new Set(db[table].map(r => r.id))
      if (table === 'sources') { const ids = [...new Set(state.beforeSourceIds ?? [])]; void ids; db.investigation_sources = db.investigation_sources.filter(l => db.sources.some(s => s.id === l.source_id)); db.question_sources = db.question_sources.filter(l => db.sources.some(s => s.id === l.source_id)); db.finding_sources = db.finding_sources.filter(l => db.sources.some(s => s.id === l.source_id)) }
      if (table === 'datasets') { db.analyses = db.analyses.filter(a => db.datasets.some(d => d.id === a.dataset_id)); db.investigation_datasets = db.investigation_datasets.filter(l => db.datasets.some(d => d.id === l.dataset_id)) }
      if (table === 'investigation_notes') db.note_links = db.note_links.filter(l => db.investigation_notes.some(n => n.id === l.note_id))
      if (table === 'articles') { for (const t2 of ['article_versions', 'article_comments', 'article_reviews', 'article_claims', 'article_assets']) db[t2] = db[t2].filter(r => db.articles.some(a => a.id === r.article_id)) }
      if (table === 'research_questions') db.question_sources = db.question_sources.filter(l => db.research_questions.some(q => q.id === l.question_id))
      if (table === 'findings') db.finding_sources = db.finding_sources.filter(l => db.findings.some(f => f.id === l.finding_id))
      void cascade; void gone; void removed
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })
    }
    return json(405, {})
  })
}

module.exports = { makeDb, install, ME, OTHER }
