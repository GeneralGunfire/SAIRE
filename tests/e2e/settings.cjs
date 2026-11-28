// End-to-end run for Settings against the Supabase test double (see README). Tests app behaviour only.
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
    try { await page.screenshot({ path: `fail-settings-${results.length}.png`, fullPage: true }) } catch {}
  }
}
const expect = (c, m) => { if (!c) throw new Error(m) }
const iso = () => new Date().toISOString()

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true })
  page = await ctx.newPage()
  patch.apply(page)
  page.setDefaultTimeout(8000)
  page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errors.push('CONSOLE ' + m.text().slice(0, 200)) })
  const db = makeDb()
  const state = { log: [] }
  install(page, BASE, db, state)
  const me = () => db.profiles.find(p => p.id === ME.id)
  const login = async (pw = 'correct') => {
    await page.goto(APP + '/team/login')
    await page.getByLabel('Username').fill('tessy')
    await page.getByLabel('Password', { exact: true }).fill(pw)
    await page.getByRole('button', { name: 'Sign in' }).click()
  }

  await step('settings shows who you are, your role, and what is set by an administrator', async () => {
    await login()
    await page.waitForURL(u => u.pathname.replace(/\/$/, '') === '/team')
    await page.getByRole('navigation', { name: 'Team' }).getByRole('link', { name: 'Settings' }).click()
    await page.getByRole('heading', { name: 'Settings', level: 1 }).waitFor()
    await page.getByText('tessy', { exact: true }).waitFor()
    await page.getByText('Administrator', { exact: true }).first().waitFor()
  })
  await step('changing your name saves it and shows it across the workspace', async () => {
    await page.getByLabel('Name', { exact: true }).fill('Tessy C')
    await page.getByRole('button', { name: 'Save name' }).click()
    await page.getByText('Saved.').waitFor()
    expect(me().display_name === 'Tessy C', 'not saved')
    await page.getByText('Tessy C', { exact: true }).first().waitFor()
  })

  /* ---------- appearance ---------- */
  await step('text size applies at once and is remembered after a reload', async () => {
    const base = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))
    await page.getByLabel('Text size').selectOption('larger')
    const big = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))
    expect(big > base * 1.15, `font ${base} -> ${big}`)
    expect(db.user_settings[0].text_size === 'larger', 'not saved to the database')
    await page.reload()
    await page.getByRole('heading', { name: 'Settings', level: 1 }).waitFor()
    const after = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))
    expect(after === big, 'not remembered')
    await page.getByLabel('Text size').selectOption('normal')
  })
  await step('reduce motion turns animations off for the whole page', async () => {
    await page.getByLabel(/Reduce motion/).check()
    expect((await page.evaluate(() => document.documentElement.dataset.motion)) === 'reduced', 'attribute missing')
    const dur = await page.evaluate(() => getComputedStyle(document.querySelector('button')).transitionDuration)
    expect(/^0\.0*1?m?s|1e-05s|0s/.test(dur) || parseFloat(dur) < 0.001, `transition ${dur}`)
    await page.getByLabel(/Reduce motion/).uncheck()
    expect((await page.evaluate(() => document.documentElement.dataset.motion)) === undefined, 'attribute still set')
  })
  await step('the chosen start page is used at the next sign-in, but a deep link still wins', async () => {
    await page.getByLabel('Where to start').selectOption('notes')
    await page.waitForTimeout(400)
    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await page.waitForURL('**/team/login')
    await login()
    await page.waitForURL('**/team/analysis')
    await page.getByRole('button', { name: 'Sign out' }).click()
    await page.waitForURL('**/team/login')
    await page.goto(APP + '/team/studio')
    await page.waitForURL('**/team/login')
    await page.getByLabel('Username').fill('tessy')
    await page.getByLabel('Password', { exact: true }).fill('correct')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL('**/team/studio')
    await page.getByLabel('Where to start').count()
  })

  /* ---------- alerts ---------- */
  await step('muting a kind of alert hides it from the bell and the count, without deleting it', async () => {
    const mk = (kind, title) => ({ id: crypto.randomUUID(), user_id: ME.id, actor_id: OTHER.id, kind, title, body: null, link: null, entity_kind: null, entity_id: null, read_at: null, created_at: iso() })
    db.notifications.push(mk('article_comment', 'Comment on X'), mk('review_requested', 'Review of Y'))
    await page.goto(APP + '/team/settings')
    await page.getByRole('button', { name: 'Notifications, 2 unread' }).waitFor()
    await page.getByLabel('Someone comments on an article I wrote or commented on').uncheck()
    await page.getByRole('button', { name: 'Notifications, 1 unread' }).waitFor()
    await page.getByRole('button', { name: /^Notifications/ }).click()
    await page.getByText('Review of Y').waitFor()
    expect((await page.getByText('Comment on X').count()) === 0, 'muted alert still shown')
    expect(db.notifications.length === 2, 'must not delete')
    await page.keyboard.press('Escape')
    await page.getByLabel('Someone comments on an article I wrote or commented on').check()
    await page.getByRole('button', { name: 'Notifications, 2 unread' }).waitFor()
  })

  /* ---------- security ---------- */
  await step('password change from Settings: checks the current password and the rules, then works for the next sign-in', async () => {
    await page.getByLabel('Current password').fill('nope')
    await page.getByLabel('New password', { exact: true }).fill('Another-long-passphrase-5')
    await page.getByLabel('New password again').fill('Another-long-passphrase-5')
    await page.getByRole('button', { name: 'Change password' }).click()
    await page.getByText('The current password is not right.').waitFor()
    await page.getByLabel('Current password').fill('correct')
    await page.getByRole('button', { name: 'Change password' }).click()
    await page.getByText('Your password has been changed.').waitFor()
    expect(state.password === 'Another-long-passphrase-5', 'password not changed')
  })
  await step('sign out everywhere ends this session too', async () => {
    await page.getByRole('button', { name: 'Sign out everywhere' }).click()
    await page.waitForURL('**/team/login')
  })

  /* ---------- your data ---------- */
  await step('download my work: only my own notes and articles, as a file', async () => {
    await login('Another-long-passphrase-5')
    await page.waitForURL(/\/team/)
    const t = iso()
    db.investigation_notes.push(
      { id: crypto.randomUUID(), investigation_id: null, kind: 'general', title: 'Mine', body: 'x', done: false, origin: 'researcher', reviewed: true, content: null, tags: [], pinned: false, archived: false, created_by: ME.id, created_at: t, updated_at: t },
      { id: crypto.randomUUID(), investigation_id: null, kind: 'general', title: 'Theirs', body: 'y', done: false, origin: 'researcher', reviewed: true, content: null, tags: [], pinned: false, archived: false, created_by: OTHER.id, created_at: t, updated_at: t },
    )
    await page.goto(APP + '/team/settings')
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download my work' }).click()])
    expect(/^saire-my-work-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename()), dl.suggestedFilename())
    const data = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'))
    expect(data.account.username === 'tessy' && data.notes.some(n => n.title === 'Mine') && !data.notes.some(n => n.title === 'Theirs'), 'wrong contents')
  })

  /* ---------- workspace ---------- */
  await step('administrator: switching Claude off makes every Claude feature refuse, with a clear reason', async () => {
    await page.getByLabel('Claude is on').uncheck()
    await page.waitForTimeout(500)
    expect(db.workspace_settings[0].ai_enabled === false, 'not saved')
    const nid = crypto.randomUUID(), t = iso()
    db.investigation_notes.push({ id: nid, investigation_id: null, kind: 'general', title: 'For Claude', body: 'Some thinking.', done: false, origin: 'researcher', reviewed: true, content: null, tags: [], pinned: false, archived: false, created_by: ME.id, created_at: t, updated_at: t })
    await page.goto(`${APP}/team/analysis/${nid}`)
    await page.getByRole('tab', { name: 'Claude' }).click()
    await page.getByRole('button', { name: 'Summarise this note' }).click()
    await page.getByText(/switched off for this workspace by an administrator/).waitFor()
    await page.goto(APP + '/team/settings')
    await page.getByLabel('Claude is on').check()
    await page.waitForTimeout(400)
    expect(db.workspace_settings[0].ai_enabled === true, 'not switched back on')
  })
  await step('administrator: "publish only with a clean checklist" holds back an article that has warnings', async () => {
    await page.getByLabel('Publish only with a clean checklist').check()
    await page.waitForTimeout(400)
    expect(db.workspace_settings[0].strict_publish === true, 'not saved')
    const aid = crypto.randomUUID(), t = iso()
    const body = 'Final text.'
    const vid = crypto.randomUUID()
    db.articles.push({ id: aid, title: 'Ready article', subtitle: null, status: 'approved', investigation_id: null, audience: null, summary: null, content: null, body, tags: [], word_target: null, archived: false, published_at: null, created_by: OTHER.id, created_at: t, updated_at: t })
    db.article_versions.push({ id: vid, article_id: aid, reason: 'review', label: null, status: 'review', title: 'Ready article', content: null, body, words: 2, created_by: OTHER.id, created_at: t })
    db.article_reviews.push({ id: crypto.randomUUID(), article_id: aid, version_id: vid, decision: 'approved', reviewer: ME.id, body: null, created_by: ME.id, created_at: t })
    await page.goto(`${APP}/team/studio/${aid}`)
    await page.getByRole('tab', { name: 'Review' }).click()
    await page.getByText(/It has no summary/).waitFor()
    await page.getByText(/publish only when no warnings are open/).waitFor()
    expect(await page.getByRole('button', { name: 'Publish', exact: true }).isDisabled(), 'should be held back')
    await page.goto(APP + '/team/settings')
    await page.getByLabel('Publish only with a clean checklist').uncheck()
    await page.waitForTimeout(400)
    await page.goto(`${APP}/team/studio/${aid}`)
    await page.getByRole('tab', { name: 'Review' }).click()
    await page.getByText(/It has no summary/).waitFor()
    expect(!(await page.getByRole('button', { name: 'Publish', exact: true }).isDisabled()), 'should be allowed again')
  })
  await step('administrator: the status block says what is deployed and what is not', async () => {
    await page.goto(APP + '/team/settings')
    await page.getByText(/Ready \(test-model\)/).waitFor()
    await page.getByText('Ready', { exact: true }).waitFor()
    state.admin = 'missing'; state.noKey = true
    await page.reload()
    await page.getByText(/Deployed, but no Anthropic key yet/).waitFor()
    await page.getByText(/Not deployed: adding people will not work/).waitFor()
    state.admin = null; state.noKey = false
  })
  await step('a non-administrator does not see the workspace or status blocks', async () => {
    me().team_role = 'researcher'
    await page.reload()
    await page.getByRole('heading', { name: 'Profile' }).waitFor()
    expect((await page.getByRole('heading', { name: 'Workspace' }).count()) === 0, 'workspace block visible')
    expect((await page.getByRole('heading', { name: 'What is switched on' }).count()) === 0, 'status block visible')
    me().team_role = 'admin'
  })
  await step('before migration 009 choices still apply, kept on this device, with an honest notice', async () => {
    delete db.user_settings
    await page.reload()
    await page.getByRole('heading', { name: 'Settings', level: 1 }).waitFor()
    await page.getByText(/kept on this device only/).waitFor()
    await page.getByLabel('Text size').selectOption('large')
    await page.getByText(/Saved on this device only/).waitFor()
    expect((await page.evaluate(() => document.documentElement.dataset.textSize)) === 'large', 'must still apply')
  })
  await step('no console or page errors during the whole run', async () => {
    expect(errors.length === 0, errors.slice(0, 4).join(' | '))
  })

  await browser.close()
  const fail = results.filter(r => r[0] === 'FAIL')
  console.log(results.map(r => `${r[0]}  ${r[1]}`).join('\n'))
  console.log(`\n${results.length - fail.length}/${results.length} passed`)
  fs.writeFileSync('e2e-settings-result.txt', results.map(r => `${r[0]} ${r[1]}`).join('\n'))
  process.exit(fail.length ? 1 : 0)
})()
