// The app's selects are custom (a button that opens a list), not native <select>. This teaches the older tests'
// selectOption / inputValue to drive them, so the same intent ("choose Viewer") still reads the same.
const isCombo = async loc => (await loc.first().getAttribute('role').catch(() => null)) === 'combobox'
function apply(page) {
const Locator = { prototype: Object.getPrototypeOf(page.locator('body')) }
const origSelect = Locator.prototype.selectOption
const origValue = Locator.prototype.inputValue

Locator.prototype.selectOption = async function (arg, opts) {
  if (!(await isCombo(this))) return origSelect.call(this, arg, opts)
  const page = this.page()
  await this.first().click()
  const list = page.getByRole('listbox').last()
  const want = typeof arg === 'string' ? arg : Array.isArray(arg) ? String(arg[0]) : arg
  let option
  if (typeof want === 'string') option = list.locator(`[role=option][data-value="${want}"]`).first()
  else if (want.label !== undefined) option = list.getByRole('option', { name: want.label, exact: true }).first()
  else option = list.locator(`[role=option][data-value="${want.value}"]`).first()
  await option.click()
  return []
}

Locator.prototype.inputValue = async function (opts) {
  if (!(await isCombo(this))) return origValue.call(this, opts)
  return (await this.first().getAttribute('data-value')) ?? ''
}

/** Texts of every option in a custom select, without choosing one. */
Locator.prototype.optionTexts = async function () {
  const page = this.page()
  await this.first().click()
  const t = await page.getByRole('listbox').last().getByRole('option').allInnerTexts()
  await page.keyboard.press('Escape')
  return t.map(x => x.trim())
}
}
/** Chooses a day in the calendar picker: opens it, walks to the right month, clicks the day. */
async function pickDate(page, trigger, iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const month = new Date(Date.UTC(y, m - 1, d)).toLocaleString('en-ZA', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  await trigger.click()
  const head = page.locator('[role=dialog][aria-label="Choose a date"] button[aria-live]')
  for (let i = 0; i < 400; i++) {
    const cur = (await head.innerText()).trim()
    if (cur === month) break
    const cy = parseInt(cur.slice(-4), 10)
    const cm = new Date(`${cur.split(' ')[0]} 1, ${cy}`).getMonth() + 1
    const back = cy * 12 + cm > y * 12 + m
    await page.getByRole('button', { name: back ? 'Previous month' : 'Next month' }).click()
  }
  const long = new Date(Date.UTC(y, m - 1, d)).toLocaleString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  await page.getByRole('gridcell', { name: long }).click()
}
module.exports = { apply, pickDate }
