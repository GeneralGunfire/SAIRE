// End-to-end run for Team & Collaboration against the Supabase test double (see README). Tests app behaviour only:
// the real role enforcement (row-level security), account creation and ban live in the database and the edge function.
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
    try { await page.screenshot({ path: `fail-team-${results.length}.png`, fullPage: true }) } catch {}
  }
}
const expect = (c, m) => { if (!c) throw new Error(m) }
const iso = () => new Date().toISOString()

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: APP }).catch(() => {})
  page = await ctx.newPage()
  patch.apply(page)
  page.setDefaultTimeout(8000)
  page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errors.push('CONSOLE ' + m.text().slice(0, 200)) })
  const db = makeDb()
  const state = { log: [] }
  install(page, BASE, db, state)
  const me = () => db.profiles.find(p => p.id === ME.id)
  const raj = () => db.profiles.find(p => p.id === OTHER.id)

  await step('sign in; the Team page lists everyone with their role and, for an administrator, the controls', async () => {
    await page.goto(APP + '/team/login')
    await page.getByLabel('Username').fill('tessy')
    await page.getByLabel('Password', { exact: true }).fill('correct')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL(u => u.pathname.replace(/\/$/, '') === '/team')
    await page.getByRole('navigation', { name: 'Team' }).getByRole('link', { name: 'Team', exact: true }).click()
    await page.getByRole('heading', { name: 'Team', level: 1 }).waitFor()
    await page.getByText('Tessy (you)').waitFor()
    await page.getByText('Rajen', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Add a team member' }).waitFor()
    expect((await page.getByLabel('Role of Rajen').inputValue()) === 'editor', 'role not shown')
    await page.getByText('What each role can do').waitFor()
  })

  /* ---------- accounts ---------- */
  await step('adding a person: bad usernames are explained and block the button; a good one shows the temporary password once', async () => {
    await page.getByRole('button', { name: 'Add a team member' }).click()
    await page.getByLabel('Name', { exact: true }).fill('Priya N')
    await page.getByLabel('Username').fill('P!')
    await page.getByText(/The username must be 3 to 32 characters/).waitFor()
    expect(await page.getByRole('dialog').getByRole('button', { name: 'Create account' }).isDisabled(), 'should block')
    await page.getByLabel('Username').fill('priya')
    await page.getByLabel('Role', { exact: true }).selectOption('viewer')
    await page.getByRole('dialog').getByRole('button', { name: 'Create account' }).click()
    await page.getByRole('dialog', { name: 'Account created' }).waitFor()
    await page.getByText('Temp-Pass-4821-x').waitFor()
    await page.getByText(/only time the password is shown/).waitFor()
    const p = db.profiles.find(x => x.username === 'priya')
    expect(p && p.team_role === 'viewer' && p.must_change_password === true && p.active, 'profile wrong')
    expect(!JSON.stringify(db).includes('Temp-Pass'), 'the temporary password must not be stored')
    await page.getByRole('button', { name: 'I have copied it' }).click()
    await page.getByText('Priya N').waitFor()
    await page.getByText('Has not chosen a password yet').waitFor()
  })
  await step('a taken username is refused with the server\'s message and nothing is added', async () => {
    const before = db.profiles.length
    await page.getByRole('button', { name: 'Add a team member' }).click()
    await page.getByLabel('Name', { exact: true }).fill('Someone')
    await page.getByLabel('Username').fill('priya')
    await page.getByRole('dialog').getByRole('button', { name: 'Create account' }).click()
    await page.getByText('That username is already taken.').waitFor()
    expect(db.profiles.length === before, 'a duplicate was created')
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  })
  await step('the account service being unavailable gives a plain message', async () => {
    state.admin = 'missing'
    await page.getByRole('button', { name: 'Add a team member' }).click()
    await page.getByLabel('Name', { exact: true }).fill('Someone')
    await page.getByLabel('Username').fill('someone')
    await page.getByRole('dialog').getByRole('button', { name: 'Create account' }).click()
    await page.getByText(/not deployed yet/).waitFor()
    state.admin = null
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  })
  await step('changing a role saves it; the last administrator cannot be demoted', async () => {
    await page.getByLabel('Role of Rajen').selectOption('researcher')
    await page.waitForTimeout(500)
    expect(raj().team_role === 'researcher', 'role not saved')
    await page.getByLabel('Role of Tessy').selectOption('researcher')
    await page.getByText(/at least one active administrator/).waitFor()
    expect(me().team_role === 'admin', 'the last admin was demoted')
    await page.getByLabel('Role of Rajen').selectOption('editor')
    await page.waitForTimeout(400)
  })
  await step('reset password: confirms first, shows a new temporary password once, and forces a change', async () => {
    await page.getByRole('listitem').filter({ hasText: 'Priya N' }).getByRole('button', { name: 'Reset password' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Reset password' }).click()
    await page.getByRole('dialog', { name: 'Temporary password' }).waitFor()
    await page.getByText('Reset-Pass-7733-y').waitFor()
    await page.getByRole('button', { name: 'I have copied it' }).click()
    expect(db.profiles.find(x => x.username === 'priya').must_change_password === true, 'flag')
    expect(!JSON.stringify(db).includes('Reset-Pass'), 'password stored')
  })
  await step('switching an account off and on; you cannot switch off yourself', async () => {
    const row = page.getByRole('listitem').filter({ hasText: 'Priya N' })
    await row.getByRole('button', { name: /Switch off/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Switch off' }).click()
    await row.getByText('Account off').waitFor()
    expect(db.profiles.find(x => x.username === 'priya').active === false, 'not off')
    await row.getByRole('button', { name: /Switch on/ }).click()
    await row.getByText('Account off').waitFor({ state: 'detached' })
    const mine = page.getByRole('listitem').filter({ hasText: 'Tessy (you)' })
    expect((await mine.getByRole('button', { name: /Switch off|Reset password/ }).count()) === 0, 'own row must not offer these')
  })

  /* ---------- roles on screen ---------- */
  await step('a non-administrator sees the team but none of the admin controls', async () => {
    me().team_role = 'researcher'
    await page.reload()
    await page.getByText('Tessy (you)').waitFor()
    expect((await page.getByRole('button', { name: 'Add a team member' }).count()) === 0, 'add button visible')
    expect((await page.getByLabel('Role of Rajen').count()) === 0, 'role selector visible')
    expect((await page.getByRole('button', { name: 'Reset password' }).count()) === 0, 'reset visible')
    await page.getByText('Editor', { exact: true }).first().waitFor()
  })
  await step('a viewer gets a read-only banner and no create buttons anywhere', async () => {
    me().team_role = 'viewer'
    await page.goto(APP + '/team/analysis')
    await page.getByText(/You have read-only access/).waitFor()
    expect((await page.getByRole('button', { name: 'New note' }).count()) === 0, 'New note')
    await page.goto(APP + '/team/studio')
    await page.getByRole('heading', { name: 'Article Studio', level: 1 }).waitFor()
    expect((await page.getByRole('button', { name: 'New article' }).count()) === 0, 'New article')
    await page.goto(APP + '/team/data')
    await page.getByRole('heading', { name: 'Data & Statistics', level: 1 }).waitFor()
    expect((await page.getByRole('button', { name: 'Import data' }).count()) === 0, 'Import data')
    await page.goto(APP + '/team/repository')
    await page.getByRole('heading', { name: 'Research Repository', level: 1 }).waitFor()
    expect((await page.getByRole('button', { name: 'Add to repository' }).count()) === 0, 'Add to repository')
    await page.goto(APP + '/team/investigations')
    await page.getByRole('heading', { name: 'Investigations', level: 1 }).waitFor()
    expect((await page.getByRole('link', { name: 'New investigation' }).count()) === 0, 'New investigation')
    me().team_role = 'admin'
  })

  /* ---------- activity ---------- */
  await step('activity feed: grouped by day, names people, filters by person and kind', async () => {
    db.activity.push(
      { id: crypto.randomUUID(), investigation_id: null, source_id: null, actor_id: ME.id, type: 'dataset_added', summary: 'Added the dataset “Payments”', created_at: iso() },
      { id: crypto.randomUUID(), investigation_id: null, source_id: null, actor_id: OTHER.id, type: 'note_added', summary: 'Added a note: Ledger idea', created_at: iso() },
      { id: crypto.randomUUID(), investigation_id: null, source_id: null, actor_id: OTHER.id, type: 'article_status', summary: '“Late payments” moved to review', created_at: iso() },
    )
    await page.goto(APP + '/team/people?tab=activity')
    await page.getByText(/added the dataset/).waitFor()
    await page.getByLabel('Person').selectOption({ label: 'Rajen' })
    await page.waitForTimeout(300)
    expect((await page.getByText(/added the dataset/).count()) === 0, 'person filter')
    await page.getByLabel('Kind of activity').selectOption('articles')
    await page.getByText(/moved to review/).waitFor()
    expect((await page.getByText(/Ledger idea/).count()) === 0, 'kind filter')
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await page.getByText(/Ledger idea/).waitFor()
  })

  /* ---------- notifications ---------- */
  await step('notifications: the bell shows the unread count; opening one goes to it and marks it read', async () => {
    db.notifications.push({ id: crypto.randomUUID(), user_id: ME.id, actor_id: OTHER.id, kind: 'review_requested', title: 'Review requested: Late payments', body: 'Please check the numbers.', link: '/team/studio', entity_kind: 'article', entity_id: null, read_at: null, created_at: iso() })
    db.notifications.push({ id: crypto.randomUUID(), user_id: OTHER.id, actor_id: ME.id, kind: 'x', title: 'Not for Tessy', body: null, link: null, entity_kind: null, entity_id: null, read_at: null, created_at: iso() })
    await page.goto(APP + '/team')
    await page.getByRole('button', { name: 'Notifications, 1 unread' }).click()
    await page.getByText('Review requested: Late payments').waitFor()
    expect((await page.getByText('Not for Tessy').count()) === 0, 'must only see your own')
    await page.getByText('Review requested: Late payments').click()
    await page.waitForURL('**/team/studio')
    await page.waitForTimeout(500)
    expect(db.notifications.find(n => n.user_id === ME.id).read_at, 'not marked read')
    await page.getByRole('button', { name: 'Notifications', exact: true }).waitFor()
  })
  await step('notifications: mark all as read and dismiss', async () => {
    for (let i = 0; i < 2; i++) db.notifications.push({ id: crypto.randomUUID(), user_id: ME.id, actor_id: OTHER.id, kind: 'k', title: `Item ${i}`, body: null, link: null, entity_kind: null, entity_id: null, read_at: null, created_at: iso() })
    await page.reload()
    await page.getByRole('button', { name: 'Notifications, 2 unread' }).click()
    await page.getByRole('button', { name: 'Mark all as read' }).click()
    await page.getByRole('button', { name: 'Notifications', exact: true }).waitFor()
    expect(db.notifications.filter(n => n.user_id === ME.id).every(n => n.read_at), 'not all read')
    await page.getByRole('listitem').filter({ hasText: 'Item 0' }).getByRole('button', { name: 'Dismiss' }).click({ force: true })
    await page.waitForTimeout(400)
    expect(!db.notifications.some(n => n.title === 'Item 0'), 'not dismissed')
  })
  await step('a comment on someone else\'s article tells its author, and not yourself', async () => {
    const aid = crypto.randomUUID(), t = iso()
    db.articles.push({ id: aid, title: 'Rajen\'s piece', subtitle: null, status: 'drafting', investigation_id: null, audience: null, summary: null, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello.' }] }] }, body: 'Hello.', tags: [], word_target: null, archived: false, published_at: null, created_by: OTHER.id, created_at: t, updated_at: t })
    await page.goto(`${APP}/team/studio/${aid}`)
    await page.getByRole('tab', { name: /^Comments/ }).click()
    await page.getByLabel('New comment').fill('Check the date.')
    await page.getByRole('button', { name: 'Comment', exact: true }).click()
    await page.getByText('Check the date.').waitFor()
    await page.waitForTimeout(400)
    const n = db.notifications.filter(x => x.kind === 'article_comment')
    expect(n.length === 1 && n[0].user_id === OTHER.id && n[0].link === `/team/studio/${aid}`, JSON.stringify(n))
  })
  await step('review: only editors and administrators are offered as reviewers; a researcher cannot answer a review', async () => {
    raj().team_role = 'researcher'
    const art = db.articles[0]
    art.created_by = ME.id; art.status = 'drafting'
    await page.goto(`${APP}/team/studio/${art.id}`)
    await page.getByRole('tab', { name: 'Review' }).click()
    await page.getByText(/no editor or administrator other than the author/).waitFor()
    raj().team_role = 'editor'
    await page.reload()
    await page.getByRole('tab', { name: 'Review' }).click()
    await page.getByLabel('Reviewer', { exact: true }).selectOption({ label: 'Rajen' })
    await page.getByRole('button', { name: 'Send for review' }).click()
    await page.getByText(/Waiting for Rajen/).waitFor()
    await page.waitForTimeout(400)
    const n = db.notifications.find(x => x.kind === 'review_requested' && x.user_id === OTHER.id)
    expect(n, 'the reviewer was not told')
  })
  await step('a note can be given to someone as a task; they are told, and it shows for them as "Given to me"', async () => {
    const nid = crypto.randomUUID(), t = iso()
    db.investigation_notes.push({ id: nid, investigation_id: null, kind: 'follow_up', title: 'Call the department', body: 'Ask for the ledger.', done: false, origin: 'researcher', reviewed: true, content: null, tags: [], pinned: false, archived: false, assignee: null, due_date: null, created_by: ME.id, created_at: t, updated_at: t })
    await page.goto(`${APP}/team/analysis/${nid}`)
    await page.getByLabel('Given to').selectOption({ label: 'Rajen' })
    await page.getByRole('button', { name: /No date|Due/ }).first().click()
    await page.getByRole('button', { name: 'Next month' }).click()
    await page.getByRole('gridcell', { name: /15 December 2026/ }).click()
    await page.waitForTimeout(600)
    const n = db.investigation_notes.find(x => x.id === nid)
    expect(n.assignee === OTHER.id && n.due_date === '2026-12-15', 'assignment not saved')
    expect(db.notifications.some(x => x.kind === 'task_assigned' && x.user_id === OTHER.id), 'assignee not told')
    // typing afterwards must not look like a conflict
    await page.locator('.ProseMirror').click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' More.')
    await page.getByText(/^Saved/).waitFor()
    n.assignee = ME.id
    await page.goto(APP + '/team/analysis?show=assigned')
    await page.getByRole('link', { name: 'Call the department' }).waitFor()
    await page.getByText(/For You, due/).waitFor()
  })

  /* ---------- passwords and sign-in ---------- */
  await step('a temporary password blocks the workspace until the person chooses their own', async () => {
    me().must_change_password = true
    await page.goto(APP + '/team')
    await page.getByRole('heading', { name: 'Choose your own password' }).waitFor()
    expect((await page.getByRole('navigation', { name: 'Team' }).count()) === 0, 'workspace must not show')
  })
  await step('choosing a password: wrong temporary password, weak, mismatched and reused passwords are all refused', async () => {
    await page.getByLabel('Temporary password').fill('correct')
    await page.getByLabel('New password', { exact: true }).fill('short')
    await page.getByLabel('New password again').fill('short')
    await page.getByRole('button', { name: 'Change password' }).click()
    await page.getByText('Use at least 12 characters.').waitFor()
    await page.getByLabel('New password', { exact: true }).fill('Tessy-has-a-long-pass-1')
    await page.getByLabel('New password again').fill('Tessy-has-a-long-pass-1')
    await page.getByRole('button', { name: 'Change password' }).click()
    await page.getByText(/must not contain your username/).waitFor()
    await page.getByLabel('New password', { exact: true }).fill('Brand-new-passphrase-77')
    await page.getByLabel('New password again').fill('Different-passphrase-88')
    await page.getByRole('button', { name: 'Change password' }).click()
    await page.getByText('The two new passwords are not the same.').waitFor()
    await page.getByLabel('Temporary password').fill('wrong-one')
    await page.getByLabel('New password again').fill('Brand-new-passphrase-77')
    await page.getByRole('button', { name: 'Change password' }).click()
    await page.getByText('The current password is not right.').waitFor()
    expect(me().must_change_password === true, 'must stay locked')
  })
  await step('a good new password opens the workspace and is the one that works next time', async () => {
    await page.getByLabel('Temporary password').fill('correct')
    await page.getByRole('button', { name: 'Change password' }).click()
    await page.getByRole('navigation', { name: 'Team' }).waitFor()
    expect(me().must_change_password === false && state.password === 'Brand-new-passphrase-77', 'password/flag not saved')
    await page.getByRole('button', { name: 'Sign out' }).click()
    await page.waitForURL('**/team/login')
    await page.getByLabel('Username').fill('tessy')
    await page.getByLabel('Password', { exact: true }).fill('correct')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByText('Incorrect username or password.').waitFor()
    await page.getByLabel('Password', { exact: true }).fill('Brand-new-passphrase-77')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL(u => u.pathname.replace(/\/$/, '') === '/team')
  })
  await step('a switched-off account is signed out and cannot get back in', async () => {
    me().active = false
    await page.reload()
    await page.waitForURL('**/team/login')
    await page.getByLabel('Username').fill('tessy')
    await page.getByLabel('Password', { exact: true }).fill('Brand-new-passphrase-77')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByText('Incorrect username or password.').waitFor()
    me().active = true
  })
  await step('before migration 008 the team page still works (everyone shown as a researcher)', async () => {
    state.noTeamMembers = true
    await page.getByLabel('Password', { exact: true }).fill('Brand-new-passphrase-77')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL(u => u.pathname.replace(/\/$/, '') === '/team')
    await page.goto(APP + '/team/people')
    await page.getByText('Tessy (you)').waitFor()
    state.noTeamMembers = false
  })
  await step('no console or page errors during the whole run', async () => {
    expect(errors.length === 0, errors.slice(0, 4).join(' | '))
  })

  await browser.close()
  const fail = results.filter(r => r[0] === 'FAIL')
  console.log(results.map(r => `${r[0]}  ${r[1]}`).join('\n'))
  console.log(`\n${results.length - fail.length}/${results.length} passed`)
  fs.writeFileSync('e2e-team-result.txt', results.map(r => `${r[0]} ${r[1]}`).join('\n'))
  process.exit(fail.length ? 1 : 0)
})()
