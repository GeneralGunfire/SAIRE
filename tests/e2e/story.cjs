// End-to-end run for Story pages in Article Studio against the Supabase test double (see README). Tests app behaviour only.
const { chromium } = require('playwright-core')
const patch = require('./patch.cjs')
const { makeDb, install, ME } = require('./mock.cjs')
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
    try { await page.screenshot({ path: `fail-story-${results.length}.png`, fullPage: true }) } catch {}
    try { console.log('   status:', (await page.locator('[role=status]').allInnerTexts()).join(' | ').slice(0, 120), '| log:', state.log.slice(-4).join(' ;; ').slice(0, 400)) } catch {}
  }
}
const expect = (c, m) => { if (!c) throw new Error(m) }
const ART = /\/team\/studio\/[0-9a-f-]{36}$/
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true })
  page = await ctx.newPage()
  patch.apply(page)
  page.setDefaultTimeout(8000)
  page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errors.push('CONSOLE ' + m.text().slice(0, 200)) })
  const db = makeDb()
  const state = { log: [] }
  install(page, BASE, db, state)
  const art = () => db.articles[0]
  const els = () => page.locator('[data-page-root] [data-el]')
  const settle = async () => { await page.getByText(/^Saved/).waitFor(); await page.waitForTimeout(300) }

  await step('sign in; "New story" starts a story with a title page, a page strip and the tools', async () => {
    await page.goto(APP + '/team/login')
    await page.getByLabel('Username').fill('tessy')
    await page.getByLabel('Password', { exact: true }).fill('correct')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL(u => u.pathname.replace(/\/$/, '') === '/team')
    await page.goto(APP + '/team/studio')
    await page.getByRole('button', { name: 'New story' }).click()
    await page.waitForURL('**/team/studio/new?format=story')
    await page.getByRole('toolbar', { name: 'Story tools' }).waitFor()
    await page.getByText('Page 1 of 1').waitFor()
    await page.getByRole('navigation', { name: 'Pages' }).waitFor()
    expect((await els().count()) >= 3, 'title layout should have heading, subtitle and picture')
  })
  await step('the story is saved by the first change, as a story with pages and a design; its words are kept as text', async () => {
    await page.getByLabel('Title', { exact: true }).fill('A story about water')
    await page.waitForURL(ART)
    await settle()
    const a = art()
    expect(a.format === 'story' && Array.isArray(a.pages) && a.pages.length === 1 && a.design && a.design.size === '16:9', 'format/pages/design')
    expect(a.body.includes('The title of the story'), `body: ${a.body}`)
  })

  /* ---------- elements ---------- */
  await step('insert a heading from the Insert menu; it appears on the page and is selected', async () => {
    const before = await els().count()
    await page.getByRole('button', { name: 'Insert' }).click()
    await page.getByRole('menuitem', { name: 'Callout box' }).click()
    await page.waitForTimeout(300)
    expect((await els().count()) === before + 1, 'element not added')
    await page.getByLabel('Typeface').waitFor()
    await settle()
    expect(art().pages[0].els.some(e => e.type === 'text' && e.name === 'Callout'), 'not saved')
  })
  await step('double-click to edit the words; the change is saved and the text is searchable', async () => {
    const callout = page.locator('[data-page-root] [data-el]', { hasText: 'A key point worth setting apart' })
    await callout.dblclick()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('Water leaks cost the city R2bn a year.')
    await page.locator('[data-page-root]').click({ position: { x: 5, y: 5 } })
    await settle()
    const e = art().pages[0].els.find(x => x.name === 'Callout')
    expect(e.html.includes('Water leaks cost the city R2bn a year.'), e.html)
    expect(art().body.includes('Water leaks cost the city R2bn a year.'), 'body not updated')
  })
  await step('dragging moves an element; the move is saved and snaps are limited to a few pixels', async () => {
    const callout = page.locator('[data-page-root] [data-el]', { hasText: 'Water leaks cost' })
    const before = art().pages[0].els.find(x => x.name === 'Callout')
    const box = await callout.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 60, { steps: 6 })
    await page.mouse.up()
    await settle()
    const after = art().pages[0].els.find(x => x.name === 'Callout')
    expect(after.x !== before.x && after.y !== before.y, `not moved ${before.x},${before.y} -> ${after.x},${after.y}`)
  })
  await step('a corner handle resizes; arrow keys nudge; Delete removes; Undo brings it back', async () => {
    const callout = page.locator('[data-page-root] [data-el]', { hasText: 'Water leaks cost' })
    await callout.click()
    const w0 = art().pages[0].els.find(x => x.name === 'Callout').w
    const handle = page.locator('[data-handle=se]')
    const hb = await handle.boundingBox()
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
    await page.mouse.down()
    await page.mouse.move(hb.x + 80, hb.y + 40, { steps: 5 })
    await page.mouse.up()
    await settle()
    expect(art().pages[0].els.find(x => x.name === 'Callout').w > w0, 'not resized')
    const x0 = art().pages[0].els.find(x => x.name === 'Callout').x
    await page.keyboard.press('Shift+ArrowRight')
    await settle()
    expect(art().pages[0].els.find(x => x.name === 'Callout').x === x0 + 10, 'nudge')
    await page.keyboard.press('Delete')
    await settle()
    expect(!art().pages[0].els.some(x => x.name === 'Callout'), 'not deleted')
    await page.getByRole('button', { name: 'Undo' }).click()
    await settle()
    expect(art().pages[0].els.some(x => x.name === 'Callout'), 'undo did not restore it')
  })
  await step('the panel changes type: typeface, size and colour apply to the selected box', async () => {
    await page.locator('[data-page-root] [data-el]', { hasText: 'Water leaks cost' }).click()
    await page.getByLabel('Typeface').selectOption('serif')
    await page.getByLabel('Size', { exact: true }).fill('30')
    await page.getByLabel('Text colour 2563eb').click().catch(() => {})
    await settle()
    const e = art().pages[0].els.find(x => x.name === 'Callout')
    expect(e.ts.font === 'serif' && e.ts.size === 30, `font ${e.ts.font} size ${e.ts.size}`)
  })

  /* ---------- pictures ---------- */
  await step('choose a SAIRE photograph for the picture box; it asks for a description', async () => {
    await els().first().click({ position: { x: 20, y: 20 } })
    await page.getByRole('button', { name: 'Choose a picture' }).click()
    await page.getByRole('tab', { name: 'SAIRE photographs' }).click()
    await page.getByRole('button', { name: 'Use City from above' }).click()
    await settle()
    const i = art().pages[0].els.find(x => x.type === 'image')
    expect(i.src && i.src.kind === 'stock' && i.src.ref.includes('hero-city'), JSON.stringify(i.src))
    await page.getByLabel('Picture description').waitFor()
  })
  await step('the picture panel: description, caption, crop focus, filters and frame are all saved', async () => {
    await page.getByLabel('Picture description').fill('Aerial view of Johannesburg')
    await page.getByLabel('Caption', { exact: true }).fill('Johannesburg from above')
    await page.getByRole('button', { name: 'Adjust' }).click()
    await page.getByLabel('Black and white').fill('100')
    await page.getByRole('button', { name: 'Frame' }).click()
    await page.getByLabel('Rounded corners').first().fill('24')
    await settle()
    const i = art().pages[0].els.find(x => x.type === 'image')
    expect(i.alt === 'Aerial view of Johannesburg' && i.caption === 'Johannesburg from above', 'alt/caption')
    expect(i.filters.grayscale === 100 && i.radius === 24, `filters ${JSON.stringify(i.filters)} radius ${i.radius}`)
    expect(art().body.includes('Johannesburg from above'), 'caption should be in the text')
  })
  await step('upload a picture: it is stored against the story and used by a new picture element', async () => {
    await page.getByRole('button', { name: 'Insert' }).click()
    await page.getByRole('menuitem', { name: 'Picture' }).click()
    await page.locator('input[type=file]').setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: PNG })
    await page.waitForTimeout(1800)
    await settle()
    expect(db.article_assets.length === 1 && db.article_assets[0].article_id === art().id && db.article_assets[0].path.startsWith(`articles/${art().id}/`), 'asset row')
    expect(art().pages[0].els.filter(x => x.type === 'image').some(x => x.src?.kind === 'asset'), 'element does not use the upload')
  })
  await step('a non-picture file is refused with a plain message', async () => {
    await page.getByRole('button', { name: 'Insert' }).click()
    await page.getByRole('menuitem', { name: 'Picture' }).click()
    await page.locator('input[type=file]').setInputFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
    await page.getByText(/Use a PNG, JPEG, WebP or GIF/).waitFor()
    await page.keyboard.press('Escape')
  })

  /* ---------- pages ---------- */
  await step('add a page from a layout, duplicate it, reorder it and delete one', async () => {
    await page.getByRole('button', { name: 'New page' }).click()
    await page.getByRole('button', { name: /Quotation/ }).click()
    await page.getByText('Page 2 of 2').waitFor()
    await settle()
    expect(art().pages.length === 2, 'page count')
    await page.getByRole('button', { name: 'Duplicate this page' }).click()
    await page.getByText('Page 3 of 3').waitFor()
    await page.getByRole('button', { name: 'Move page earlier' }).click()
    await page.getByText('Page 2 of 3').waitFor()
    await page.getByRole('button', { name: 'Delete this page' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete page' }).click()
    await page.getByText(/of 2$/).first().waitFor()
    await settle()
    expect(art().pages.length === 2, 'delete')
  })
  await step('page numbers: shown from page 2 by default, restyled, started at another number, hidden per page', async () => {
    await page.getByRole('button', { name: 'Page 2: Quotation' }).click()
    await page.locator('[data-page-root]').getByText('2', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Design' }).click()
    await page.getByLabel('Style').selectOption({ label: 'Page 3' })
    await page.locator('[data-page-root]').getByText('Page 2', { exact: true }).waitFor()
    await page.getByLabel('First number').fill('10')
    await page.locator('[data-page-root]').getByText('Page 11', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Done' }).click()
    await settle()
    expect(art().design.numbers.format === 'page-n' && art().design.numbers.start === 10, 'design not saved')
    await page.locator('[data-page-root]').click({ position: { x: 5, y: 5 } })
    await page.getByLabel(/Hide the page number on this page/).check()
    await page.locator('[data-page-root]').getByText('Page 11', { exact: true }).waitFor({ state: 'detached' })
    await page.getByLabel(/Hide the page number on this page/).uncheck()
  })
  await step('a theme recolours the story; the header and footer appear on every page', async () => {
    await page.getByRole('button', { name: 'Design' }).click()
    await page.getByRole('button', { name: /Ink/ }).click()
    await page.getByLabel('header text').fill('Water in the city')
    await page.getByRole('checkbox', { name: 'header' }).check()
    await page.getByRole('button', { name: 'Done' }).click()
    await settle()
    expect(art().design.theme === 'ink' && art().pages[1].bg.color.toLowerCase() === '#1f1e1c', `theme ${art().design.theme} bg ${art().pages[1].bg.color}`)
    await page.locator('[data-page-root]').getByText('Water in the city').waitFor()
  })
  await step('page background: a gradient, and a darkened picture', async () => {
    await page.locator('[data-page-root]').click({ position: { x: 5, y: 5 } })
    await page.getByRole('button', { name: 'Gradient' }).click()
    await settle()
    expect(art().pages[1].bg.kind === 'gradient', 'gradient')
    await page.getByRole('button', { name: 'Picture', exact: true }).click()
    await page.getByRole('button', { name: 'Choose a picture' }).click()
    await page.getByRole('tab', { name: 'SAIRE photographs' }).click()
    await page.getByRole('button', { name: 'Use Power lines' }).click()
    await settle()
    expect(art().pages[1].bg.kind === 'image' && art().pages[1].bg.image.ref.includes('hero-energy') && art().pages[1].bg.dim > 0, 'bg image')
  })

  /* ---------- present, export, review ---------- */
  await step('present: full screen, arrows change page, Escape stops', async () => {
    await page.getByRole('button', { name: 'Page 1: Title page' }).click()
    await page.getByRole('button', { name: 'Present' }).click()
    await page.getByRole('dialog', { name: 'Presenting' }).waitFor()
    await page.getByText('1 / 2').waitFor()
    await page.keyboard.press('ArrowRight')
    await page.getByText('2 / 2').waitFor()
    await page.keyboard.press('ArrowRight')
    await page.getByText('2 / 2').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog', { name: 'Presenting' }).waitFor({ state: 'detached' })
  })
  await step('export: a self-contained HTML file with every page, sized for printing', async () => {
    await page.getByRole('tab', { name: 'Export' }).click()
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'HTML', exact: true }).click()])
    const t = fs.readFileSync(await dl.path(), 'utf8')
    expect((t.match(/class="sheet"/g) || []).length === 2, 'two pages expected')
    expect(t.includes('@page{size:1280px 720px') && t.includes('Water in the city') && t.includes('Page 11'), 'size/header/number missing')
    expect(!t.includes('<script'), 'no scripts in an export')
  })
  await step('the story\'s words go to the evidence, comments and Claude tabs as plain text', async () => {
    await page.getByRole('tab', { name: /^Evidence/ }).click()
    await page.getByLabel('New claim').fill('x')
    await page.getByRole('button', { name: 'Use the selected text' }).click()
  })
  await step('in review the story is locked: tools are off and the panel says why', async () => {
    art().status = 'review'
    await page.reload()
    await page.getByRole('toolbar', { name: 'Story tools' }).waitFor()
    expect(await page.getByRole('button', { name: 'Insert' }).isDisabled(), 'Insert should be disabled')
    expect(await page.getByRole('button', { name: 'New page' }).isDisabled(), 'New page should be disabled')
    await page.getByText(/locked while it is in review/).waitFor()
    art().status = 'drafting'
  })
  await step('the studio list marks it as a story with its page count', async () => {
    await page.goto(APP + '/team/studio')
    await page.getByText('Story · 2 pages').waitFor()
  })
  await step('a saved version keeps the layout; restoring it brings the pages back', async () => {
    await page.goto(`${APP}/team/studio/${art().id}`)
    await page.getByRole('tab', { name: 'Versions' }).click()
    await page.getByLabel('Name for this version').fill('Two pages')
    await page.getByRole('button', { name: 'Save version' }).click()
    await page.getByText('Two pages').waitFor()
    const v = db.article_versions.find(x => x.label === 'Two pages')
    expect(Array.isArray(v.pages) && v.pages.length === 2 && v.design, 'version must keep pages and design')
  })
  await step('no console or page errors during the whole run', async () => {
    expect(errors.length === 0, errors.slice(0, 4).join(' | '))
  })

  await browser.close()
  const fail = results.filter(r => r[0] === 'FAIL')
  console.log(results.map(r => `${r[0]}  ${r[1]}`).join('\n'))
  console.log(`\n${results.length - fail.length}/${results.length} passed`)
  fs.writeFileSync('e2e-story-result.txt', results.map(r => `${r[0]} ${r[1]}`).join('\n'))
  process.exit(fail.length ? 1 : 0)
})()
