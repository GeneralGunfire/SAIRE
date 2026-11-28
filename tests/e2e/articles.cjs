// End-to-end run for Article Studio against the Supabase test double (see README). Tests app behaviour only.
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
    try { await page.screenshot({ path: `fail-articles-${results.length}.png`, fullPage: true }) } catch {}
  }
}
const expect = (c, m) => { if (!c) throw new Error(m) }
const iso = () => new Date().toISOString()
const ART_ID = /\/team\/studio\/[0-9a-f-]{36}$/

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: APP }).catch(() => {})
  page = await ctx.newPage()
  patch.apply(page)
  page.setDefaultTimeout(8000)
  page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errors.push('CONSOLE ' + m.text().slice(0, 200)) })
  const db = makeDb()
  const state = { log: [] }
  install(page, BASE, db, state)

  const src = { id: crypto.randomUUID(), title: 'Audit finds late payments', source_type: 'report', publisher: 'Auditor-General', author: null, url: 'https://example.org/audit', published_at: '2024-03-12', retrieved_at: null, description: null, category: null, tags: [], notes: null, verification_status: 'unreviewed', verification_notes: null, limitations: null, file_path: null, file_name: null, file_mime: null, file_size: null, extracted_text: 'The department made payments after the due date.', extraction_status: 'ok', extraction_note: null, ai_summary: null, created_by: ME.id, created_at: iso(), updated_at: iso() }
  db.sources.push(src)
  const invId = crypto.randomUUID()
  db.investigations.push({ id: invId, title: 'Payment delays', status: 'active', priority: 'normal', tags: [], summary: null, created_by: ME.id, created_at: iso(), updated_at: iso() })
  db.investigation_members.push({ investigation_id: invId, user_id: ME.id, role: 'lead', added_at: iso() })

  let aid
  const open = async (tab) => { await page.goto(`${APP}/team/studio/${aid}`); if (tab) await page.getByRole('tab', { name: new RegExp('^' + tab) }).click() }
  const art = () => db.articles.find(a => a.id === aid)

  await step('sign in; Article Studio starts empty with the stage counts', async () => {
    await page.goto(APP + '/team/login')
    await page.getByLabel('Username').fill('tessy')
    await page.getByLabel('Password', { exact: true }).fill('correct')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL(u => u.pathname.replace(/\/$/, '') === '/team')
    await page.goto(APP + '/team/studio')
    await page.getByRole('heading', { name: 'Article Studio', level: 1 }).waitFor()
    await page.getByText('No articles yet.').waitFor()
    await page.getByRole('button', { name: /^Drafting 0/ }).waitFor()
  })

  /* ---------- writing ---------- */
  await step('an article is created by the first autosave; nothing is saved while it is empty', async () => {
    await page.getByRole('button', { name: 'New article' }).click()
    await page.waitForURL('**/team/studio/new')
    await page.waitForTimeout(1500)
    expect(db.articles.length === 0, 'an empty article was saved')
    await page.getByLabel('Title', { exact: true }).fill('Why payments ran late')
    await page.locator('.ProseMirror').click()
    await page.keyboard.type('The department paid suppliers late.')
    await page.waitForURL(ART_ID)
    aid = page.url().split('/').pop()
    await page.getByText(/^Saved/).waitFor()
    expect(art().title === 'Why payments ran late' && art().status === 'idea' && art().body === 'The department paid suppliers late.', 'saved fields')
    expect(art().created_by === ME.id, 'author')
  })
  await step('citing a source shows a numbered count; the chip stays after a reload', async () => {
    await page.locator('.ProseMirror').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' The audit says so ')
    await page.getByRole('button', { name: 'Insert a reference' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Audit finds late payments/ }).click()
    await page.getByText('1 reference cited').waitFor()
    await page.getByText(/^Saved/).waitFor()
    await page.waitForTimeout(1500)
    await page.reload()
    await page.locator('.rte-ref', { hasText: 'Audit finds late payments' }).waitFor()
  })
  await step('status only moves along allowed steps and each move leaves a version', async () => {
    const opts = await page.getByLabel('Move the article to').optionTexts()
    expect(opts.includes('Drafting') && !opts.includes('In review') && !opts.includes('Published'), `offered: ${opts.join(',')}`)
    await page.getByLabel('Move the article to').selectOption('drafting')
    await page.getByText('Drafting', { exact: true }).first().waitFor()
    await page.waitForTimeout(500)
    expect(art().status === 'drafting', 'status not saved')
    expect(db.article_versions.some(v => v.article_id === aid && v.reason === 'status'), 'no version for the move')
  })
  await step('a pin/archive style change does not make the next autosave look like a conflict', async () => {
    await page.getByRole('button', { name: 'Archive' }).click()
    await page.getByRole('button', { name: 'Restore from archive' }).waitFor()
    await page.getByRole('button', { name: 'Restore from archive' }).click()
    await page.getByRole('button', { name: 'Archive' }).waitFor()
    await page.locator('.ProseMirror').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' More.')
    await page.getByText(/^Saved/).waitFor()
    expect(!(await page.getByText(/changed this article while/).count()), 'false conflict')
  })

  /* ---------- evidence ---------- */
  await step('claims: add one, set its status and evidence; supported with no evidence is flagged', async () => {
    await page.getByRole('tab', { name: /^Evidence/ }).click()
    await page.getByLabel('New claim').fill('Payments were made after the due date.')
    await page.getByRole('button', { name: 'Add claim' }).click()
    await page.getByText('Payments were made after the due date.').first().waitFor()
    await page.getByLabel('Status of this claim').selectOption('supported')
    await page.getByText(/Marked supported, but no evidence is listed/).waitFor()
    await page.getByRole('button', { name: 'Add evidence' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Audit finds late payments/ }).click()
    await page.getByText(/Marked supported, but no evidence/).waitFor({ state: 'detached' })
    expect(db.article_claims[0].refs.length === 1 && db.article_claims[0].status === 'supported', 'claim not saved')
  })
  await step('Claude suggests claims; they are marked as unreviewed until you keep them', async () => {
    await page.getByRole('button', { name: 'Suggest claims from the text' }).click()
    await page.getByText('The minister approved everything personally.').waitFor()
    await page.getByText('AI-suggested, not reviewed').first().waitFor()
    expect(db.article_claims.length === 2 && db.article_claims[1].origin === 'ai_suggested' && db.article_claims[1].reviewed === false, 'AI claim must start unreviewed')
    await page.getByRole('button', { name: 'Keep this claim' }).click()
    await page.waitForTimeout(400)
    expect(db.article_claims[1].reviewed === true, 'not marked reviewed')
  })
  await step('claim check: Claude reports, you decide; a quotation not in the source is flagged; nothing changes until you accept', async () => {
    await page.getByRole('button', { name: 'Check against the linked sources' }).click()
    await page.getByText('Claude found support in the sources').waitFor()
    await page.getByText(/this wording was not found in the source/).waitFor()
    await page.getByText('Claude found nothing about this in the sources').waitFor()
    expect(db.article_claims[1].status === 'unchecked', 'must not change status by itself')
    await page.getByRole('button', { name: /Accept: not supported/ }).click()
    await page.waitForTimeout(400)
    expect(db.article_claims[1].status === 'unsupported', 'accept should set the status')
  })

  /* ---------- comments ---------- */
  await step('comments: quote a passage, comment, reply, resolve; resolved comments are hidden but kept', async () => {
    await page.getByRole('tab', { name: /^Comments/ }).click()
    await page.locator('.ProseMirror').click()
    await page.keyboard.press('Control+a')
    await page.getByRole('button', { name: 'Quote the selected text' }).click()
    await page.getByLabel('Remove the quoted passage').waitFor()
    await page.getByLabel('New comment').fill('Which suppliers?')
    await page.getByRole('button', { name: 'Comment', exact: true }).click()
    await page.getByText('Which suppliers?').waitFor()
    expect(db.article_comments[0].quote && db.article_comments[0].quote.includes('The department'), 'quote not kept')
    await page.getByRole('button', { name: 'Reply', exact: true }).click()
    await page.getByLabel('Reply', { exact: true }).fill('The large three.')
    await page.getByRole('button', { name: 'Reply', exact: true }).last().click()
    await page.getByText('The large three.').waitFor()
    await page.getByRole('tab', { name: /^Comments \(1\)/ }).waitFor()
    await page.getByRole('button', { name: 'Resolve' }).click()
    await page.getByText('No open comments.').waitFor()
    expect(db.article_comments.length === 2 && db.article_comments[0].resolved === true, 'resolved comment should be kept')
    await page.getByLabel(/Show 1 resolved/).check()
    await page.getByText('Which suppliers?').waitFor()
  })

  /* ---------- versions ---------- */
  await step('versions: save one by name, change the text, compare with now, restore (current text is saved first)', async () => {
    await page.getByRole('tab', { name: 'Versions' }).click()
    await page.getByLabel('Name for this version').fill('First full draft')
    await page.getByRole('button', { name: 'Save version' }).click()
    await page.getByText('First full draft').waitFor()
    const savedBody = art().body
    await page.locator('.ProseMirror').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('A brand new paragraph.')
    await page.getByText(/^Saved/).waitFor()
    await page.waitForTimeout(500)
    await page.getByRole('listitem').filter({ hasText: 'First full draft' }).getByRole('button', { name: 'Compare with now' }).click()
    await page.getByRole('dialog').getByText(/1 paragraph added since, 0 removed/).waitFor()
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).last().click()
    const before = db.article_versions.length
    await page.getByRole('listitem').filter({ hasText: 'First full draft' }).getByRole('button', { name: 'Restore' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Restore' }).click()
    await page.waitForTimeout(800)
    expect(art().body === savedBody, 'restore did not bring the text back')
    expect(db.article_versions.length === before + 1 && db.article_versions.at(-1).reason === 'before_restore' && db.article_versions.at(-1).body.includes('brand new paragraph'), 'current text was not kept before restoring')
    await page.locator('.ProseMirror').getByText('A brand new paragraph.').waitFor({ state: 'detached' })
  })

  /* ---------- review ---------- */
  await step('review: the author cannot review their own article; sending freezes the exact text and locks editing', async () => {
    await page.getByRole('tab', { name: 'Review' }).click()
    expect(await page.getByRole('button', { name: 'Send for review' }).isDisabled(), 'needs a reviewer')
    const opts = await page.getByLabel('Reviewer', { exact: true }).optionTexts()
    expect(!opts.some(o => o.includes('Tessy')), 'the author must not be offered as reviewer')
    await page.getByLabel('Reviewer', { exact: true }).selectOption({ label: 'Rajen' })
    await page.getByLabel('Note to the reviewer').fill('Please check the numbers.')
    await page.getByRole('button', { name: 'Send for review' }).click()
    await page.getByText(/Waiting for Rajen/).waitFor()
    expect(art().status === 'review', 'status')
    const rev = db.article_reviews.find(r => r.decision === 'requested')
    expect(rev && rev.reviewer === OTHER.id && rev.version_id, 'review request not recorded with a version')
    expect(db.article_versions.find(v => v.id === rev.version_id).body === art().body, 'the reviewed version must equal the text')
    await page.getByText(/in review, so its text is locked/).waitFor()
    expect(await page.locator('.ProseMirror').getAttribute('contenteditable') === 'false', 'editor should be read-only')
    await page.getByText(/You wrote this, so someone else must review it/).waitFor()
  })
  await step('review: a reviewer cannot approve text that changed after the request', async () => {
    const a = art()
    a.created_by = OTHER.id; db.article_reviews.find(r => r.decision === 'requested').reviewer = ME.id
    const original = a.body
    a.body = original + ' Sneaky edit.'
    await open('Review')
    await page.getByLabel('Your review').fill('Looks good')
    await page.getByRole('button', { name: 'Approve this text' }).click()
    await page.getByText(/text has changed since the review was requested/).waitFor()
    expect(art().status === 'review', 'must stay in review')
    a.body = original
  })
  await step('review: asking for changes needs a reason; the article then needs changes', async () => {
    await open('Review')
    await page.getByRole('button', { name: 'Ask for changes' }).click()
    await page.getByText('Say what needs to change.').waitFor()
    await page.getByLabel('Your review').fill('Name the suppliers.')
    await page.getByRole('button', { name: 'Ask for changes' }).click()
    await page.getByText(/Changes requested by You/).waitFor()
    expect(art().status === 'revision', 'status')
  })
  await step('review: approval records the version, and publishing is blocked while a claim is unsupported', async () => {
    const a = art()
    a.created_by = ME.id
    await open('Review')
    await page.getByLabel('Reviewer', { exact: true }).selectOption({ label: 'Rajen' })
    await page.getByRole('button', { name: 'Send for review' }).click()
    await page.getByText(/Waiting for Rajen/).waitFor()
    a.created_by = OTHER.id; db.article_reviews.find(r => r.decision === 'requested' && r.reviewer === OTHER.id).reviewer = ME.id
    await open('Review')
    await page.getByRole('button', { name: 'Approve this text' }).click()
    await page.getByText(/Approved by You/).waitFor()
    expect(art().status === 'approved', 'status')
    await page.getByText(/1 claim is marked not supported or disputed/).waitFor()
    expect(await page.getByRole('button', { name: 'Publish', exact: true }).isDisabled(), 'publish must be blocked')
  })
  await step('publishing: after fixing the claim, warnings are listed and must be accepted; publishing freezes a version', async () => {
    db.article_claims.find(c => c.status === 'unsupported').status = 'unchecked'
    await open('Review')
    await page.getByText(/1 claim has not been checked/).waitFor()
    await page.getByText(/It has no summary/).waitFor()
    await page.getByRole('button', { name: 'Publish', exact: true }).click()
    await page.getByRole('dialog').getByText('Publish with open warnings?').waitFor()
    await page.getByRole('dialog').getByRole('button', { name: 'Publish anyway' }).click()
    await page.getByText(/^Published /).waitFor()
    expect(art().status === 'published' && art().published_at, 'not published')
    expect(db.article_versions.some(v => v.label === 'Published'), 'no published version')
  })
  await step('a published article is locked until reopened for changes', async () => {
    await page.getByText(/This article is published/).waitFor()
    await page.getByRole('button', { name: 'Reopen for changes' }).click()
    await page.getByText(/Needs changes/).first().waitFor()
    expect(art().status === 'revision', 'status')
  })

  /* ---------- export ---------- */
  await step('export: Markdown has the title, text, numbered citation and a References list with the source details', async () => {
    art().created_by = ME.id
    await open('Export')
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Markdown', exact: true }).click()])
    expect(dl.suggestedFilename() === 'Why-payments-ran-late.md', dl.suggestedFilename())
    const text = fs.readFileSync(await dl.path(), 'utf8')
    expect(text.startsWith('# Why payments ran late'), 'title')
    expect(text.includes('The department paid suppliers late.') && text.includes('[1]'), 'text/citation')
    expect(text.includes('## References') && text.includes('1. Audit finds late payments. Auditor-General, 2024-03-12. https://example.org/audit'), `references: ${text.slice(-200)}`)
  })
  await step('export: HTML is a complete page with a linked citation', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'HTML', exact: true }).click()])
    const text = fs.readFileSync(await dl.path(), 'utf8')
    expect(text.startsWith('<!doctype html>') && text.includes('href="#ref-1"') && text.includes('id="ref-1"'), 'html')
  })

  /* ---------- claude ---------- */
  await step('Claude critiques the article; adding its text first saves a version and labels it as unreviewed', async () => {
    await page.goto(`${APP}/team/studio/${aid}`)
    await page.getByRole('tab', { name: 'Claude' }).click()
    await page.getByRole('button', { name: 'Critique the argument' }).click()
    await page.getByText(/The material states that payments were late/).waitFor()
    await page.getByText('AI-suggested, not reviewed').first().waitFor()
    expect(!art().body.includes('From Claude'), 'must not be added on its own')
    const before = db.article_versions.length
    await page.getByRole('button', { name: /Add to the article, labelled as Claude/ }).click()
    await page.locator('.ProseMirror h3', { hasText: 'From Claude (not yet reviewed)' }).waitFor()
    await page.getByText(/^Saved/).waitFor()
    expect(db.article_versions.length === before + 1 && db.article_versions.at(-1).reason === 'before_claude', 'no version before the insert')
  })

  /* ---------- lists ---------- */
  await step('list: stage counts, search, filter by stage, investigation filter; the Writing tab links to articles', async () => {
    art().investigation_id = invId
    await page.goto(APP + '/team/studio')
    await page.getByRole('link', { name: 'Why payments ran late' }).waitFor()
    await page.getByRole('button', { name: /^Needs changes 1/ }).waitFor()
    await page.getByLabel('Search articles').fill('zzz')
    await page.getByText('No articles match.').waitFor()
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await page.getByRole('button', { name: /^Needs changes/ }).click()
    await page.getByRole('link', { name: 'Why payments ran late' }).waitFor()
    await page.getByRole('button', { name: /^Needs changes/ }).click()
    await page.goto(`${APP}/team/investigations/${invId}/writing`)
    await page.getByRole('link', { name: 'Why payments ran late' }).waitFor()
    await page.getByRole('link', { name: 'Start an article' }).click()
    await page.waitForURL(/\/team\/studio\/new\?investigation=/)
    await page.getByLabel('Title', { exact: true }).fill('Second article')
    await page.waitForURL(ART_ID)
    await page.waitForTimeout(600)
    expect(db.articles.find(a => a.title === 'Second article').investigation_id === invId, 'investigation not set')
  })

  /* ---------- conflicts, delete, missing ---------- */
  await step('if someone else changed the article, nothing is overwritten and the choice is yours', async () => {
    const second = db.articles.find(a => a.title === 'Second article')
    await page.locator('.ProseMirror').click()
    await page.keyboard.type('mine')
    await page.getByText(/^Saved/).waitFor()
    second.body = 'Their text.'; second.updated_at = new Date(Date.now() + 5000).toISOString()
    await page.locator('.ProseMirror').click()
    await page.keyboard.type('X')
    await page.getByText(/changed this article while you were editing/).waitFor()
    expect(second.body === 'Their text.', 'overwritten')
  })
  await step('archive hides an article from the main list; deleting removes its versions, comments, claims and reviews', async () => {
    await page.goto(`${APP}/team/studio/${aid}`)
    await page.getByRole('button', { name: 'Archive' }).click()
    await page.getByRole('button', { name: 'Restore from archive' }).waitFor()
    await page.goto(APP + '/team/studio')
    await page.getByText('Second article').first().waitFor()
    expect(!(await page.locator('body').innerText()).includes('Why payments ran late'), 'archived article still listed')
    await page.goto(`${APP}/team/studio/${aid}`)
    await page.getByRole('button', { name: 'Delete…' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete article' }).click()
    await page.waitForURL('**/team/studio')
    expect(!db.articles.some(a => a.id === aid) && !db.article_versions.some(v => v.article_id === aid) && !db.article_claims.some(c => c.article_id === aid) && !db.article_comments.some(c => c.article_id === aid) && !db.article_reviews.some(c => c.article_id === aid), 'not cascaded')
  })
  await step('a missing article shows a clear message', async () => {
    await page.goto(`${APP}/team/studio/00000000-0000-4000-8000-000000000000`)
    await page.getByRole('heading', { name: 'Article not found' }).waitFor()
  })
  await step('no console or page errors during the whole run', async () => {
    expect(errors.length === 0, errors.slice(0, 4).join(' | '))
  })

  await browser.close()
  const fail = results.filter(r => r[0] === 'FAIL')
  console.log(results.map(r => `${r[0]}  ${r[1]}`).join('\n'))
  console.log(`\n${results.length - fail.length}/${results.length} passed`)
  fs.writeFileSync('e2e-articles-result.txt', results.map(r => `${r[0]} ${r[1]}`).join('\n'))
  process.exit(fail.length ? 1 : 0)
})()
