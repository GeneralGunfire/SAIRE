import { describe, expect, it } from 'vitest'

import {
  aggFnsFor, aggregate, analyse, applyFilters, applyStep, applySteps, bucketDate, checkFormula, compare, correlation, crosstab, describeStep,
  frequency, histogram, inferColumn, isMissingToken, linearFit, median, parseDate, parseNumber, profileTable, resultToText, suggestOperations, trend,
  type Row, type Table,
} from './data-engine'

const table: Table = {
  columns: [
    { name: 'region', type: 'text' }, { name: 'year', type: 'number' }, { name: 'amount', type: 'number' }, { name: 'date', type: 'date' }, { name: 'paid', type: 'boolean' },
  ],
  rows: [
    { region: 'Gauteng', year: 2021, amount: 100, date: '2021-01-15', paid: true },
    { region: 'Gauteng', year: 2022, amount: 150, date: '2022-02-10', paid: true },
    { region: 'Limpopo', year: 2021, amount: 50, date: '2021-03-01', paid: false },
    { region: 'Limpopo', year: 2022, amount: null, date: '2022-04-20', paid: true },
    { region: 'Limpopo', year: 2022, amount: 70, date: '2022-05-05', paid: null },
    { region: null, year: 2022, amount: 10, date: null, paid: true },
  ],
}

describe('parseNumber', () => {
  it('reads numbers the way people write them', () => {
    expect(parseNumber('1,234.56')).toBe(1234.56)
    expect(parseNumber('1 234,56')).toBe(1234.56)
    expect(parseNumber('1.234.567')).toBe(1234567)
    expect(parseNumber('R 1 234')).toBe(1234)
    expect(parseNumber('12%')).toBe(12)
    expect(parseNumber('(123)')).toBe(-123)
    expect(parseNumber('-4.5')).toBe(-4.5)
    expect(parseNumber('1e3')).toBe(1000)
    expect(parseNumber('12,5')).toBe(12.5)
    expect(parseNumber('1,234')).toBe(1234)
    expect(parseNumber('12,345,678')).toBe(12345678)
  })
  it('refuses anything that is not clearly a number', () => {
    for (const s of ['abc', '12abc', '', '1.2.3x', '--', 'N/A', '2021-01-01']) expect(parseNumber(s), s).toBeNull()
    expect(parseNumber(NaN)).toBeNull()
    expect(parseNumber(Infinity)).toBeNull()
  })
})

describe('parseDate', () => {
  it('normalises common formats to ISO', () => {
    expect(parseDate('2023-03-07')).toBe('2023-03-07')
    expect(parseDate('2023/3/7')).toBe('2023-03-07')
    expect(parseDate('07/03/2023')).toBe('2023-03-07') // day first
    expect(parseDate('7 March 2023')).toBe('2023-03-07')
    expect(parseDate('Mar 7, 2023')).toBe('2023-03-07')
    expect(parseDate('March 2023')).toBe('2023-03-01')
    expect(parseDate('2023-03')).toBe('2023-03-01')
    expect(parseDate('2023-03-07T08:30:00Z')).toBe('2023-03-07T08:30:00')
  })
  it('rejects impossible and ambiguous values', () => {
    for (const s of ['31/02/2023', '2023-13-01', 'hello', '12345', '']) expect(parseDate(s), s).toBeNull()
  })
})

describe('missing values', () => {
  it('recognises the usual tokens', () => {
    for (const v of ['', ' ', 'NA', 'n/a', 'null', '-', '#N/A', null, undefined, NaN]) expect(isMissingToken(v), String(v)).toBe(true)
    // real values and category labels must survive
    for (const v of ['0', 0, 'None', 'Unknown', 'none of them', 'false', false]) expect(isMissingToken(v), String(v)).toBe(false)
  })
})

describe('inferColumn', () => {
  it('picks a type only when every present value parses', () => {
    expect(inferColumn(['1', '2', '3,5', '']).type).toBe('number')
    expect(inferColumn(['2021-01-01', '07/03/2023', 'NA']).type).toBe('date')
    expect(inferColumn(['yes', 'no', 'yes']).type).toBe('boolean')
    expect(inferColumn(['a', 'b']).type).toBe('text')
  })
  it('keeps a nearly-numeric column as text and says what did not fit, rather than dropping values', () => {
    const vals = [...Array.from({ length: 19 }, (_, i) => String(i + 1)), 'twenty']
    const r = inferColumn(vals)
    expect(r.type).toBe('text')
    expect(r.note).toContain('twenty')
    expect(r.checks.number.failed).toBe(1)
  })
  it('counts missing values and flags an empty column', () => {
    const r = inferColumn(['', 'NA', null])
    expect(r.missing).toBe(3)
    expect(r.note).toMatch(/missing/i)
  })
})

describe('profileTable', () => {
  const p = Object.fromEntries(profileTable(table).map(x => [x.name, x]))
  it('computes real statistics', () => {
    expect(p.amount.count).toBe(5)
    expect(p.amount.missing).toBe(1)
    expect(p.amount.sum).toBe(380)
    expect(p.amount.mean).toBe(76)
    expect(p.amount.median).toBe(70)
    expect(p.amount.min).toBe(10)
    expect(p.amount.max).toBe(150)
    expect(p.date.min).toBe('2021-01-15')
    expect(p.region.top?.[0]).toEqual({ value: 'Limpopo', count: 3 })
  })
  it('does not compute number statistics for text', () => {
    expect(p.region.mean).toBeUndefined()
    expect(suggestOperations(p.region)).not.toContain('average')
    expect(suggestOperations(p.amount)).toContain('average')
    expect(suggestOperations(p.date)).toContain('trend over time')
  })
})

describe('filters', () => {
  it('filters numbers, text and dates by type', () => {
    expect(applyFilters(table, [{ column: 'amount', op: 'gt', value: 60 }]).length).toBe(3)
    expect(applyFilters(table, [{ column: 'region', op: 'eq', value: 'limpopo' }]).length).toBe(3)
    expect(applyFilters(table, [{ column: 'date', op: 'between', value: '2022-01-01', value2: '2022-12-31' }]).length).toBe(3)
    expect(applyFilters(table, [{ column: 'amount', op: 'empty' }]).length).toBe(1)
    expect(applyFilters(table, [{ column: 'region', op: 'in', value: ['Gauteng', 'Limpopo'] }]).length).toBe(5)
  })
  it('never matches a missing value against a comparison', () => {
    expect(applyFilters(table, [{ column: 'amount', op: 'lt', value: 1000 }]).length).toBe(5)
  })
})

describe('formulas', () => {
  const calc = (expr: string) => applyStep(table, { op: 'calc', name: 'x', expr }).table.rows.map(r => r.x)
  it('does arithmetic on columns', () => {
    expect(calc('[amount] * 2')).toEqual([200, 300, 100, null, 140, 20])
    expect(calc('round([amount] / 3, 1)')[0]).toBe(33.3)
    expect(calc('[amount] > 60')).toEqual([true, true, false, null, true, false])
    expect(calc('upper([region])')[0]).toBe('GAUTENG')
    expect(calc('year([date])')[0]).toBe(2021)
  })
  it('gives a missing result, never a guess, when an input is missing or the division is by zero', () => {
    expect(calc('[amount] / 0').every(v => v === null)).toBe(true)
    expect(calc('[amount] + [year]')[3]).toBeNull()
  })
  it('rejects bad formulas with a plain message', () => {
    expect(checkFormula('[nope] + 1', ['a'])).toContain('nope')
    expect(checkFormula('amount + 1', ['amount'])).toContain('square brackets')
    expect(checkFormula('[a] +', ['a'])).toBeTruthy()
    expect(checkFormula('foo([a])', ['a'])).toContain('Unknown function')
  })
  it('cannot run code: there is no eval, and unknown syntax is an error', () => {
    for (const e of ['process.exit()', 'constructor.constructor("return 1")()', '[a]; alert(1)', 'a => a', '`x`', '__proto__']) expect(checkFormula(e, ['a']), e).toBeTruthy()
  })
})

describe('steps: the working copy', () => {
  it('does not change the input table', () => {
    const copy = JSON.stringify(table)
    applySteps(table, [{ op: 'filter', filters: [{ column: 'region', op: 'eq', value: 'Gauteng' }] }, { op: 'fill', column: 'amount', method: 'mean' }, { op: 'rename', from: 'amount', to: 'rand' }])
    expect(JSON.stringify(table)).toBe(copy)
  })
  it('filters and reports what was removed', () => {
    const r = applyStep(table, { op: 'filter', filters: [{ column: 'region', op: 'eq', value: 'Gauteng' }] })
    expect(r.table.rows.length).toBe(2)
    expect(r.result).toMatchObject({ rowsBefore: 6, rowsAfter: 2, changed: 4 })
  })
  it('removes duplicates keeping the first', () => {
    const t: Table = { columns: [{ name: 'a', type: 'number' }], rows: [{ a: 1 }, { a: 1 }, { a: 2 }] }
    expect(applyStep(t, { op: 'dedupe' }).table.rows).toEqual([{ a: 1 }, { a: 2 }])
  })
  it('fills missing values only where permitted, and says what it used', () => {
    expect(applyStep(table, { op: 'fill', column: 'amount', method: 'median' }).table.rows[3].amount).toBe(70)
    expect(() => applyStep(table, { op: 'fill', column: 'region', method: 'mean' })).toThrow(/number columns/)
    expect(applyStep(table, { op: 'fill', column: 'amount', method: 'drop' }).table.rows.length).toBe(5)
    expect(applyStep(table, { op: 'fill', column: 'region', method: 'value', value: 'Unknown' }).table.rows[5].region).toBe('Unknown')
  })
  it('a type change reports every value it could not convert instead of hiding them', () => {
    const t: Table = { columns: [{ name: 'v', type: 'text' }], rows: [{ v: '10' }, { v: 'ten' }, { v: '3,5' }, { v: null }] }
    const r = applyStep(t, { op: 'cast', column: 'v', to: 'number' })
    expect(r.table.rows.map(x => x.v)).toEqual([10, null, 3.5, null])
    expect(r.result.changed).toBe(1)
    expect(r.result.note).toContain('"ten"')
  })
  it('renames, sorts (missing last) and drops columns', () => {
    expect(applyStep(table, { op: 'rename', from: 'amount', to: 'rand' }).table.columns.map(c => c.name)).toContain('rand')
    expect(() => applyStep(table, { op: 'rename', from: 'amount', to: 'year' })).toThrow(/already exists/)
    const sorted = applyStep(table, { op: 'sort', column: 'amount', dir: 'desc' }).table.rows.map(r => r.amount)
    expect(sorted).toEqual([150, 100, 70, 50, 10, null])
    expect(applyStep(table, { op: 'drop', columns: ['paid'] }).table.columns.length).toBe(4)
  })
  it('stops at a failing step and reports it, keeping the earlier results', () => {
    const r = applySteps(table, [{ op: 'sort', column: 'amount', dir: 'asc' }, { op: 'rename', from: 'ghost', to: 'x' }, { op: 'sort', column: 'year', dir: 'asc' }])
    expect(r.failedAt).toBe(1)
    expect(r.results[1].error).toContain('ghost')
    expect(r.table.rows.length).toBe(6)
  })
  it('describes each step in words', () => {
    expect(describeStep({ op: 'fill', column: 'amount', method: 'median' })).toBe('Fill missing amount with the median')
    expect(describeStep({ op: 'dedupe' })).toContain('identical in every column')
  })
})

describe('aggregate', () => {
  it('groups and calculates real figures', () => {
    const r = aggregate(table, { groupBy: ['region'], measures: [{ col: 'amount', fn: 'sum' }, { col: 'amount', fn: 'avg' }, { fn: 'count', as: 'rows' }], sort: { by: 'sum_amount', dir: 'desc' } })
    expect(r.rows).toEqual([
      { region: 'Gauteng', sum_amount: 250, avg_amount: 125, rows: 2 },
      { region: 'Limpopo', sum_amount: 120, avg_amount: 60, rows: 3 },
    ])
    expect(r.notes.join(' ')).toContain('1 row with no amount was left out')
    expect(r.warnings.join(' ')).toContain('no value in a grouping column')
  })
  it('warns about tiny groups', () => {
    expect(aggregate(table, { groupBy: ['region'], measures: [{ fn: 'count' }] }).warnings.join(' ')).toMatch(/fewer than 5/)
  })
  it('refuses an average of text, naming the column and its type', () => {
    expect(() => aggregate(table, { groupBy: [], measures: [{ col: 'region', fn: 'avg' }] })).toThrow(/cannot be calculated for "region".*text/)
    expect(aggFnsFor('text')).not.toContain('avg')
    expect(aggFnsFor('number')).toContain('avg')
  })
  it('supports date buckets and percentages of a total', () => {
    const r = aggregate(table, { groupBy: [{ col: 'date', bucket: 'year' }], measures: [{ col: 'amount', fn: 'sum' }, { col: 'amount', fn: 'pct', as: 'share' }] })
    expect(r.rows.map(x => x['date (year)'])).toEqual(['2021', '2022'])
    const total = r.rows.reduce((a, x) => a + (x.share as number), 0)
    expect(Math.round(total * 1000) / 1000).toBeLessThanOrEqual(100)
    expect(bucketDate('2023-08-09', 'quarter')).toBe('2023 Q3')
  })
  it('totals with no grouping', () => {
    expect(aggregate(table, { groupBy: [], measures: [{ col: 'amount', fn: 'median' }] }).rows).toEqual([{ median_amount: 70 }])
  })
  it('reports a clear error for an unknown column', () => {
    expect(() => aggregate(table, { groupBy: ['nope'], measures: [{ fn: 'count' }] })).toThrow(/nope/)
  })
})

describe('frequency, distribution, crosstab', () => {
  it('counts values and gives percentages of the rows that have one', () => {
    const r = frequency(table, 'region')
    expect(r.rows).toEqual([{ value: 'Limpopo', count: 3, percent: 60 }, { value: 'Gauteng', count: 2, percent: 40 }])
    expect(r.notes.join(' ')).toContain('no region')
  })
  it('builds a histogram and refuses it for text', () => {
    const h = histogram(table, 'amount', { bins: 3 })
    expect(h.rows.reduce((a, r) => a + (r.count as number), 0)).toBe(5)
    expect(h.warnings.join(' ')).toMatch(/Only 5 values/)
    expect(() => histogram(table, 'region')).toThrow(/number column/)
  })
  it('cross-tabulates and leaves out rows missing either value', () => {
    const r = crosstab(table, 'region', 'year')
    expect(r.rows).toEqual([{ region: 'Gauteng', '2021': 1, '2022': 1 }, { region: 'Limpopo', '2021': 1, '2022': 2 }])
    expect(r.notes.join(' ')).toContain('1 row')
  })
})

describe('trend and compare', () => {
  it('builds a time series and describes the change without claiming a cause', () => {
    const r = trend(table, { dateCol: 'date', valueCol: 'amount', fn: 'sum', bucket: 'year' })
    expect(r.rows).toEqual([{ period: '2021', sum_amount: 150 }, { period: '2022', sum_amount: 220 }])
    expect(r.change).toMatchObject({ first: 150, last: 220, abs: 70 })
    expect(r.warnings.join(' ')).toMatch(/too few to call a trend/)
    expect(r.notes.join(' ')).toMatch(/not zero/)
  })
  it('refuses a trend on a column that is not a date', () => {
    expect(() => trend(table, { dateCol: 'region' })).toThrow(/date column/)
  })
  it('fits a line and flags a weak one', () => {
    expect(linearFit([0, 1, 2, 3], [1, 3, 5, 7])).toMatchObject({ slope: 2, intercept: 1, r2: 1 })
    expect(linearFit([0, 1], [1, 2])).toBeNull()
    const noisy: Table = { columns: [{ name: 'd', type: 'date' }, { name: 'v', type: 'number' }], rows: ['01', '02', '03', '04', '05', '06'].map((m, i) => ({ d: `2023-${m}-01`, v: [5, 1, 9, 2, 8, 3][i] })) }
    expect(trend(noisy, { dateCol: 'd', valueCol: 'v', fn: 'sum', bucket: 'month' }).warnings.join(' ')).toMatch(/weak/)
  })
  it('compares two groups, reports the gap and warns it is not a cause', () => {
    const r = compare(table, { groupCol: 'region', a: 'Gauteng', b: 'Limpopo', valueCol: 'amount', fn: 'avg' })
    expect(r.difference).toMatchObject({ a: 125, b: 60, abs: -65, nA: 2, nB: 3 })
    expect(r.difference.pct).toBeCloseTo(-52)
    expect(r.warnings.join(' ')).toMatch(/does not show why/)
    expect(r.warnings.join(' ')).toMatch(/fewer than 5/)
  })
  it('says so when a group does not exist', () => {
    expect(compare(table, { groupCol: 'region', a: 'Gauteng', b: 'Mars' }).warnings.join(' ')).toContain('"Mars"')
  })
})

describe('correlation', () => {
  it('computes r and warns about causation and small samples', () => {
    const t: Table = { columns: [{ name: 'x', type: 'number' }, { name: 'y', type: 'number' }], rows: [1, 2, 3, 4, 5].map(i => ({ x: i, y: 2 * i })) }
    const c = correlation(t, 'x', 'y')
    expect(c.r).toBeCloseTo(1)
    expect(c.warnings.join(' ')).toMatch(/does not show that one causes/)
    expect(c.warnings.join(' ')).toMatch(/Only 5/)
  })
  it('refuses non-numeric columns', () => {
    expect(() => correlation(table, 'region', 'amount')).toThrow(/cannot be calculated/)
  })
})

describe('analyse (the single entry point Claude calls)', () => {
  it('dispatches each kind and returns plain text for the model', () => {
    const r = analyse(table, { kind: 'aggregate', groupBy: ['region'], measures: [{ col: 'amount', fn: 'sum' }] })
    expect(resultToText(r)).toContain('Gauteng | 250')
    expect(analyse(table, { kind: 'summary', column: 'amount' }).rows[0]).toMatchObject({ column: 'amount', sum: 380, missing: 1 })
    expect(analyse(table, { kind: 'frequency', column: 'region' }).rows.length).toBe(2)
    expect(analyse(table, { kind: 'correlation', x: 'year', y: 'amount' }).rows[0].rows).toBe(5)
  })
  it('propagates plain-language errors instead of guessing', () => {
    expect(() => analyse(table, { kind: 'aggregate', groupBy: [], measures: [{ col: 'region', fn: 'sum' }] })).toThrow(/cannot be calculated/)
  })
  it('truncates a very long result for the model', () => {
    const big: Table = { columns: [{ name: 'a', type: 'number' }], rows: Array.from({ length: 500 }, (_, i) => ({ a: i } as Row)) }
    const text = resultToText({ columns: big.columns, rows: big.rows, notes: [], warnings: [] }, 10)
    expect(text).toContain('490 more rows')
  })
})

describe('median', () => {
  it('handles odd, even and empty', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
    expect(median([])).toBeNull()
  })
})
