import { describe, expect, it } from 'vitest'

import { aggregate, histogram, type Table } from '../../../supabase/functions/_shared/data-engine'

import { buildChart, chartRows, describeChart, formatNumber, niceScale, pivot } from './charts'

const t: Table = {
  columns: [{ name: 'region', type: 'text' }, { name: 'year', type: 'text' }, { name: 'amount', type: 'number' }, { name: 'cost', type: 'number' }],
  rows: [
    { region: 'A', year: '2021', amount: 10, cost: 5 }, { region: 'A', year: '2022', amount: 20, cost: 6 },
    { region: 'B', year: '2021', amount: 30, cost: 7 }, { region: 'B', year: '2022', amount: -5, cost: 9 },
  ],
}
const byRegion = aggregate(t, { groupBy: ['region'], measures: [{ col: 'amount', fn: 'sum' }] })

describe('niceScale', () => {
  it('rounds to friendly ticks that cover the data', () => {
    const s = niceScale(0, 97)
    expect(s.min).toBe(0)
    expect(s.max).toBeGreaterThanOrEqual(97)
    expect(s.ticks.every(x => Number.isInteger(x))).toBe(true)
  })
  it('copes with a flat series and negatives', () => {
    const flat = niceScale(5, 5)
    expect(flat.min).toBeLessThan(5)
    expect(flat.max).toBeGreaterThan(5)
    expect(niceScale(-12, 40).min).toBeLessThanOrEqual(-12)
  })
})

describe('formatNumber', () => {
  it('uses plain units', () => {
    expect(formatNumber(1500000)).toBe('1.5 m')
    expect(formatNumber(12.5, '%')).toBe('12.5%')
    expect(formatNumber(1234567, 'R')).toBe('R1.23 m')
  })
})

describe('buildChart', () => {
  it('bar charts take the category and every number column, and are zero-based', () => {
    const m = buildChart(byRegion, { type: 'bar' })
    expect(m.categories).toEqual(['A', 'B'])
    expect(m.series).toEqual([{ name: 'sum_amount', values: [30, 25] }])
    expect(m.zeroBased).toBe(true)
  })
  it('lines are not forced to zero', () => {
    expect(buildChart(byRegion, { type: 'line' }).zeroBased).toBe(false)
  })
  it('pivots a second grouping into series', () => {
    const r = aggregate(t, { groupBy: ['year', 'region'], measures: [{ col: 'amount', fn: 'sum' }] })
    const m = buildChart(r, { type: 'bar', seriesCol: 'region' })
    expect(m.categories).toEqual(['2021', '2022'])
    expect(m.series.map(s => s.name)).toEqual(['A', 'B'])
    expect(m.series[1].values).toEqual([30, -5])
    expect(pivot([{ x: 'a', s: 's1', v: 1 }], 'x', 's', 'v').series[0].values).toEqual([1])
  })
  it('refuses a donut with negative values rather than drawing a nonsense', () => {
    const r = aggregate(t, { groupBy: ['year'], measures: [{ col: 'amount', fn: 'sum' }] })
    expect(buildChart(r, { type: 'pie' }).error).toBeUndefined() // 30 and 25
    const neg = aggregate(t, { groupBy: ['region', 'year'], measures: [{ col: 'amount', fn: 'sum' }] })
    expect(buildChart(neg, { type: 'pie' }).error).toMatch(/negative/)
  })
  it('warns about negatives in bars, mixed scales and missing values', () => {
    const neg = aggregate(t, { groupBy: ['region', 'year'], measures: [{ col: 'amount', fn: 'sum' }] })
    expect(buildChart(neg, { type: 'bar' }).warnings.join(' ')).toMatch(/negative/)
    const scales = { columns: [{ name: 'k', type: 'text' as const }, { name: 'a', type: 'number' as const }, { name: 'b', type: 'number' as const }], rows: [{ k: 'x', a: 1, b: 5000 }, { k: 'y', a: 2, b: null }] }
    const w = buildChart(scales, { type: 'bar' }).warnings.join(' ')
    expect(w).toMatch(/very different scales/)
    expect(w).toMatch(/1 value is missing and left as a gap, not drawn as zero/)
  })
  it('errors clearly when there is nothing to draw', () => {
    expect(buildChart({ columns: byRegion.columns, rows: [] }, { type: 'bar' }).error).toMatch(/no rows/)
    expect(buildChart({ columns: [{ name: 'a', type: 'text' }], rows: [{ a: 'x' }] }, { type: 'bar' }).error).toMatch(/no number column/)
  })
  it('histograms come from a distribution result', () => {
    const h = histogram({ columns: [{ name: 'v', type: 'number' }], rows: [1, 2, 2, 3, 9].map(v => ({ v })) }, 'v', { bins: 4 })
    const m = buildChart(h, { type: 'hist' })
    expect(m.series[0].values.reduce((a, b) => (a ?? 0) + (b ?? 0), 0)).toBe(5)
    expect(m.edges?.length).toBe(5)
    expect(buildChart(byRegion, { type: 'hist' }).error).toMatch(/Distribution/)
  })
  it('scatter needs two number columns, drops incomplete pairs and says causation is not shown', () => {
    expect(buildChart(byRegion, { type: 'scatter', xCol: 'region', yCol: 'amount' }, t).error).toMatch(/number columns/)
    const m = buildChart(byRegion, { type: 'scatter', xCol: 'amount', yCol: 'cost' }, t)
    expect(m.points.length).toBe(4)
    expect(m.warnings.join(' ')).toMatch(/does not show that one causes/)
    expect(m.warnings.join(' ')).toMatch(/Only 4 points/)
  })
  it('exposes the numbers behind a chart and describes it without interpreting it', () => {
    const m = buildChart(byRegion, { type: 'bar' })
    expect(chartRows(m)).toEqual({ columns: ['region', 'sum_amount'], rows: [['A', 30], ['B', 25]] })
    expect(describeChart(m)).toContain('2 region')
  })
})
