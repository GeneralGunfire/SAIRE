import { useMemo } from 'react'

import { Link, useSearchParams } from 'react-router-dom'

import { Empty, Loading, Problem, PubRow, SectionHead, useBundle, useMeta } from '@/components/reader/bits'
import { TYPES } from '@/lib/reader/api'
import { cn } from '@/lib/utils'

const chip = (on: boolean) => cn('inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium transition-colors', on ? 'bg-r-fg text-r-bg border-transparent' : 'border-r-line hover:bg-r-surface')

/** Every published piece, newest first, with filters by kind, subject and format. */
export default function Browse() {
  useMeta({ title: 'Latest publications — SAIRE', description: 'Everything SAIRE has published, newest first.' })
  const { bundle, loading, error, err, reload } = useBundle()
  const [sp, setSp] = useSearchParams()
  const type = sp.get('type') ?? ''
  const topic = sp.get('topic') ?? ''
  const format = sp.get('format') ?? ''
  const sort = sp.get('sort') === 'updated' ? 'updated' : 'new'
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }) }

  const topicNames = useMemo(() => Object.fromEntries((bundle?.topics ?? []).map(t => [t.slug, t.name])), [bundle])
  const rows = useMemo(() => {
    if (!bundle) return []
    return bundle.pubs
      .filter(p => (!type || p.type === type) && (!topic || p.topics.includes(topic)) && (!format || p.format === format))
      .sort((a, b) => (sort === 'updated' ? b.updated_at.localeCompare(a.updated_at) : b.published_at.localeCompare(a.published_at)))
  }, [bundle, type, topic, format, sort])
  const usedTypes = useMemo(() => TYPES.filter(t => bundle?.pubs.some(p => p.type === t.value)), [bundle])
  const filtered = !!(type || topic || format)

  return (
    <div className='mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16'>
      <SectionHead kicker='Publications' title='Latest' />
      {loading && <Loading rows={5} />}
      {error && <Problem err={err} onRetry={reload} />}
      {bundle && (
        <>
          <div className='mb-2 space-y-4'>
            {usedTypes.length > 1 && (
              <div className='flex flex-wrap gap-2' role='group' aria-label='Kind'>
                <button type='button' aria-pressed={!type} className={chip(!type)} onClick={() => set('type', '')}>All kinds</button>
                {usedTypes.map(t => <button key={t.value} type='button' aria-pressed={type === t.value} className={chip(type === t.value)} onClick={() => set('type', type === t.value ? '' : t.value)}>{t.label}</button>)}
              </div>
            )}
            <div className='flex flex-wrap items-center gap-x-6 gap-y-3 text-sm'>
              {bundle.topics.some(t => t.count > 0) && (
                <label className='flex items-center gap-2'>Subject
                  <select value={topic} onChange={e => set('topic', e.target.value)} className='border-r-line bg-r-bg h-9 rounded-lg border px-2.5'>
                    <option value=''>All subjects</option>
                    {bundle.topics.filter(t => t.count > 0).map(t => <option key={t.slug} value={t.slug}>{t.name} ({t.count})</option>)}
                  </select>
                </label>
              )}
              <label className='flex items-center gap-2'>Format
                <select value={format} onChange={e => set('format', e.target.value)} className='border-r-line bg-r-bg h-9 rounded-lg border px-2.5'>
                  <option value=''>Any</option><option value='document'>Articles</option><option value='story'>Visual stories</option>
                </select>
              </label>
              <label className='flex items-center gap-2'>Order
                <select value={sort} onChange={e => set('sort', e.target.value === 'updated' ? 'updated' : '')} className='border-r-line bg-r-bg h-9 rounded-lg border px-2.5'>
                  <option value='new'>Newest published</option><option value='updated'>Recently updated</option>
                </select>
              </label>
              {filtered && <button type='button' className='underline underline-offset-4' onClick={() => setSp({}, { replace: true })}>Clear filters</button>}
            </div>
          </div>
          <p className='text-r-muted mt-6 text-sm' role='status'>{rows.length} {rows.length === 1 ? 'piece' : 'pieces'}{filtered ? ' match' : ''}</p>
          <div className='mt-2 max-w-4xl'>
            {rows.length > 0 ? rows.map(p => <PubRow key={p.id} pub={p} topicNames={topicNames} />) : (
              <Empty title={filtered ? 'Nothing matches those filters.' : 'Nothing has been published yet.'} action={filtered ? <button type='button' className='underline underline-offset-4' onClick={() => setSp({}, { replace: true })}>Clear the filters</button> : <Link to='/read/topics' className='underline underline-offset-4'>See what we examine</Link>}>
                {filtered ? 'Try fewer filters.' : 'Published work will appear here, newest first.'}
              </Empty>
            )}
          </div>
        </>
      )}
    </div>
  )
}
