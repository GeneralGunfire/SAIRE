import { describe, expect, it } from 'vitest'

import type { Table } from './data-engine'
import { CALCULATE_TOOL, dataContext, dataSystemPrompt, numbersIn, runCalculate, untracedFigures } from './data-tool'

const t: Table = {
  columns: [{ name: 'region', type: 'text' }, { name: 'amount', type: 'number' }, { name: 'date', type: 'date' }],
  rows: [
    { region: 'A', amount: 1200, date: '2022-01-01' }, { region: 'A', amount: 800, date: '2022-06-01' },
    { region: 'B', amount: 500, date: '2023-02-01' }, { region: 'B', amount: null, date: '2023-03-01' },
  ],
}

describe('runCalculate', () => {
  it('runs a valid calculation and returns text plus a record of it', () => {
    const r = runCalculate(t, { kind: 'aggregate', groupBy: ['region'], measures: [{ col: 'amount', fn: 'sum' }] })
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.text).toContain('A | 2000')
      expect(r.calc.rows).toEqual([{ region: 'A', sum_amount: 2000 }, { region: 'B', sum_amount: 500 }])
      expect(r.calc.notes.join(' ')).toContain('1 row with no amount')
    }
  })
  it('turns every problem into a readable message for the model to correct', () => {
    expect(runCalculate(t, { kind: 'nonsense' })).toMatchObject({ ok: false })
    expect(runCalculate(t, null)).toMatchObject({ ok: false })
    const bad = runCalculate(t, { kind: 'aggregate', groupBy: [], measures: [{ col: 'region', fn: 'avg' }] })
    expect(bad.ok).toBe(false)
    expect(bad.text).toContain('cannot be calculated for "region"')
    expect(runCalculate(t, { kind: 'trend', dateCol: 'region' }).text).toContain('date column')
  })
  it('exposes the tool with every kind the engine supports', () => {
    expect(CALCULATE_TOOL.input_schema.properties.kind.enum).toEqual(['summary', 'aggregate', 'frequency', 'distribution', 'crosstab', 'trend', 'compare', 'correlation'])
    expect(CALCULATE_TOOL.description).toContain('NEVER'.toLowerCase() === 'x' ? '' : 'Never estimate')
  })
})

describe('dataContext', () => {
  const ctx = dataContext({ title: 'Payments', description: null, source_name: 'Treasury', source_url: null, coverage_start: '2022-01-01', coverage_end: '2023-12-31', notes: null, stepsDescribed: ['Remove duplicate rows (identical in every column)'] }, t)
  it('gives the real profile and says what was done to the data', () => {
    expect(ctx).toContain('Rows: 4. Columns: 3.')
    expect(ctx).toContain('- amount: number, 3 with a value, 1 missing (25%)')
    expect(ctx).toContain('sum 2500')
    expect(ctx).toContain('Remove duplicate rows')
    expect(ctx).toContain('Source: Treasury')
  })
  it('admits what is not recorded rather than inventing it', () => {
    const bare = dataContext({ title: 'x', description: null, source_name: null, source_url: null, coverage_start: null, coverage_end: null, notes: null, stepsDescribed: [] }, t)
    expect(bare).toContain('Source: not recorded')
    expect(bare).toContain('Coverage: not recorded')
    expect(bare).toContain('No transformations')
  })
})

describe('system prompt', () => {
  it('forbids mental arithmetic, causal claims and silent changes', () => {
    const p = dataSystemPrompt()
    expect(p).toContain('NEVER calculate in your head')
    expect(p).toContain('causal claim')
    expect(p).toContain('You cannot change the dataset')
  })
})

describe('untracedFigures', () => {
  const traced = ['A | 2000\nB | 500', 'Rows: 4. mean 833.3333, median 800, sum 2500']
  it('accepts figures that came from a calculation or the profile, in any common format', () => {
    expect(untracedFigures('Region A totals R2 000 [C1] and the mean is 833.33. Median 800.', traced)).toEqual([])
    expect(untracedFigures('The sum was 2,500.', traced)).toEqual([])
  })
  it('flags a figure that was invented or mis-added', () => {
    expect(untracedFigures('Region A is 2000, a 45% share and 7,300 in total.', traced)).toEqual(['45%', '7,300'])
  })
  it('ignores years, list numbers and small counts that are not statistics', () => {
    expect(untracedFigures('1. In 2022 there were 3 groups.\n2. Compare 2023.', traced)).toEqual([])
  })
  it('reads numbers in several formats', () => {
    const s = numbersIn('R1 234 567,5 and 12.5% and -3')
    expect(s.has('12.5')).toBe(true)
    expect(s.has('-3')).toBe(true)
  })
})
