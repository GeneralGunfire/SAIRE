import { describe, expect, it } from 'vitest'

import { addDays, buildActivity, buildAttention, buildCalendar, buildMix, relativeTime, startOfWeek, type MemberRow } from './dashboard'
import type { Investigation } from './queries'

const inv = (id: string, over: Partial<Investigation> = {}): Investigation => ({
  id,
  title: `Investigation ${id}`,
  summary: 'x',
  objectives: 'y',
  research_question: 'What happened?',
  status: 'active',
  created_at: '2026-11-01T08:00:00Z',
  updated_at: '2026-11-01T08:00:00Z',
  ...over,
})

const NOW = new Date('2026-11-28T10:00:00Z').getTime() // a Saturday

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
    expect(items[0].label).toBe('Created')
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
    const joined = items.find(i => i.kind === 'member')
    expect(joined?.text).toBe('was added to the investigation')
    expect(joined?.label).toBe('Member')
  })
})

describe('day arithmetic', () => {
  it('finds the Monday of a week', () => {
    expect(startOfWeek('2026-11-28')).toBe('2026-11-23') // Saturday -> Monday
    expect(startOfWeek('2026-11-23')).toBe('2026-11-23')
    expect(startOfWeek('2026-11-29')).toBe('2026-11-23') // Sunday belongs to the week before the next Monday
  })
  it('adds days across a month end', () => expect(addDays('2026-11-30', 2)).toBe('2026-12-02'))
})

describe('buildCalendar', () => {
  const events = buildActivity('me', [inv('a', { created_at: '2026-11-28T06:00:00Z', updated_at: '2026-11-28T06:00:00Z' }), inv('b', { created_at: '2026-11-18T06:00:00Z', updated_at: '2026-11-18T06:00:00Z' })], [])
  const cal = buildCalendar(events, NOW)

  it('has twelve Monday-first weeks and a 35-day grid', () => {
    expect(cal.weeks).toHaveLength(12)
    expect(cal.days).toHaveLength(35)
    expect(cal.weeks[11].start).toBe('2026-11-23')
    expect(cal.days[0].k).toBe('2026-10-26')
    expect(cal.days[34].k).toBe('2026-11-29')
  })
  it('counts events into this week and last week', () => {
    expect(cal.thisWeek).toBe(1)
    expect(cal.lastWeek).toBe(1)
    expect(cal.month).toBe(2)
  })
  it('marks days after today as future', () => {
    expect(cal.days[34].future).toBe(true)
    expect(cal.days[33].future).toBe(false)
  })
})

describe('buildMix', () => {
  it('splits the last 30 days by type and by who', () => {
    const investigations = [inv('a', { created_at: '2026-11-20T06:00:00Z', updated_at: '2026-11-25T06:00:00Z' }), inv('old', { created_at: '2026-06-01T06:00:00Z', updated_at: '2026-06-01T06:00:00Z' })]
    const members: MemberRow[] = [{ investigation_id: 'a', user_id: 'me', role: 'lead', added_at: '2026-11-20T06:00:00Z' }]
    const mix = buildMix(buildActivity('me', investigations, members), NOW)
    expect(mix.recent).toBe(2)
    expect(mix.types.map(t => t[0]).sort()).toEqual(['Created', 'Updated'])
    expect(mix.people.find(p => p[0] === 'You')?.[1]).toBe(1)
    expect(mix.people.find(p => p[0] === 'Not recorded')?.[1]).toBe(1)
  })
})

describe('buildAttention', () => {
  it('lists only open investigations the user belongs to that lack a research question or a description', () => {
    const rows = [
      inv('ok'),
      inv('nosummary', { summary: null }),
      inv('none', { summary: null, research_question: null, status: 'proposed' }),
      inv('done', { summary: null, status: 'completed' }),
      inv('legacydone', { summary: null, status: 'complete' }),
      inv('notmine', { summary: null }),
    ]
    const out = buildAttention(rows, new Set(['ok', 'nosummary', 'none', 'done', 'legacydone']))
    expect(out.map(o => o.key)).toEqual(['inc-nosummary', 'inc-none'])
    expect(out[0].reason).toBe('Active, missing a description')
    expect(out[1].reason).toContain('a research question and a description')
  })
})

describe('relativeTime', () => {
  it('uses plain words', () => {
    expect(relativeTime('2026-11-28T09:59:30Z', NOW)).toBe('just now')
    expect(relativeTime('2026-11-28T09:15:00Z', NOW)).toBe('45 min ago')
    expect(relativeTime('2026-11-28T05:00:00Z', NOW)).toBe('5 h ago')
    expect(relativeTime('2026-11-27T09:00:00Z', NOW)).toBe('1 d ago')
  })
})
