import { describe, expect, it } from 'vitest'

import { buildActivity, buildAttention, dayCounts, relativeTime, type MemberRow } from './dashboard'
import type { Investigation } from './queries'

const inv = (id: string, over: Partial<Investigation> = {}): Investigation => ({
  id,
  title: `Investigation ${id}`,
  summary: 'x',
  objectives: 'y',
  status: 'active',
  created_at: '2026-11-01T08:00:00Z',
  updated_at: '2026-11-01T08:00:00Z',
  ...over,
})

const NOW = new Date('2026-11-28T10:00:00Z').getTime()

describe('buildActivity', () => {
  it('records creation with the lead as actor, newest first', () => {
    const investigations = [inv('a'), inv('b', { created_at: '2026-11-10T08:00:00Z', updated_at: '2026-11-10T08:00:00Z' })]
    const members: MemberRow[] = [
      { investigation_id: 'a', user_id: 'me', role: 'lead', added_at: '2026-11-01T08:00:00Z' },
      { investigation_id: 'b', user_id: 'other', role: 'lead', added_at: '2026-11-10T08:00:00Z' },
    ]
    const items = buildActivity('me', investigations, members)
    expect(items.map(i => i.key)).toEqual(['inv-c-b', 'inv-c-a'])
    expect(items[0].actor).toBe('A team member')
    expect(items[1].actor).toBe('You')
  })

  it('only reports an update when it is clearly after creation', () => {
    const quick = inv('q', { updated_at: '2026-11-01T08:00:20Z' })
    const later = inv('l', { updated_at: '2026-11-05T09:00:00Z' })
    const keys = buildActivity('me', [quick, later], []).map(i => i.key)
    expect(keys).toContain('inv-u-l')
    expect(keys).not.toContain('inv-u-q')
  })

  it('reports non-lead members as joining', () => {
    const members: MemberRow[] = [
      { investigation_id: 'a', user_id: 'me', role: 'lead', added_at: '2026-11-01T08:00:00Z' },
      { investigation_id: 'a', user_id: 'other', role: 'member', added_at: '2026-11-02T08:00:00Z' },
    ]
    const items = buildActivity('me', [inv('a')], members)
    expect(items.find(i => i.kind === 'member')?.text).toBe('was added to the investigation')
  })
})

describe('dayCounts', () => {
  it('returns 28 days, oldest first, counting events on their day', () => {
    const events = buildActivity('me', [inv('a', { created_at: '2026-11-28T06:00:00Z', updated_at: '2026-11-28T06:00:00Z' })], [])
    const days = dayCounts(events, 28, NOW)
    expect(days).toHaveLength(28)
    expect(days[27].day).toBe('2026-11-28')
    expect(days[27].count).toBe(1)
    expect(days[0].count).toBe(0)
  })
})

describe('buildAttention', () => {
  it('lists only open investigations the user belongs to that lack a summary or objectives', () => {
    const rows = [
      inv('ok'),
      inv('nosummary', { summary: null }),
      inv('none', { summary: null, objectives: null, status: 'draft' }),
      inv('done', { summary: null, status: 'complete' }),
      inv('notmine', { summary: null }),
    ]
    const out = buildAttention(rows, new Set(['ok', 'nosummary', 'none', 'done']))
    expect(out.map(o => o.key)).toEqual(['inc-nosummary', 'inc-none'])
    expect(out[1].reason).toContain('a summary or objectives')
  })
})

describe('relativeTime', () => {
  it('uses plain words', () => {
    expect(relativeTime('2026-11-28T09:59:30Z', NOW)).toBe('just now')
    expect(relativeTime('2026-11-28T09:15:00Z', NOW)).toBe('45 min ago')
    expect(relativeTime('2026-11-28T05:00:00Z', NOW)).toBe('5 h ago')
    expect(relativeTime('2026-11-27T09:00:00Z', NOW)).toBe('1 day ago')
  })
})
