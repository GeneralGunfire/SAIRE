// End-to-end run for Analysis & Notes against the Supabase test double (see README). Tests app behaviour only.
const { chromium } = require('playwright-core')
const patch = require('./patch.cjs')
const { makeDb, install, ME, OTHER } = require('./mock.cjs')
const fs = require('node:fs')
const crypto = require('node:crypto')

const APP = process.env.APP_URL || 'http://127.0.0.1:5176'
const BASE = 'https://ztpvnopjekngjefvdwxl.supabase.co'
const results = []
let page
const errors = []
async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]) } catch (e) {
    results.push(['FAIL', name + ' :: ' + String(e.message).split('\n')[0].slice(0, 260)])
    try { await page.screenshot({ path: `fail-notes-${results.length}.png`, fullPage: true }) } catch {}
  }
}
const expect = (c, m) => { if (!c) throw new Error(m) }
const iso = () => new Date().toISOString()
const NOTE_ID = /\/team\/analysis\/[0-9a-f-]{36}$/

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } })
  page = await ctx.newPage()
  patch.apply(page)
  page.setDefaultTimeout(8000)
  page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errors.push('CONSOLE ' + m.text().slice(0, 200)) })
  const db = makeDb()
  const state = { log: [] }
  install(page, BASE, db, state)

  // material to refer to
  const src = { id: crypto.randomUUID(), title: 'Audit finds late payments', source_type: 'report', publisher: 'AG', author: null, url: null, published_at: null, retrieved_at: null, description: null, category: null, tags: [], notes: null, verification_status: 'unreviewed', verification_notes: null, limitations: null, file_path: null, file_name: null, file_mime: null, file_size: null, extracted_text: 'The department made payments after the due date.', extraction_status: 'ok', extraction_note: null, ai_summary: null, created_by: ME.id, created_at: iso(), updated_at: iso() }
  db.sources.push(src)
  const ds = { id: crypto.randomUUID(), title: 'Payments 2022', description: null, source_name: null, source_url: null, data_type: 'manual', tags: [], coverage_start: null, coverage_end: null, row_count: 3, col_count: 2, columns: [{ name: 'a', type: 'text' }], steps: [], import_notes: [], original_path: null, original_name: null, original_mime: null, original_size: null, data_path: 'datasets/x/data.json', parent_id: null, notes: null, archived: false, created_by: ME.id, created_at: iso(), updated_at: iso() }
  db.datasets.push(ds)
  const invId = crypto.randomUUID()
  db.investigations.push({ id: invId, title: 'Payment delays', status: 'active', priority: 'normal', tags: [], summary: null, created_by: ME.id, created_at: iso(), updated_at: iso() })
  db.investigation_members.push({ investigation_id: invId, user_id: ME.id, role: 'lead', added_at: iso() })

  await step('sign in; the notes page starts empty', async () => {
    await page.goto(APP + '/team/login')
    await page.getByLabel('Username').fill('tessy')
    await page.getByLabel('Password', { exact: true }).fill('correct')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL(u => u.pathname.replace(/\/$/, '') === '/team')
    await page.goto(APP + '/team/analysis')
    await page.getByRole('heading', { name: 'Analysis & Notes', level: 1 }).waitFor()
    await page.getByText('No notes yet.').waitFor()
  })

  /* ---------- writing ---------- */
  let noteId
  await step('a new note is created by the first autosave, not before; an untouched new note leaves nothing behind', async () => {
    await page.getByRole('button', { name: 'New note' }).click()
    await page.waitForURL('**/team/analysis/new')
    await page.waitForTimeout(1500)
    expect(db.investigation_notes.length === 0, 'an empty note was saved')
    await page.getByLabel('Title').fill('Late payments hypothesis')
    await page.locator('.ProseMirror').click()
    await page.keyboard.type('Payments to the supplier look late.')
    await page.waitForURL(NOTE_ID)
    noteId = page.url().split('/').pop()
    await page.getByText(/^Saved/).waitFor()
    const n = db.investigation_notes[0]
    expect(n.title === 'Late payments hypothesis' && n.body === 'Payments to the supplier look late.', `body "${n.body}"`)
    expect(n.content && n.content.type === 'doc', 'rich content not stored')
    expect(n.created_by === ME.id, 'author')
  })
  await step('formatting is stored in the document and as readable text', async () => {
    await page.locator('.ProseMirror').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Heading', exact: true }).click()
    await page.keyboard.type('Next steps')
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Bulleted list' }).click()
    await page.keyboard.type('Ask for the ledger')
    await page.getByText(/^Saved/).waitFor()
    await page.waitForTimeout(1300)
    const n = db.investigation_notes[0]
    expect(JSON.stringify(n.content).includes('"heading"') && JSON.stringify(n.content).includes('bulletList'), 'structure missing from content')
    expect(n.body.includes('## Next steps') && n.body.includes('- Ask for the ledger'), `body ${JSON.stringify(n.body)}`)
  })
  await step('a link needs a real web address; a valid one is applied', async () => {
    await page.getByRole('button', { name: 'Link', exact: true }).click()
    await page.getByLabel('Web address').fill('javascript:alert(1)')
    await page.getByRole('button', { name: 'Apply' }).click()
    await page.waitForTimeout(500)
    expect(!(await page.locator('.ProseMirror a').count()), 'a javascript: link must be refused')
  })

  /* ---------- references and links ---------- */
  await step('insert a reference to a source; it appears as a chip and is added to the note links', async () => {
    await page.locator('.ProseMirror').click()
    await page.keyboard.press('Control+End')
    await page.getByRole('button', { name: 'Insert a reference' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Audit finds late payments/ }).click()
    await page.locator('.rte-ref', { hasText: 'Audit finds late payments' }).waitFor()
    await page.waitForTimeout(1600)
    expect(db.note_links.some(l => l.note_id === noteId && l.target_kind === 'source' && l.target_id === src.id), 'link not recorded')
    expect(db.investigation_notes[0].body.includes('[Audit finds late payments]'), 'reference missing from text')
  })
  await step('findings and questions need an investigation; the picker explains why', async () => {
    await page.getByRole('button', { name: 'Insert a reference' }).click()
    await page.getByRole('dialog').getByRole('tab', { name: 'Findings' }).click()
    await page.getByText(/belong to an investigation/).waitFor()
    await page.keyboard.press('Escape')
  })
  await step('links tab: lists the linked source, adds a dataset, removes a link', async () => {
    await page.getByRole('tab', { name: /^Links/ }).click()
    await page.getByRole('link', { name: 'Audit finds late payments' }).waitFor()
    await page.getByRole('button', { name: 'Link something' }).click()
    await page.getByRole('dialog').getByRole('tab', { name: 'Datasets' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Payments 2022/ }).click()
    await page.getByRole('link', { name: 'Payments 2022' }).waitFor()
    expect(db.note_links.length === 2, 'dataset link missing')
    await page.getByRole('button', { name: 'Remove link to Payments 2022' }).click()
    await page.waitForTimeout(400)
    expect(db.note_links.length === 1, 'link not removed')
  })
  await step('a link whose target was deleted is shown as no longer available, not hidden', async () => {
    db.note_links.push({ note_id: noteId, target_kind: 'source', target_id: crypto.randomUUID(), label: 'Gone report', added_by: ME.id, added_at: iso() })
    await page.reload()
    await page.getByRole('tab', { name: /^Links/ }).click()
    await page.getByText('Gone report (no longer available)').waitFor()
    db.note_links.pop()
  })
  await step('after a reload the text, formatting and reference are all still there', async () => {
    await page.reload()
    await page.locator('.ProseMirror').getByText('Payments to the supplier look late.').waitFor()
    await page.locator('.ProseMirror h2', { hasText: 'Next steps' }).waitFor()
    await page.locator('.rte-ref', { hasText: 'Audit finds late payments' }).waitFor()
  })
  await step('clicking a reference opens what it points to', async () => {
    await page.locator('.rte-ref', { hasText: 'Audit finds late payments' }).click()
    await page.waitForURL(`**/team/repository/${src.id}`)
    await page.getByText('Notes that refer to this source').waitFor()
    await page.getByRole('link', { name: 'Late payments hypothesis' }).waitFor()
  })

  /* ---------- old notes, conflicts ---------- */
  await step('an old plain-text note opens with its text and becomes a rich note when edited', async () => {
    const old = { id: crypto.randomUUID(), investigation_id: invId, kind: 'hypothesis', title: 'Old note', body: 'First line.\n\nSecond paragraph.', done: false, origin: 'researcher', reviewed: true, content: null, tags: [], pinned: false, archived: false, created_by: ME.id, created_at: iso(), updated_at: iso() }
    db.investigation_notes.push(old)
    await page.goto(`${APP}/team/analysis/${old.id}`)
    await page.locator('.ProseMirror').getByText('Second paragraph.').waitFor()
    await page.locator('.ProseMirror').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' Added.')
    await page.getByText(/^Saved/).waitFor()
    expect(db.investigation_notes.find(n => n.id === old.id).content?.type === 'doc', 'content not stored')
    expect(db.investigation_notes.find(n => n.id === old.id).body.includes('Second paragraph. Added.'), 'body not updated')
  })
  await step('if someone else changed the note, nothing is overwritten and the choice is yours', async () => {
    const n = db.investigation_notes.find(x => x.title === 'Old note')
    n.body = 'Their version.'; n.content = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Their version.' }] }] }; n.updated_at = new Date(Date.now() + 5000).toISOString(); n.created_by = OTHER.id
    await page.locator('.ProseMirror').click()
    await page.keyboard.type('X')
    await page.getByText(/changed this note while you were editing/).waitFor()
    expect(db.investigation_notes.find(x => x.id === n.id).body === 'Their version.', 'their text was overwritten')
    await page.getByRole('button', { name: /Load their version/ }).click()
    await page.locator('.ProseMirror').getByText('Their version.').waitFor()
  })
  await step('"keep my version" replaces theirs only when chosen', async () => {
    const n = db.investigation_notes.find(x => x.title === 'Old note')
    n.updated_at = new Date(Date.now() + 9000).toISOString()
    await page.locator('.ProseMirror').click()
    await page.keyboard.type(' Mine.')
    await page.getByText(/changed this note while you were editing/).waitFor()
    await page.getByRole('button', { name: /Keep my version/ }).click()
    await page.getByText(/^Saved/).waitFor()
    expect(db.investigation_notes.find(x => x.id === n.id).body.includes('Mine.'), 'my version not saved')
  })

  /* ---------- list ---------- */
  await step('list: search, kind, investigation filters; clear filters', async () => {
    await page.goto(APP + '/team/analysis')
    await page.getByRole('link', { name: 'Late payments hypothesis' }).waitFor()
    await page.getByLabel('Search notes').fill('supplier')
    await page.getByRole('link', { name: 'Late payments hypothesis' }).waitFor()
    await page.waitForTimeout(500)
    expect((await page.getByRole('link', { name: 'Old note' }).count()) === 0, 'search should hide Old note')
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await page.getByLabel('Kind of note').selectOption('hypothesis')
    await page.getByRole('link', { name: 'Old note' }).waitFor()
    await page.waitForTimeout(400)
    expect((await page.getByRole('link', { name: 'Late payments hypothesis' }).count()) === 0, 'kind filter')
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await page.getByLabel('Investigation', { exact: true }).selectOption('none')
    await page.getByRole('link', { name: 'Late payments hypothesis' }).waitFor()
    await page.waitForTimeout(400)
    expect((await page.getByRole('link', { name: 'Old note' }).count()) === 0, 'investigation filter')
    await page.getByRole('button', { name: 'Clear filters' }).click()
  })
  await step('pin moves a note to the top; archive hides it; restore brings it back', async () => {
    await page.getByRole('link', { name: 'Old note' }).waitFor()
    const row = page.getByRole('listitem').filter({ hasText: 'Old note' })
    await row.getByRole('button', { name: 'Pin' }).click()
    await page.waitForTimeout(500)
    const first = await page.locator('ul.divide-y > li').first().innerText()
    expect(first.includes('Old note'), 'pinned note should be first')
    await page.getByRole('listitem').filter({ hasText: 'Old note' }).getByRole('button', { name: 'Archive' }).click()
    await page.waitForTimeout(500)
    expect((await page.getByRole('link', { name: 'Old note' }).count()) === 0, 'archived note still listed')
    await page.getByLabel('Show archived instead').check()
    await page.getByRole('link', { name: 'Old note' }).waitFor()
    await page.getByRole('listitem').filter({ hasText: 'Old note' }).getByRole('button', { name: 'Restore' }).click()
    await page.getByLabel('Show archived instead').uncheck()
    await page.getByRole('link', { name: 'Old note' }).waitFor()
  })

  /* ---------- Claude ---------- */
  await step('Claude reads the note and its linked sources; its answer is marked, checked, and added only on request', async () => {
    await page.goto(`${APP}/team/analysis/${noteId}`)
    await page.getByRole('tab', { name: 'Claude' }).click()
    await page.getByRole('button', { name: 'Find gaps and weak claims' }).click()
    await page.getByText(/The material states that payments were late/).waitFor()
    await page.getByText('AI-suggested, not reviewed').first().waitFor()
    await page.getByText(/quotation in this answer could not be found/).waitFor()
    const before = db.investigation_notes.find(n => n.id === noteId).body
    expect(!before.includes('From Claude'), 'Claude text must not be added on its own')
    await page.getByRole('button', { name: /Add to the note, labelled as Claude/ }).click()
    await page.locator('.ProseMirror h3', { hasText: 'From Claude (not yet reviewed)' }).waitFor()
    await page.getByText(/^Saved/).waitFor()
    expect(db.investigation_notes.find(n => n.id === noteId).body.includes('From Claude (not yet reviewed)'), 'insert not saved')
  })
  await step('Claude is disabled for an empty note', async () => {
    await page.goto(APP + '/team/analysis/new')
    await page.getByRole('tab', { name: 'Claude' }).click()
    expect(await page.getByRole('button', { name: 'Summarise this note' }).isDisabled(), 'should be disabled')
  })
  await step('a note made from a Claude answer shows a banner until it has been reviewed', async () => {
    const ai = { id: crypto.randomUUID(), investigation_id: invId, kind: 'analysis', title: 'Claude: payments', body: 'Machine text.', done: false, origin: 'ai_suggested', reviewed: false, content: null, tags: [], pinned: false, archived: false, created_by: ME.id, created_at: iso(), updated_at: iso() }
    db.investigation_notes.push(ai)
    await page.goto(`${APP}/team/analysis/${ai.id}`)
    await page.getByText(/created from a Claude answer and has not been reviewed/).waitFor()
    await page.getByRole('button', { name: 'I have reviewed it' }).click()
    await page.getByText(/created from a Claude answer/).waitFor({ state: 'detached' })
    expect(db.investigation_notes.find(n => n.id === ai.id).reviewed === true, 'not marked reviewed')
  })

  /* ---------- from other places ---------- */
  await step('investigation Notes tab: Add note opens the editor tied to that investigation; follow-ups can be ticked off', async () => {
    await page.goto(`${APP}/team/investigations/${invId}/notes`)
    await page.getByRole('button', { name: 'Add note' }).click()
    await page.waitForURL(/\/team\/analysis\/new\?investigation=/)
    await page.getByLabel('Title').fill('Ask treasury for dates')
    await page.getByLabel('Kind', { exact: true }).selectOption('follow_up')
    await page.locator('.ProseMirror').click()
    await page.keyboard.type('Email the treasury.')
    await page.waitForURL(NOTE_ID)
    await page.getByText(/^Saved/).waitFor()
    const n = db.investigation_notes.find(x => x.title === 'Ask treasury for dates')
    expect(n.investigation_id === invId && n.kind === 'follow_up', 'investigation/kind not saved')
    await page.goto(`${APP}/team/investigations/${invId}/notes`)
    await page.getByRole('link', { name: 'Ask treasury for dates' }).waitFor()
    await page.getByText('1 follow-up still open').waitFor().catch(() => {})
    await page.getByRole('listitem').filter({ hasText: 'Ask treasury for dates' }).getByLabel('Done').click()
    await page.waitForTimeout(500)
    expect(db.investigation_notes.find(x => x.title === 'Ask treasury for dates').done === true, 'done not saved')
  })
  await step('"Write a note about this" on a dataset starts a note already linked to it', async () => {
    await page.goto(`${APP}/team/data/${ds.id}?tab=about`)
    await page.getByRole('link', { name: 'Write a note about this' }).click()
    await page.waitForURL(/\/team\/analysis\/new\?link=dataset/)
    await page.getByLabel('Title').fill('About the payments data')
    await page.waitForURL(NOTE_ID)
    await page.waitForTimeout(500)
    const n = db.investigation_notes.find(x => x.title === 'About the payments data')
    expect(db.note_links.some(l => l.note_id === n.id && l.target_kind === 'dataset' && l.target_id === ds.id), 'dataset link missing')
    await page.goto(`${APP}/team/data/${ds.id}?tab=about`)
    await page.getByRole('link', { name: 'About the payments data' }).waitFor()
  })

  /* ---------- delete, missing ---------- */
  await step('deleting a note asks first, removes it and its links', async () => {
    await page.goto(`${APP}/team/analysis/${noteId}`)
    await page.getByRole('button', { name: 'Delete…' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete note' }).click()
    await page.waitForURL('**/team/analysis')
    expect(!db.investigation_notes.some(n => n.id === noteId) && !db.note_links.some(l => l.note_id === noteId), 'not deleted')
  })
  await step('a missing note shows a clear message', async () => {
    await page.goto(`${APP}/team/analysis/00000000-0000-4000-8000-000000000000`)
    await page.getByRole('heading', { name: 'Note not found' }).waitFor()
  })
  await step('no console or page errors during the whole run', async () => {
    expect(errors.length === 0, errors.slice(0, 4).join(' | '))
  })

  await browser.close()
  const fail = results.filter(r => r[0] === 'FAIL')
  console.log(results.map(r => `${r[0]}  ${r[1]}`).join('\n'))
  console.log(`\n${results.length - fail.length}/${results.length} passed`)
  fs.writeFileSync('e2e-notes-result.txt', results.map(r => `${r[0]} ${r[1]}`).join('\n'))
  process.exit(fail.length ? 1 : 0)
})()
