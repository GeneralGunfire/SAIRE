// Layout sweep: opens every main page at phone, tablet and desktop widths and measures (no screenshots) that nothing
// overflows sideways, nothing is wider than the screen, and no script error is raised. Uses the Supabase test double.
const { chromium } = require('playwright-core')
const patch = require('./patch.cjs')
const { makeDb, install } = require('./mock.cjs')

const APP = process.env.APP_URL || 'http://127.0.0.1:5176'
const BASE = 'https://ztpvnopjekngjefvdwxl.supabase.co'
const WIDTHS = [[390, 800], [820, 1000], [1440, 900]]
const TEAM = ['/team', '/team/investigations', '/team/repository', '/team/data', '/team/analysis', '/team/studio', '/team/publishing', '/team/people', '/team/settings']
const PUBLIC = ['/', '/login', '/register', '/forgot-password', '/team/login', '/read', '/read/latest', '/read/topics', '/read/investigations', '/read/search', '/read/library', '/read/account', '/read/about']

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  patch.apply(page)
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0, 160)))
  const db = makeDb()
  install(page, BASE, db, { log: [] })
  const problems = []
  const measure = async (path, w, h) => {
    await page.setViewportSize({ width: w, height: h })
    await page.goto(APP + path, { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle').catch(() => null)
    await page.waitForTimeout(250)
    const r = await page.evaluate(() => {
      const vw = window.innerWidth
      const wide = []
      for (const el of document.querySelectorAll('body *')) {
        const b = el.getBoundingClientRect()
        if (b.width > 0 && (b.right > vw + 1 || b.left < -1) && getComputedStyle(el).position !== 'fixed' && !el.closest('[class*="overflow-x-auto"],.r-skip,[class*="overflow-auto"],pre,table,[data-allow-wide]') && getComputedStyle(el).visibility !== 'hidden') wide.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} ${Math.round(b.left)}-${Math.round(b.right)}`)
      }
      return { over: document.documentElement.scrollWidth - vw, wide: wide.slice(0, 3) }
    })
    if (r.over > 1) problems.push(`${path} @${w}: page is ${r.over}px wider than the screen ${r.wide.join(' | ')}`)
    else if (r.wide.length) problems.push(`${path} @${w}: sticks out ${r.wide.join(' | ')}`)
  }
  for (const p of PUBLIC) for (const [w, h] of WIDTHS) await measure(p, w, h)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(APP + '/team/login', { waitUntil: 'domcontentloaded' })
  await page.getByLabel('Username').fill('tessy')
  await page.getByLabel('Password', { exact: true }).fill('correct')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL(u => u.pathname.replace(/\/$/, '') === '/team')
  for (const p of TEAM) for (const [w, h] of WIDTHS) await measure(p, w, h)
  for (const p of problems) console.log('PROBLEM', p)
  for (const e of errors.slice(0, 5)) console.log('ERROR', e)
  console.log(`${PUBLIC.length + TEAM.length} pages x ${WIDTHS.length} widths: ${problems.length} layout problems, ${errors.length} script errors`)
  await browser.close()
  process.exit(problems.length || errors.length ? 1 : 0)
})()
