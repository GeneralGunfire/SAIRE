// End-to-end run for the public reader site against a stand-in for the reader_* database functions (see README).
// It tests the app's behaviour only: the real database, row-level security and storage are not involved.
const { chromium } = require('playwright-core')

const APP = process.env.APP_URL || 'http://127.0.0.1:5176'
const results = []
let page
const errors = []
async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]) } catch (e) {
    results.push(['FAIL', name + ' :: ' + String(e.message).split('\n')[0].slice(0, 260)])
    try { await page.screenshot({ path: `fail-reader-${results.length}.png`, fullPage: true }) } catch {}
  }
}
const expect = (c, m) => { if (!c) throw new Error(m) }

const T = (h, level = 2) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text: h }] })
const P = (...c) => ({ type: 'paragraph', content: c })
const txt = t => ({ type: 'text', text: t })
const DOC = { type: 'doc', content: [
  P(txt('Municipalities paid suppliers late in most provinces '), { type: 'reference', attrs: { kind: 'source', id: 's1', label: 'Treasury' } }, txt('.')),
  T('What the numbers show'), P(txt('Water outages rose.')),
  T('Why it matters'), P(txt('Late payment hurts small firms.')),
  T('What happens next'), P(txt('The review continues.')),
] }
const IMG = { kind: 'stock', ref: '/assets/saire/hero-city.webp' }
const textEl = (id, y, html) => ({ id, type: 'text', x: 60, y, w: 600, h: 120, rot: 0, opacity: 1, locked: false, name: 'Text', html, ts: { font: 'sans', size: 32, weight: 700, color: '#1f1e1c', align: 'left', lh: 1.2, ls: 0, italic: false, upper: false }, box: { fill: null, stroke: null, strokeW: 0, radius: 0, pad: 0, shadow: 'none' }, vAlign: 'top' })
const page1 = id => ({ id, name: 'P', bg: { kind: 'color', color: '#fbfaf7', color2: '#f1eee6', angle: 135, image: null, dim: 0 }, els: [textEl(id + 'a', 80, 'A tall page about water')], notes: '', hideNumber: false })
const design = size => ({ size, theme: 'paper', margin: 64, numbers: { show: true, format: 'n', position: 'br', start: 1, skipFirst: true }, header: { show: false, text: '' }, footer: { show: false, text: '' } })

const base = (o) => ({ subtitle: null, summary: null, type: 'article', format: 'document', byline: 'SAIRE Research', topics: [], tags: [], investigation: null, cover: null, featured: false, words: 900, published_at: '2025-03-01T08:00:00Z', updated_at: '2025-03-01T08:00:00Z', size: null, updated: false, ...o })
const CAT = [
  base({ id: 'p1', slug: 'late-payments-aaa111', title: 'Why municipal payments run late', summary: 'A look at who pays suppliers late and why.', type: 'investigation', topics: ['economy-development', 'governance-institutions'], tags: ['payments'], investigation: 'late-pay', featured: true, updated: true, updated_at: '2025-03-10T08:00:00Z', cover: IMG }),
  base({ id: 'p2', slug: 'tall-story-bbb222', title: 'A portrait story about water', summary: 'Told in pages.', type: 'special', format: 'story', size: 'A4', topics: ['infrastructure-public-services'], published_at: '2025-02-01T08:00:00Z', words: 60 }),
  base({ id: 'p3', slug: 'wide-story-ccc333', title: 'A landscape story about roads', type: 'explainer', format: 'story', size: '16:9', topics: ['infrastructure-public-services'], published_at: '2025-01-01T08:00:00Z', words: 60 }),
]
CAT.push(base({ id: 'p4', slug: 'budgets-eee555', title: 'Reading a municipal budget', summary: 'Where to look first.', type: 'explainer', topics: ['governance-institutions'], published_at: '2024-12-01T08:00:00Z' }), base({ id: 'p5', slug: 'tariffs-fff666', title: 'How electricity tariffs are set', type: 'analysis', topics: ['infrastructure-public-services'], published_at: '2024-11-01T08:00:00Z' }))
const TOPICS = [
  { slug: 'governance-institutions', name: 'Governance & Institutions', summary: 'How public bodies are held to account.', intro: 'Why governance matters.\n\nSecond paragraph.', image: '/assets/saire/institutions-civic.webp', count: 1 },
  { slug: 'economy-development', name: 'Economy & Development', summary: 'Small business and local economies.', intro: null, image: '/assets/saire/economy-small-business.webp', count: 1 },
  { slug: 'infrastructure-public-services', name: 'Infrastructure & Public Services', summary: 'Energy, water and transport.', intro: null, image: '/assets/saire/infrastructure-energy.webp', count: 2 },
]
const INVS = [{ slug: 'late-pay', title: 'Late payment of suppliers', summary: 'Following the money owed to small firms.', status: 'ongoing', image: '/assets/saire/hero-city.webp', topics: ['economy-development'], published_at: '2025-01-01T00:00:00Z', updated_at: '2025-03-10T00:00:00Z', count: 1, latest: '2025-03-10T08:00:00Z' }]
const FULL = {
  'late-payments-aaa111': { ...CAT[0], state: 'published', content: DOC, pages: null, design: null, assets: [], analyses: [], refs: [{ id: 's1', title: 'MFMA payment report', publisher: 'National Treasury', url: 'https://treasury.example/mfma', date: '2024-05-01' }, { id: 's2', title: 'Extra reading', publisher: null, url: null, date: null }], updates: [{ at: '2025-03-10T08:00:00Z', note: 'Corrected the 2023/24 figure.' }] },
  'tall-story-bbb222': { ...CAT[1], state: 'published', content: null, pages: [page1('a'), page1('b')], design: design('A4'), assets: [], analyses: [], refs: [], updates: [] },
  'wide-story-ccc333': { ...CAT[2], state: 'published', content: null, pages: [page1('c')], design: design('16:9'), assets: [], analyses: [], refs: [], updates: [] },
  'gone-ddd444': { state: 'retracted', slug: 'gone-ddd444', title: 'A withdrawn piece', note: 'The key figure could not be confirmed.', published_at: '2025-01-05T00:00:00Z', updated_at: '2025-02-05T00:00:00Z' },
}

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
  page = await ctx.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR/.test(m.text())) errors.push('CONSOLE ' + m.text().slice(0, 200)) })
  const goto = (u) => page.goto(u, { waitUntil: 'domcontentloaded' })
  const sent = []
  const hdr = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' }
  await page.route(/supabase\.co\/rest\/v1\/rpc\/\w+/, async route => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: hdr })
    const name = req.url().match(/rpc\/(\w+)/)[1]
    const b = JSON.parse(req.postData() || '{}')
    const ok = d => route.fulfill({ status: 200, headers: hdr, body: JSON.stringify(d) })
    if (name === 'reader_config') return ok({ accounts: false })
    if (name === 'reader_catalogue') return ok(CAT)
    if (name === 'reader_topics') return ok(TOPICS)
    if (name === 'reader_investigations') return ok(INVS)
    if (name === 'reader_investigation') return ok(b.p_slug === 'late-pay' ? { ...INVS[0], background: 'Suppliers wait months.\n\nWe asked why.', timeline: [{ date: '2025-01-10', title: 'Questions sent to Treasury', note: 'No reply yet.' }] } : null)
    if (name === 'reader_publication') return ok(FULL[b.p_slug] ?? null)
    if (name === 'reader_search') return ok(/water/i.test(b.p_q) ? [{ slug: 'tall-story-bbb222', rank: 2, snippet: 'A tall page about <<water>>' }, { slug: 'late-payments-aaa111', rank: 1, snippet: 'Water outages rose and <<water>> bills' }] : [])
    if (name === 'reader_submit_feedback') { sent.push(b); return route.fulfill({ status: 204, headers: hdr }) }
    return route.fulfill({ status: 404, headers: hdr, body: JSON.stringify({ code: 'PGRST202', message: 'nope' }) })
  })
  // pictures: a 1x1 transparent png, so nothing leaves the machine
  await page.route(/\.(webp|jpg|jpeg|png)(\?|$)/, r => r.request().url().startsWith(APP) ? r.continue() : r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') }))

  await step('the home page: masthead, lead story, latest, investigations and subjects, with no sign-in', async () => {
    await goto(APP + '/read')
    await page.getByRole('heading', { level: 1, name: /Understanding South Africa/ }).waitFor()
    await page.getByRole('link', { name: 'Why municipal payments run late' }).first().waitFor()
    await page.getByRole('heading', { name: 'Latest publications' }).waitFor()
    await page.getByRole('heading', { name: 'Investigations', exact: true }).waitFor()
    await page.getByRole('heading', { name: 'Browse by subject' }).waitFor()
    expect((await page.getByText('Nothing has been published yet').count()) === 0, 'must not show the empty state')
  })

  await step('an article opens from its own link: headline, byline, dates, corrections box, contents and numbered sources', async () => {
    await goto(APP + '/read/a/late-payments-aaa111')
    await page.getByRole('heading', { level: 1, name: 'Why municipal payments run late' }).waitFor()
    await page.getByText('SAIRE Research', { exact: true }).first().waitFor()
    await page.getByRole('heading', { name: 'Updates and corrections' }).waitFor()
    await page.getByText('Corrected the 2023/24 figure.').waitFor()
    await page.getByRole('navigation', { name: 'In this article' }).getByRole('link', { name: 'Why it matters' }).waitFor()
    const marker = page.getByRole('link', { name: 'Source 1' })
    await marker.waitFor()
    await page.getByRole('heading', { name: 'Sources' }).waitFor()
    await page.locator('#ref-1').getByText('MFMA payment report').waitFor()
    await page.getByText('Also consulted').waitFor()
    expect(await page.locator('#ref-1 a').getAttribute('href') === 'https://treasury.example/mfma', 'source link')
    expect((await page.getByRole('link', { name: 'Source 2' }).count()) === 0, 'an uncited source must not get a marker')
  })

  await step('reading settings: choosing Dark changes the whole site and is remembered after a reload', async () => {
    await page.getByRole('button', { name: 'Reading settings' }).click()
    await page.getByRole('radio', { name: /Dark/ }).click()
    const bg = () => page.evaluate(() => getComputedStyle(document.querySelector('.reader')).backgroundColor)
    expect(await bg() === 'rgb(31, 30, 28)', `dark background: ${await bg()}`)
    await page.getByRole('radio', { name: /^Aa\s*Serif|Serif/ }).first().click()
    await page.getByRole('slider', { name: 'Text size' }).fill('3')
    const size = await page.evaluate(() => getComputedStyle(document.querySelector('.r-prose')).fontSize)
    expect(size === '21px', `text size: ${size}`)
    await page.reload()
    await page.getByRole('heading', { level: 1, name: 'Why municipal payments run late' }).waitFor()
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.reader')).backgroundColor) === 'rgb(31, 30, 28)', 'dark must persist')
    await page.getByRole('button', { name: 'Reading settings' }).click()
    await page.getByRole('radio', { name: /Paper/ }).click()
    await page.keyboard.press('Escape')
  })

  await step('saving works with no account, and the library keeps it across a reload (on this device)', async () => {
    await page.getByRole('button', { name: 'Save', exact: true }).first().click()
    await page.getByRole('button', { name: 'Saved', exact: true }).first().waitFor()
    await page.reload()
    await page.getByRole('button', { name: 'Saved', exact: true }).first().waitFor()
    await goto(APP + '/read/library')
    await page.getByRole('heading', { name: 'Your library' }).waitFor()
    await page.getByText(/kept on\s+this device/).waitFor()
    await page.getByRole('link', { name: 'Why municipal payments run late' }).waitFor()
    await page.getByRole('button', { name: 'New list' }).click()
    await page.getByLabel('List name').fill('For the weekend')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await page.getByRole('button', { name: 'For the weekend' }).waitFor()
    await page.getByRole('button', { name: 'All saved (1)' }).click()
    await page.getByLabel(/Move “Why municipal/).selectOption({ label: 'For the weekend' })
    await page.getByRole('button', { name: 'For the weekend' }).click()
    await page.getByRole('link', { name: 'Why municipal payments run late' }).waitFor()
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await page.getByText('Nothing saved yet.').waitFor()
  })

  await step('a subject page, following it, and the library lists what is new in it', async () => {
    await goto(APP + '/read/topics')
    await page.getByRole('link', { name: 'Governance & Institutions' }).click()
    await page.getByRole('heading', { level: 1, name: 'Governance & Institutions' }).waitFor()
    await page.getByText('Why governance matters.').waitFor()
    await page.getByRole('link', { name: 'Why municipal payments run late' }).waitFor()
    await page.getByRole('button', { name: 'Follow Governance & Institutions' }).click()
    await page.getByRole('button', { name: 'Following Governance & Institutions' }).waitFor()
    await goto(APP + '/read/library?tab=following')
    await page.getByRole('link', { name: 'Governance & Institutions' }).waitFor()
    await page.getByText('Since you last looked').waitFor()
    await page.getByRole('button', { name: 'Unfollow' }).click()
    await page.getByText('You are not following anything yet.').waitFor()
  })

  await step('an investigation page: background, timeline mixing our entries and published work, and its pieces', async () => {
    await goto(APP + '/read/investigations/late-pay')
    await page.getByRole('heading', { level: 1, name: 'Late payment of suppliers' }).waitFor()
    await page.getByText('We asked why.').waitFor()
    await page.getByText('Questions sent to Treasury').waitFor()
    await page.getByText('Published: Why municipal payments run late').waitFor()
    await page.getByText('Ongoing').first().waitFor()
  })

  await step('portrait stories stay portrait: in scroll, in one-page mode and on a phone', async () => {
    await goto(APP + '/read/a/tall-story-bbb222')
    await page.getByRole('heading', { level: 1, name: 'A portrait story about water' }).waitFor()
    const ratio = async () => page.evaluate(() => { const el = document.querySelector('[aria-label^="Page "]'); const r = el.getBoundingClientRect(); return r.height / r.width })
    let r = await ratio()
    expect(Math.abs(r - 1123 / 794) < 0.03, `scroll ratio ${r}`)
    await page.getByRole('button', { name: /One page at a time/ }).click()
    r = await ratio()
    expect(Math.abs(r - 1123 / 794) < 0.03, `slides ratio ${r}`)
    await page.getByRole('button', { name: 'Next page' }).click()
    await page.getByText('Page 2 of 2').waitFor()
    await page.setViewportSize({ width: 390, height: 800 })
    r = await ratio()
    expect(Math.abs(r - 1123 / 794) < 0.03, `phone ratio ${r}`)
    const w = await page.evaluate(() => document.querySelector('[aria-label^="Page "]').getBoundingClientRect().width)
    expect(w <= 390, `fits the phone: ${w}`)
    await page.setViewportSize({ width: 1600, height: 1000 })
    await goto(APP + '/read/a/wide-story-ccc333')
    await page.getByRole('heading', { level: 1, name: 'A landscape story about roads' }).waitFor()
    const lr = await page.evaluate(() => { const el = document.querySelector('[aria-label="Page 1 of 1"]'); const q = el.getBoundingClientRect(); return q.width / q.height })
    expect(Math.abs(lr - 1280 / 720) < 0.03, `landscape ratio ${lr}`)
    await page.getByText('Read this story as plain text').click()
    await page.getByText('A tall page about water').last().waitFor()
  })

  await step('search: suggestions, highlighted results, filters, history and an honest empty state', async () => {
    await goto(APP + '/read/search')
    await page.getByLabel('Search SAIRE').fill('water')
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await page.getByText('2 results for “water”').waitFor()
    expect((await page.locator('mark').count()) >= 2, 'matches should be highlighted')
    await page.getByLabel('Kind').selectOption('special')
    await page.getByText('1 result for “water”').waitFor()
    await page.getByLabel('Search SAIRE').fill('zzzz')
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await page.getByText(/No published work matches “zzzz”/).waitFor()
    await goto(APP + '/read/search')
    await page.getByRole('button', { name: 'water' }).waitFor()
    await page.getByLabel('Search SAIRE').fill('gover')
    await page.getByRole('link', { name: /Governance & Institutions/ }).first().waitFor()
  })

  await step('a withdrawn piece says it was withdrawn and why; an unknown address is not found', async () => {
    await goto(APP + '/read/a/gone-ddd444')
    await page.getByRole('heading', { name: 'A withdrawn piece' }).waitFor()
    await page.getByText('The key figure could not be confirmed.').waitFor()
    await goto(APP + '/read/a/does-not-exist')
    await page.getByText(/not found|isn.t here|couldn.t find/i).first().waitFor()
  })

  await step('feedback reaches the team: validated, sent with the right kind, and the hidden trap field is empty', async () => {
    await goto(APP + '/read/a/late-payments-aaa111')
    await page.getByRole('button', { name: 'Report a problem' }).click()
    const dlg = page.getByRole('dialog')
    await dlg.getByLabel('What is this about?').selectOption('correction')
    expect(await dlg.getByRole('button', { name: 'Send' }).isDisabled(), 'send is disabled until there is a message')
    await dlg.getByLabel('Your message').fill('The 2023/24 figure in the second section looks wrong; Treasury lists R4.1bn.')
    await dlg.getByRole('button', { name: 'Send' }).click()
    await page.getByText('Your message has reached SAIRE’s editors.').waitFor()
    expect(sent.length === 1 && sent[0].p_kind === 'correction' && sent[0].p_slug === 'late-payments-aaa111' && !sent[0].p_hp, `payload ${JSON.stringify(sent)}`)
  })

  await step('"How we work" explains the process, corrections and privacy, and says what is not offered', async () => {
    await goto(APP + '/read/about')
    await page.getByRole('heading', { name: 'How we work.' }).waitFor()
    await page.getByRole('heading', { name: 'Corrections and feedback' }).waitFor()
    await page.getByText('There is no email service behind this site').waitFor()
  })

  await step('registration is honest: closed, with the reason, and reading still works', async () => {
    await goto(APP + '/register')
    await page.getByText(/Reader accounts are not open yet/).waitFor()
    expect((await page.getByLabel('Email address').count()) === 0, 'no sign-up form while closed')
    await page.getByRole('link', { name: 'Go to the reader site' }).click()
    await page.waitForURL('**/read')
    await goto(APP + '/login')
    await page.getByText('You do not need an account to read.').waitFor()
    await page.getByRole('link', { name: 'Reset password' }).click()
    await page.getByRole('heading', { name: 'Reset your password' }).waitFor()
  })

  await step('the account page works without an account: settings, personalisation, data download and erase', async () => {
    await goto(APP + '/read/account')
    await page.getByRole('heading', { name: 'Account and settings' }).waitFor()
    await page.getByLabel('Suggest reading for me').uncheck()
    await page.getByLabel('Remember what I have read').uncheck()
    const dl = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download my data' }).click()
    expect((await dl).suggestedFilename() === 'saire-reading-data.json', 'download name')
    page.once('dialog', d => d.accept())
    await page.getByRole('button', { name: 'Delete my saved reading and history' }).click()
    await page.getByText(/have been deleted/).waitFor()
  })

  await step('mobile: the bottom bar and menu work, and nothing overflows sideways', async () => {
    await page.setViewportSize({ width: 390, height: 800 })
    await goto(APP + '/read')
    await page.getByRole('navigation', { name: 'Quick links' }).getByRole('link', { name: 'Subjects' }).click()
    await page.waitForURL('**/read/topics')
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(over <= 1, `horizontal overflow ${over}px`)
    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Investigations' }).click()
    await page.waitForURL('**/read/investigations')
  })

  await step('drop-down lists are readable on every background (native option rows use the reader colours)', async () => {
    const lum = rgb => { const [r, g, b] = rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
    for (const theme of ['paper', 'sepia', 'grey', 'dark', 'night']) {
      await page.evaluate(t => localStorage.setItem('saire-reader-prefs', JSON.stringify({ theme: t })), theme)
      await goto(APP + '/read/latest')
      await page.getByRole('heading', { name: 'Latest' }).waitFor()
      const c = await page.evaluate(() => { const o = document.querySelector('.reader select option'); return { c: getComputedStyle(o).color, b: getComputedStyle(o).backgroundColor } })
      expect(contrast(c.c, c.b) >= 4.5, `${theme}: option contrast ${contrast(c.c, c.b).toFixed(1)}`)
    }
    await page.evaluate(() => localStorage.removeItem('saire-reader-prefs'))
  })

  await step('the site raised no script errors', async () => { expect(errors.length === 0, errors.join(' | ').slice(0, 400)) })

  const failed = results.filter(r => r[0] === 'FAIL')
  for (const [s, n] of results) console.log(s, n)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  await browser.close()
  process.exit(failed.length ? 1 : 0)
})()
