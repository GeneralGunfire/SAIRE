// Workspace colour choices, and readable drop-down lists, against the Supabase test double. No screenshots.
const { chromium } = require('playwright-core')
const patch = require('./patch.cjs')
const { makeDb, install } = require('./mock.cjs')
const APP = process.env.APP_URL || 'http://127.0.0.1:5176'
const results = []
let page
async function step(name, fn) { try { await fn(); results.push(['PASS', name]) } catch (e) { results.push(['FAIL', name + ' :: ' + String(e.message).split('\n').slice(0, 3).join(' ').slice(0, 300)]) } }
const expect = (c, m) => { if (!c) throw new Error(m) }
const parse = c => { const n = (c.match(/[\d.]+(?:e-?\d+)?/g) || []).map(Number); const unit = c.startsWith('color(') || c.startsWith('oklab') ? 255 : 1; const slash = c.includes('/'); const a = slash ? n[n.length - 1] : (n.length > 3 ? n[3] : 1); return { rgb: n.slice(0, 3).map(v => v * unit), a } }
const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
const lum = rgb => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2])
const contrast = (fg, bg) => { const f = parse(fg), b = parse(bg); const mix = f.rgb.map((v, k) => v * f.a + b.rgb[k] * (1 - f.a)); const [x, y] = [lum(mix), lum(b.rgb)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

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
    await page.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: /Sepia/ }).click()
    expect(await root('--background') === '#f1e6d0', 'page colour')
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector('main').parentElement.parentElement).backgroundColor)
    expect(bg === 'rgb(241, 230, 208)', `page is ${bg}`)
    const block = await page.locator('#s-colours').innerText()
    expect(!/typeface|font/i.test(block.replace(/typefaces and text in articles are never affected/i, '')), 'no font controls')
  })
  await step('an accent changes the buttons only, and the choice survives a reload', async () => {
    await page.getByRole('radio', { name: /Blue/ }).click()
    expect(await root('--primary') === '#1e40af', 'primary')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: 'Colours', exact: true }).waitFor()
    expect(await root('--primary') === '#1e40af' && await root('--background') === '#f1e6d0', 'persisted')
    expect(await page.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: /Sepia/ }).getAttribute('aria-checked') === 'true', 'sepia still selected')
  })
  await step('the workspace is a normal page: no frame or panel behind it, the sidebar stays in view while the page scrolls', async () => {
    const r = await page.evaluate(() => ({ frame: document.querySelectorAll('.ws-outer,.ws-panel').length, side: getComputedStyle(document.querySelector('aside')).position, shadow: getComputedStyle(document.querySelector('main').parentElement).boxShadow, radius: getComputedStyle(document.querySelector('main').parentElement).borderTopLeftRadius }))
    expect(r.frame === 0 && r.side === 'sticky' && r.shadow === 'none' && r.radius === '0px', JSON.stringify(r))
  })
  await step('Dark and Night turn the whole workspace dark: cards, text and logo follow, and text stays readable', async () => {
    await page.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: /Dark/ }).click()
    await page.waitForTimeout(600)
    const r = await page.evaluate(() => { const card = document.querySelector('.bg-white'); return { dark: document.documentElement.dataset.wsDark, page: getComputedStyle(document.querySelector('main').parentElement.parentElement).backgroundColor, text: getComputedStyle(document.querySelector('main h1')).color, card: card && getComputedStyle(card).backgroundColor, logo: getComputedStyle(document.querySelector("[aria-label='SAIRE home'] img")).filter } })
    expect(r.dark === '1' && r.page === 'rgb(31, 30, 28)', JSON.stringify(r))
    expect(contrast(r.text, r.page) >= 7, `heading contrast ${contrast(r.text, r.page).toFixed(1)}`)
    expect(!r.card || r.card === 'rgb(43, 42, 39)', `cards follow the theme: ${r.card}`)
    expect(/invert/.test(r.logo), `logo is lightened: ${r.logo}`)
    await page.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: /Paper/ }).click()
  })
  await step('the SAIRE logo takes you to the landing page, from the workspace and from the reader site', async () => {
    expect(await page.locator("aside [aria-label='SAIRE home']").first().getAttribute('href') === '/', 'workspace logo')
    await page.goto(APP + '/read', { waitUntil: 'domcontentloaded' })
    await page.getByRole('link', { name: 'SAIRE home' }).first().click()
    await page.waitForURL(u => u.pathname === '/')
  })
  await page.goto(APP + '/team/settings', { waitUntil: 'domcontentloaded' })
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
    expect(await root('--primary') === '' && await root('--background') === '', 'defaults')
    await page.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: /Night/ }).click()
    await page.goto(APP + '/read', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(500)
    expect(await root('--background') === '' && await root('--primary') === '' && await page.evaluate(() => !document.documentElement.dataset.wsDark), 'workspace colours must not leak onto the reader site')
  })
  await step('drop-down options are readable: strong contrast on every row, including the empty choice', async () => {
    await page.goto(APP + '/team/studio', { waitUntil: 'domcontentloaded' })
    const cb = page.getByRole('combobox').first()
    await cb.waitFor()
    await cb.click()
    await page.waitForTimeout(250)
    const rows = await page.evaluate(() => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 1
      const ctx = cv.getContext('2d', { willReadFrequently: true })
      const px = c => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255] }
      return [...document.querySelectorAll('[role=option]')].map(o => ({ t: o.textContent, c: px(getComputedStyle(o).color), b: px(getComputedStyle(o.closest('.ui-pop')).backgroundColor) }))
    })
    expect(rows.length >= 2, 'options present')
    const ratio = (c, b) => { const mix = c.slice(0, 3).map((v, k) => v * c[3] + b[k] * (1 - c[3])); const [x, y] = [lum(mix), lum(b.slice(0, 3))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
    for (const r of rows) expect(ratio(r.c, r.b) >= 7, `option "${r.t}" contrast ${ratio(r.c, r.b).toFixed(1)}`)
  })

  const failed = results.filter(r => r[0] === 'FAIL')
  for (const [s, n] of results) console.log(s, n)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  await browser.close()
  process.exit(failed.length ? 1 : 0)
})()
