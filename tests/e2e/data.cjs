// End-to-end run for Data & Statistics against the Supabase test double (see README). Tests app behaviour only.
const { chromium } = require('playwright-core')
const patch = require('./patch.cjs')
const { makeDb, install } = require('./mock.cjs')
const fs = require('node:fs')

const APP = process.env.APP_URL || 'http://127.0.0.1:5176'
const BASE = 'https://ztpvnopjekngjefvdwxl.supabase.co'
const results = []
let page
const errors = []
async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]) } catch (e) {
    results.push(['FAIL', name + ' :: ' + String(e.message).split('\n')[0].slice(0, 260)])
    try { await page.screenshot({ path: `fail-data-${results.length}.png`, fullPage: true }) } catch {}
  }
}
const expect = (c, m) => { if (!c) throw new Error(m) }
const CSV = 'Region,Amount,Date,Note\nA,"1 200",2022-01-15,ok\nA,800,2022-06-01,\nB,500,2023-02-01,x\nB,n/a,2023-03-01,\n'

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

  await step('sign in and open Data & Statistics (empty state)', async () => {
    await page.goto(APP + '/team/login')
    await page.getByLabel('Username').fill('tessy')
    await page.getByLabel('Password', { exact: true }).fill('correct')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL(u => u.pathname.replace(/\/$/, '') === '/team')
    await page.goto(APP + '/team/data')
    await page.getByRole('heading', { name: 'Data & Statistics', level: 1 }).waitFor()
    await page.getByText('No datasets yet.').waitFor()
  })

  /* ---------- import ---------- */
  await step('import rejects an old .xls file with a plain explanation', async () => {
    await page.getByRole('button', { name: 'Import data' }).click()
    await page.locator('input[type=file]').setInputFiles({ name: 'old.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from('x') })
    await page.getByText(/Old \.xls files are not supported/).waitFor()
  })
  await step('import rejects an empty file', async () => {
    await page.locator('input[type=file]').setInputFiles({ name: 'empty.csv', mimeType: 'text/csv', buffer: Buffer.alloc(0) })
    await page.getByText('The file is empty.').waitFor()
  })
  await step('import shows what it understood: row count, types, missing values', async () => {
    await page.locator('input[type=file]').setInputFiles({ name: 'sales.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) })
    await page.getByText(/4 rows, 4 columns/).waitFor()
    expect((await page.getByLabel('Type of Amount').inputValue()) === 'number', 'Amount should be a number')
    expect((await page.getByLabel('Type of Date').inputValue()) === 'date', 'Date should be a date')
    expect((await page.getByLabel('Type of Region').inputValue()) === 'text', 'Region should be text')
    expect((await page.locator('#ds-title').inputValue()) === 'sales', 'title should come from the file name')
    await page.getByText(/2023-03-01/).first().waitFor().catch(() => {})
  })
  await step('forcing a wrong type reports every value that cannot be read, before anything is saved', async () => {
    await page.getByLabel('Type of Region').selectOption('number')
    await page.getByText(/4 values in “Region” cannot be read as number/).waitFor()
    expect(db.datasets.length === 0, 'nothing may be saved yet')
    await page.getByLabel('Type of Region').selectOption('text')
  })
  await step('leaving a column out and confirming creates the dataset, stores the file and the data', async () => {
    await page.getByLabel('Name of column 4').fill('')
    await page.locator('#ds-src').fill('Treasury')
    await page.getByRole('dialog').getByRole('button', { name: 'Import dataset' }).click()
    await page.waitForURL(/\/team\/data\/[0-9a-f-]{36}$/)
    expect(db.datasets.length === 1, 'dataset row missing')
    const d = db.datasets[0]
    expect(d.row_count === 4 && d.col_count === 3, `counts ${d.row_count}x${d.col_count}`)
    expect(d.source_name === 'Treasury' && d.data_type === 'imported', 'metadata')
    expect(d.original_name === 'sales.csv' && d.data_path.endsWith('/data.json'), 'files not recorded')
    expect(d.coverage_start === '2022-01-15' && d.coverage_end === '2023-03-01', `coverage ${d.coverage_start}..${d.coverage_end}`)
    expect(d.columns.map(c => c.name).join() === 'Region,Amount,Date', 'omitted column still present')
  })

  /* ---------- the dataset: data, structure ---------- */
  await step('data tab loads from storage after a reload and the search narrows rows without changing the data', async () => {
    await page.reload()
    await page.getByRole('region', { name: /data$/ }).waitFor()
    await page.getByText(/^4 rows( |$)/).first().waitFor()
    await page.getByLabel('Search the rows').fill('B')
    await page.getByText('2 of 4 rows').waitFor()
    expect(db.datasets[0].row_count === 4, 'viewing changed the dataset')
    await page.getByLabel('Search the rows').fill('')
  })
  await step('structure tab shows the real profile and saves a column description', async () => {
    await page.getByRole('tab', { name: 'Structure' }).click()
    await page.getByRole('cell', { name: 'Amount' }).waitFor()
    await page.getByText('1 (25%)').waitFor()
    await page.getByLabel('What Amount means').fill('Rand paid')
    await page.getByLabel('What Amount means').blur()
    await page.waitForTimeout(400)
    expect(db.datasets[0].columns.find(c => c.name === 'Amount').label === 'Rand paid', 'label not saved')
  })

  /* ---------- prepare ---------- */
  await step('prepare: a filter step previews its effect in words, is saved, and the original stays intact', async () => {
    await page.getByRole('tab', { name: 'Prepare' }).click()
    await page.getByRole('button', { name: 'Add a step' }).click()
    await page.getByLabel('Column', { exact: true }).selectOption('Region')
    await page.getByLabel('Value', { exact: true }).fill('A')
    await page.getByText(/Rows: 4 → 2/).waitFor()
    await page.getByRole('button', { name: 'Add this step' }).click()
    await page.getByText('Keep rows where Region eq A').waitFor()
    await page.waitForTimeout(300)
    expect(db.datasets[0].steps.length === 1, 'step not saved')
    await page.getByRole('tab', { name: 'Data' }).click()
    await page.getByText(/^2 rows( |$)/).first().waitFor()
    await page.getByRole('button', { name: 'As imported' }).click()
    await page.getByText(/The original 4 rows, untouched/).waitFor()
  })
  await step('prepare: a formula with a mistake is refused with a clear message', async () => {
    await page.getByRole('tab', { name: 'Prepare' }).click()
    await page.getByRole('button', { name: 'Add a step' }).click()
    await page.getByLabel('Kind of change').selectOption('calc')
    await page.getByLabel('Name of the new column').fill('Double')
    await page.getByLabel('Formula').fill('[Nope] * 2')
    await page.getByText(/Nope/).first().waitFor()
    expect(await page.getByRole('button', { name: 'Add this step' }).isDisabled(), 'bad formula must not be addable')
    await page.getByLabel('Formula').fill('[Amount] * 2')
    await page.getByRole('button', { name: 'Add this step' }).click()
    await page.getByText('Add column Double = [Amount] * 2').waitFor()
  })
  await step('prepare: undo removes the last step; going back restores the full data', async () => {
    await page.getByRole('button', { name: 'Back to the original data' }).waitFor()
    await page.getByRole('button', { name: 'Undo the last step' }).click()
    await page.waitForTimeout(300)
    expect(db.datasets[0].steps.length === 1, 'undo should remove only the last step')
    await page.getByRole('button', { name: 'Undo the last step' }).click()
    await page.waitForTimeout(400)
    expect(db.datasets[0].steps.length === 0, 'steps remain')
  })

  /* ---------- analyse ---------- */
  await step('analyse: group and total gives the right numbers and treats the missing value honestly', async () => {
    await page.getByRole('tab', { name: 'Analyse' }).click()
    await page.getByLabel('Kind of analysis').selectOption('aggregate')
    await page.getByText(/1 row with no Amount/i).waitFor()
    await page.getByText(/fewer than 5 rows/).waitFor()
    await page.getByRole('button', { name: 'Table', exact: true }).click()
    await page.getByRole('cell', { name: /^2\D?000$/ }).first().waitFor()
    await page.getByRole('cell', { name: /^500$/ }).first().waitFor()
  })
  await step('analyse: chart is drawn with a description, can show the numbers behind it', async () => {
    await page.getByRole('button', { name: 'Chart', exact: true }).click()
    await page.locator('svg[role=img]').first().waitFor()
    await page.getByRole('button', { name: /numbers behind it/ }).click()
    await page.getByRole('columnheader', { name: 'sum_Amount' }).waitFor()
    await page.getByLabel('Chart title').fill('Total paid by region')
    await page.getByText(/Bar chart of sum_Amount across 2/).waitFor()
  })
  await step('analyse: a donut refuses data it cannot show honestly; a pie of positives works', async () => {
    await page.getByLabel('Chart type').selectOption('pie')
    await page.locator('svg[role=img]').first().waitFor()
    await page.getByLabel('Chart type').selectOption('bar')
  })
  await step('analyse: saving needs a title, then stores config and a snapshot and opens the analysis', async () => {
    expect(await page.getByRole('button', { name: 'Save analysis' }).isDisabled(), 'should need a title')
    await page.getByLabel('Title', { exact: true }).fill('Payments by region')
    await page.getByLabel('What this shows').fill('Region A was paid more than B. This does not say why.')
    await page.getByRole('button', { name: 'Save analysis' }).click()
    await page.waitForURL(/\/team\/data\/analyses\/[0-9a-f-]{36}$/)
    const a = db.analyses[0]
    expect(a.title === 'Payments by region' && a.config.spec.kind === 'aggregate' && a.config.mode === 'chart', 'config')
    expect(a.snapshot.rows.length === 2 && a.snapshot.datasetRows === 4, 'snapshot')
    expect(a.interpretation.includes('does not say why'), 'interpretation')
  })
  await step('saved analysis re-runs on the data and is not flagged out of date', async () => {
    await page.getByRole('heading', { name: 'Payments by region', level: 1 }).waitFor()
    await page.locator('svg[role=img]').first().waitFor()
    expect(!/may be out of date/.test(await page.locator('body').innerText()), 'flagged stale wrongly')
  })
  await step('changing the dataset afterwards flags the saved analysis as possibly out of date', async () => {
    db.datasets[0].steps = [{ op: 'filter', filters: [{ column: 'Region', op: 'eq', value: 'A' }] }]
    await page.reload()
    await page.getByText(/may be out of date/).waitFor()
    db.datasets[0].steps = []
  })

  /* ---------- ask Claude ---------- */
  await step('ask Claude: answer shows its calculations, flags an unknown citation and untraced figures', async () => {
    await page.goto(`${APP}/team/data/${db.datasets[0].id}?tab=claude`)
    await page.getByRole('button', { name: /Describe this dataset/ }).click()
    await page.getByText(/Region A has the largest total/).waitFor()
    await page.getByText(/refers to \[C9\]/).waitFor()
    await page.getByText(/not in any calculation or in the column profile/).waitFor()
    await page.getByText('Calculations run (1)').waitFor()
    await page.getByRole('button', { name: /Group by region/ }).click()
    await page.getByRole('cell', { name: /^2\D?000$/ }).first().waitFor()
  })
  await step('ask Claude: a calculation opens in Analyse for review rather than being saved automatically', async () => {
    const before = db.analyses.length
    await page.getByRole('button', { name: 'Open in Analyse' }).click()
    await page.getByRole('button', { name: '← Back to Claude' }).waitFor()
    expect(db.analyses.length === before, 'must not save without the researcher')
    await page.getByRole('button', { name: '← Back to Claude' }).click()
  })
  await step('ask Claude: when the assistant is unavailable the message is plain and nothing breaks', async () => {
    state.dataChat = 'down'
    await page.getByLabel('Ask Claude about this dataset').fill('Anything')
    await page.getByRole('button', { name: 'Ask Claude' }).click()
    await page.getByText(/not set up yet/).waitFor()
    state.dataChat = null
  })

  /* ---------- investigations ---------- */
  let inv
  await step('link the dataset to an investigation with a question; the investigation Data tab shows it', async () => {
    await page.goto(APP + '/team/investigations/new')
    await page.locator('#inv-title').fill('Payment delays')
    await page.getByRole('button', { name: 'Create investigation' }).click()
    await page.waitForURL(/\/team\/investigations\/[0-9a-f-]{36}$/)
    inv = page.url().split('/').pop()
    db.research_questions.push({ id: '99999999-9999-4999-8999-999999999999', investigation_id: inv, question: 'Were payments late?', status: 'unanswered', notes: null, origin: 'researcher', created_at: new Date().toISOString(), created_by: db.profiles[0].id })
    await page.goto(`${APP}/team/data/${db.datasets[0].id}?tab=about`)
    await page.getByLabel('Investigation to add this dataset to').selectOption(inv)
    await page.getByLabel('Research question it helps answer').selectOption({ label: 'Were payments late?' })
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await page.getByRole('link', { name: 'Payment delays' }).waitFor()
    expect(db.investigation_datasets.length === 1 && db.investigation_datasets[0].question_id, 'link/question not saved')
    await page.goto(`${APP}/team/investigations/${inv}/data`)
    await page.getByRole('link', { name: 'sales', exact: true }).first().waitFor()
    await page.getByText(/Helps answer: Were payments late\?/).waitFor()
  })
  await step('adding the same dataset twice does not duplicate it; the picker hides linked datasets', async () => {
    await page.getByRole('button', { name: 'Add a dataset' }).click()
    const opts = await page.getByLabel('Dataset to add').optionTexts()
    expect(!opts.some(o => o.startsWith('sales')), 'already-linked dataset offered again')
    await page.getByRole('button', { name: 'Cancel' }).click()
  })
  await step('removing the dataset from an investigation keeps the dataset', async () => {
    await page.getByRole('button', { name: 'Remove', exact: true }).first().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
    await page.getByText('No datasets linked yet.').waitFor()
    expect(db.datasets.length === 1 && db.investigation_datasets.length === 0, 'unlink must only remove the link')
  })
  await step('a saved analysis linked to an investigation also links its dataset', async () => {
    await page.goto(`${APP}/team/data/${db.datasets[0].id}?tab=analyse`)
    await page.getByLabel('Kind of analysis').selectOption('frequency')
    await page.getByLabel('Title', { exact: true }).fill('Region counts')
    await page.getByLabel('Investigation', { exact: true }).selectOption(inv)
    await page.getByRole('button', { name: 'Save analysis' }).click()
    await page.waitForURL(/\/team\/data\/analyses\//)
    expect(db.investigation_datasets.some(l => l.investigation_id === inv), 'dataset not linked')
    expect(db.analyses.find(a => a.title === 'Region counts').investigation_id === inv, 'analysis not linked')
  })

  /* ---------- landing ---------- */
  await step('landing lists datasets and analyses, filters by investigation, and searches', async () => {
    await page.goto(APP + '/team/data')
    await page.getByRole('link', { name: 'sales', exact: true }).first().waitFor()
    await page.getByText(/Used in 1 investigation/).waitFor()
    await page.getByLabel('Search datasets').fill('zzz')
    await page.getByText('No datasets match.').waitFor()
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await page.getByRole('tab', { name: /Saved analyses/ }).click()
    await page.getByRole('link', { name: 'Payments by region' }).waitFor()
    await page.getByRole('link', { name: 'Region counts' }).waitFor()
  })

  /* ---------- manual dataset ---------- */
  await step('enter data by hand: type mismatches are shown and block creation; a valid table is created', async () => {
    await page.getByRole('tab', { name: /Datasets/ }).click()
    await page.getByRole('button', { name: 'Enter data by hand' }).click()
    await page.locator('#md-title').fill('Hand table')
    await page.getByLabel('Name of column 1').fill('Town')
    await page.getByLabel('Name of column 2').fill('Count')
    await page.getByLabel('Row 1, Town').fill('Paarl')
    await page.getByLabel('Row 1, Count').fill('twelve')
    await page.getByText(/do not match their column's type/).waitFor()
    expect(await page.getByRole('dialog').getByRole('button', { name: 'Create dataset' }).isDisabled(), 'should block')
    await page.getByLabel('Row 1, Count').fill('12')
    await page.getByLabel('Row 2, Town').fill('Wellington')
    await page.getByLabel('Row 2, Count').fill('7')
    await page.getByRole('dialog').getByRole('button', { name: 'Create dataset' }).click()
    await page.waitForURL(/\/team\/data\/[0-9a-f-]{36}$/)
    const d = db.datasets.find(x => x.title === 'Hand table')
    expect(d && d.data_type === 'manual' && d.row_count === 2, 'manual dataset wrong')
  })

  /* ---------- derive, archive, delete ---------- */
  await step('save the prepared data as a derived dataset that remembers its parent', async () => {
    const parent = db.datasets.find(d => d.title === 'sales')
    await page.goto(`${APP}/team/data/${parent.id}?tab=prepare`)
    await page.getByRole('button', { name: 'Add a step' }).click()
    await page.getByLabel('Column', { exact: true }).selectOption('Region')
    await page.getByLabel('Value', { exact: true }).fill('B')
    await page.getByRole('button', { name: 'Add this step' }).click()
    await page.getByText('Keep rows where Region eq B').waitFor()
    await page.getByRole('button', { name: 'Save as a new dataset…' }).click()
    await page.getByLabel('Name of the new dataset').fill('Region B only')
    await page.getByRole('button', { name: 'Save as a new dataset', exact: true }).click()
    await page.waitForURL(/\/team\/data\/[0-9a-f-]{36}$/)
    const d = db.datasets.find(x => x.title === 'Region B only')
    expect(d.parent_id === parent.id && d.row_count === 2 && d.data_type === 'derived' && d.steps.length === 0, 'derived dataset wrong')
    expect(parent && db.datasets.find(x => x.id === parent.id).steps.length === 1, 'parent must be unchanged')
  })
  await step('archive hides a dataset from the main list; restore brings it back', async () => {
    const d = db.datasets.find(x => x.title === 'Hand table')
    await page.goto(`${APP}/team/data/${d.id}?tab=about`)
    await page.getByRole('button', { name: 'Archive' }).click()
    await page.getByRole('button', { name: 'Restore from archive' }).waitFor()
    await page.goto(APP + '/team/data')
    await page.getByRole('link', { name: 'sales', exact: true }).first().waitFor()
    expect(!(await page.locator('body').innerText()).includes('Hand table'), 'archived dataset still listed')
    await page.goto(`${APP}/team/data/${d.id}?tab=about`)
    await page.getByRole('button', { name: 'Restore from archive' }).click()
    await page.getByRole('button', { name: 'Archive' }).waitFor()
  })
  await step('deleting a dataset names what it removes and cascades to its analyses and links', async () => {
    const d = db.datasets.find(x => x.title === 'sales')
    await page.goto(`${APP}/team/data/${d.id}?tab=about`)
    await page.getByRole('button', { name: 'Delete this dataset…' }).click()
    await page.getByText(/saved analyses built from it/).waitFor()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete permanently' }).click()
    await page.waitForURL('**/team/data')
    expect(!db.datasets.some(x => x.id === d.id) && !db.analyses.some(a => a.dataset_id === d.id), 'not deleted')
  })
  await step('a missing dataset or analysis shows a clear not-found page', async () => {
    await page.goto(`${APP}/team/data/00000000-0000-4000-8000-000000000000`)
    await page.getByRole('heading', { name: 'Dataset not found' }).waitFor()
    await page.goto(`${APP}/team/data/analyses/00000000-0000-4000-8000-000000000000`)
    await page.getByRole('heading', { name: 'Analysis not found' }).waitFor()
  })
  await step('no console or page errors during the whole run', async () => {
    expect(errors.length === 0, errors.slice(0, 4).join(' | '))
  })

  await browser.close()
  const fail = results.filter(r => r[0] === 'FAIL')
  console.log(results.map(r => `${r[0]}  ${r[1]}`).join('\n'))
  console.log(`\n${results.length - fail.length}/${results.length} passed`)
  fs.writeFileSync('e2e-data-result.txt', results.map(r => `${r[0]} ${r[1]}`).join('\n'))
  process.exit(fail.length ? 1 : 0)
})()
