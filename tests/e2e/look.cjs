// Workspace colour choices, and readable drop-down lists, against the Supabase test double. No screenshots.
const { chromium } = require('playwright-core')
const patch = require('./patch.cjs')
const { makeDb, install } = require('./mock.cjs')
const APP = process.env.APP_URL || 'http://127.0.0.1:5176'
const results = []
let page
async function step(name, fn) { try { await fn(); results.push(['PASS', name]) } catch (e) { results.push(['FAIL', name + ' :: ' + String(e.message).split('\n').slice(0, 3).join(' ').slice(0, 300)]) } }
const expect = (c, m) => { if (!c) throw new Error(m) }
const lum = rgb => { const [r, g, b] = rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  patch.apply(page)
  page.setDefaultTimeout(30000)
  install(page, 'https://ztpvnopjekngjefvdwxl.supabase.co', makeDb(), { log: [] })
  const root = prop => page.evaluate(p => document.documentElement.style.getPropertyValue(p), prop)

  await step('sign in and open Settings', async () => {
    await page.goto(APP + '/team/login', { waitUntil: 'domcontentloaded' })
    await page.getByLabel('Username').fill('tessy')
    await page.getByLabel('Password', { exact: true }).fill('correct')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL(u => u.pathname.replace(/\/$/, '') === '/team')
    await page.goto(APP + '/team/settings', { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: 'Colours', exact: true }).waitFor()
  })
  await step('choosing a colour recolours the whole page at once, and offers no typeface or text options', async () => {
    await page.getByRole('radio', { name: /Sage/ }).click()
    expect(await root('--background') === '#f6f9f5', 'page colour')
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector('main').parentElement.parentElement).backgroundColor)
    expect(bg === 'rgb(246, 249, 245)', `page is ${bg}`)
    const block = await page.locator('#s-colours').innerText()
    expect(!/typeface|font/i.test(block.replace(/typefaces and text in articles are never affected/i, '')), 'no font controls')
  })
  await step('an accent changes the buttons only, and the choice survives a reload', async () => {
    await page.getByRole('radio', { name: /Blue/ }).click()
    expect(await root('--primary') === '#1e40af', 'primary')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: 'Colours', exact: true }).waitFor()
    expect(await root('--primary') === '#1e40af' && await root('--background') === '#f6f9f5', 'persisted')
    expect(await page.getByRole('radio', { name: /Sage/ }).getAttribute('aria-checked') === 'true', 'sage still selected')
  })
  await step('the workspace is a normal page: no frame or panel behind it, the sidebar stays in view while the page scrolls', async () => {
    const r = await page.evaluate(() => ({ frame: document.querySelectorAll('.ws-outer,.ws-panel').length, side: getComputedStyle(document.querySelector('aside')).position, shadow: getComputedStyle(document.querySelector('main').parentElement).boxShadow, radius: getComputedStyle(document.querySelector('main').parentElement).borderTopLeftRadius }))
    expect(r.frame === 0 && r.side === 'sticky' && r.shadow === 'none' && r.radius === '0px', JSON.stringify(r))
  })
  await step('the picture at the top of pages can be switched off', async () => {
    await page.goto(APP + '/team/investigations', { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: 'Investigations', level: 1 }).waitFor()
    const withPic = await page.evaluate(() => document.querySelectorAll('main img').length)
    await page.goto(APP + '/team/settings', { waitUntil: 'domcontentloaded' })
    await page.getByLabel(/Show a picture at the top/).uncheck()
    await page.goto(APP + '/team/investigations', { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: 'Investigations', level: 1 }).waitFor()
    const without = await page.evaluate(() => document.querySelectorAll('main img').length)
    expect(without < withPic || withPic === 0, `images ${withPic} -> ${without}`)
  })
  await step('reset restores the defaults, and the look is removed when leaving the workspace', async () => {
    await page.goto(APP + '/team/settings', { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Reset colours' }).click()
    expect(await root('--primary') === '' && await root('--background') === '#fbfaf7', 'defaults')
    await page.getByRole('radiogroup', { name: 'Look' }).getByRole('radio', { name: /Clay/ }).click()
    await page.goto(APP + '/read', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(500)
    expect(await root('--background') === '' && await root('--primary') === '', 'workspace colours must not leak onto the reader site')
  })
  await step('drop-down options are readable: strong contrast on every row, including the empty choice', async () => {
    await page.goto(APP + '/team/studio', { waitUntil: 'domcontentloaded' })
    const cb = page.getByRole('combobox').first()
    await cb.waitFor()
    await cb.click()
    await page.waitForTimeout(250)
    const rows = await page.evaluate(() => [...document.querySelectorAll('[role=option]')].map(o => { const p = o.closest('.ui-pop'); return { t: o.textContent, c: getComputedStyle(o).color, b: getComputedStyle(p).backgroundColor } }))
    expect(rows.length >= 2, 'options present')
    for (const r of rows) expect(contrast(r.c, r.b) >= 7, `option "${r.t}" contrast ${contrast(r.c, r.b).toFixed(1)}`)
  })

  const failed = results.filter(r => r[0] === 'FAIL')
  for (const [s, n] of results) console.log(s, n)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  await browser.close()
  process.exit(failed.length ? 1 : 0)
})()
