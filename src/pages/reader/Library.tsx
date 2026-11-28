import { useMemo, useState } from 'react'

import { Link, useSearchParams } from 'react-router-dom'
import { Pencil, Plus, Trash2 } from 'lucide-react'

import { btnLine, btnSolid, Empty, inputCls, Loading, Meta, Problem, StatusChip, useBundle, useMeta } from '@/components/reader/bits'
import { useViewer } from '@/lib/auth/auth'
import { fmtShort, readingMinutes, type Pub } from '@/lib/reader/api'
import { useReader } from '@/lib/reader/library'
import { updatesSince } from '@/lib/reader/recommend'
import { cn } from '@/lib/utils'

const TABS = [['saved', 'Saved'], ['following', 'Following'], ['history', 'History']] as const

function Where() {
  const { remote, error, merged } = useReader()
  const viewer = useViewer()
  return (
    <div className='bg-r-surface mt-6 rounded-xl px-4 py-3 text-sm leading-relaxed' role='status'>
      {error && <p className='mb-1 font-medium'>{error}</p>}
      {remote ? <p>Your library is saved to your account, so it follows you to any device. Only you can see it.{merged ? ' Reading you had saved on this device before signing in was added.' : ''}</p>
        : <p>Your library is kept on <strong>this device</strong>, in this browser. Clearing the browser’s data removes it. {viewer ? '' : <><Link to='/login' className='underline underline-offset-4'>Sign in</Link> or <Link to='/register' className='underline underline-offset-4'>create an account</Link> to keep it across devices, where accounts are open.</>}</p>}
    </div>
  )
}

export default function Library() {
  useMeta({ title: 'Your library — SAIRE', noindex: true })
  const [sp, setSp] = useSearchParams()
  const tab = (TABS.find(t => t[0] === sp.get('tab'))?.[0] ?? 'saved') as (typeof TABS)[number][0]
  const { bundle, loading, error, err, reload } = useBundle()
  const r = useReader()
  const { lib } = r
  const pubs = useMemo(() => new Map((bundle?.pubs ?? []).map(p => [p.id, p])), [bundle])

  const updates = useMemo(() => (bundle ? updatesSince(bundle.pubs, lib.follows.filter(f => f.kind === 'topic').map(f => f.slug), lib.follows.filter(f => f.kind === 'investigation').map(f => f.slug), lib.settings.updatesSeenAt) : []), [bundle, lib])

  return (
    <div className='mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:py-16'>
      <h1 className='reader-display text-4xl font-bold sm:text-5xl'>Your library</h1>
      <Where />
      <div role='tablist' aria-label='Library' className='border-r-line r-hide-scroll mt-8 flex gap-1 overflow-x-auto border-b'>
        {TABS.map(([k, label]) => (
          <button key={k} role='tab' id={`tab-${k}`} aria-selected={tab === k} aria-controls={`panel-${k}`} onClick={() => setSp({ tab: k }, { replace: true })}
            className={cn('-mb-px inline-flex h-11 shrink-0 items-center gap-2 border-b-2 px-4 text-[0.95rem] font-medium', tab === k ? 'border-r-fg' : 'text-r-muted hover:text-r-fg border-transparent')}>
            {label}
            {k === 'saved' && lib.saves.length > 0 && <span className='text-r-muted text-xs'>{lib.saves.length}</span>}
            {k === 'following' && updates.length > 0 && <span className='bg-r-accent rounded-full px-1.5 text-[0.68rem] font-semibold text-white'>{updates.length} new</span>}
          </button>
        ))}
      </div>

      <div role='tabpanel' id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className='pt-8'>
        {loading && <Loading />}
        {error && <Problem err={err} onRetry={reload} />}
        {bundle && tab === 'saved' && <Saved pubs={pubs} />}
        {bundle && tab === 'following' && <Following pubs={pubs} updates={updates} />}
        {bundle && tab === 'history' && <History pubs={pubs} />}
      </div>
    </div>
  )
}

function Item({ pub, children }: { pub: Pub; children?: React.ReactNode }) {
  return (
    <li className='border-r-line relative flex flex-wrap items-start justify-between gap-4 border-t py-5 first:border-t-0'>
      <div className='min-w-0 flex-1'>
        <Meta pub={pub} />
        <p className='mt-1.5 text-lg leading-snug font-semibold tracking-tight text-balance'><Link to={`/read/a/${pub.slug}`} className='hover:underline'>{pub.title}</Link></p>
      </div>
      <div className='flex items-center gap-2'>{children}</div>
    </li>
  )
}

function Gone({ onRemove }: { onRemove: () => void }) {
  return (
    <li className='border-r-line flex items-center justify-between gap-4 border-t py-5 first:border-t-0'>
      <p className='text-r-muted text-sm'>This piece is no longer published.</p>
      <button type='button' onClick={onRemove} className='text-sm underline underline-offset-4'>Remove</button>
    </li>
  )
}

function Saved({ pubs }: { pubs: Map<string, Pub> }) {
  const { lib, toggleSave, moveSave, createList, renameList, deleteList } = useReader()
  const [list, setList] = useState<string>('all')
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const current = lib.lists.find(l => l.id === list)
  const rows = lib.saves.filter(s => list === 'all' || (list === 'none' ? !s.listId : s.listId === list))

  if (lib.saves.length === 0) return <Empty title='Nothing saved yet.' action={<Link to='/read/latest' className={btnSolid}>Find something to read</Link>}>Use <strong>Save</strong> on any piece to keep it here, ready for later.</Empty>
  return (
    <>
      <div className='flex flex-wrap items-center gap-2' role='group' aria-label='Reading lists'>
        {[['all', `All saved (${lib.saves.length})`], ...(lib.lists.length ? [['none', 'Not in a list']] : []), ...lib.lists.map(l => [l.id, l.name])].map(([id, label]) => (
          <button key={id} type='button' aria-pressed={list === id} onClick={() => setList(id)} className={cn('inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium', list === id ? 'bg-r-fg text-r-bg border-transparent' : 'border-r-line hover:bg-r-surface')}>{label}</button>
        ))}
        {adding ? (
          <form className='flex items-center gap-2' onSubmit={async e => { e.preventDefault(); const id = await createList(name); if (id) setList(id); setName(''); setAdding(false) }}>
            <label className='sr-only' htmlFor='new-list'>List name</label>
            <input id='new-list' autoFocus value={name} maxLength={80} onChange={e => setName(e.target.value)} placeholder='List name' className={cn(inputCls, 'h-9 w-44')} />
            <button type='submit' className={cn(btnSolid, 'h-9')} disabled={!name.trim()}>Add</button>
            <button type='button' className={cn(btnLine, 'h-9')} onClick={() => { setAdding(false); setName('') }}>Cancel</button>
          </form>
        ) : <button type='button' onClick={() => setAdding(true)} className='text-r-muted hover:text-r-fg inline-flex h-9 items-center gap-1.5 px-2 text-sm font-medium'><Plus className='size-4' aria-hidden='true' /> New list</button>}
      </div>
      {current && (
        <div className='mt-4 flex items-center gap-3 text-sm'>
          {renaming === current.id ? (
            <form className='flex items-center gap-2' onSubmit={e => { e.preventDefault(); renameList(current.id, name); setRenaming(null); setName('') }}>
              <input autoFocus aria-label='List name' value={name} maxLength={80} onChange={e => setName(e.target.value)} className={cn(inputCls, 'h-9 w-48')} /><button type='submit' className={cn(btnSolid, 'h-9')}>Save</button>
            </form>
          ) : <button type='button' onClick={() => { setRenaming(current.id); setName(current.name) }} className='text-r-muted inline-flex items-center gap-1.5 underline underline-offset-4'><Pencil className='size-3.5' aria-hidden='true' /> Rename</button>}
          <button type='button' onClick={() => { if (window.confirm(`Delete the list “${current.name}”? The pieces in it stay saved.`)) { deleteList(current.id); setList('all') } }} className='text-r-muted inline-flex items-center gap-1.5 underline underline-offset-4'><Trash2 className='size-3.5' aria-hidden='true' /> Delete list</button>
        </div>
      )}
      <ul className='mt-4'>
        {rows.length === 0 && <li className='text-r-muted py-6 text-sm'>Nothing in this list yet. Use “Move to” on a saved piece to add it.</li>}
        {rows.map(s => {
          const pub = pubs.get(s.pubId)
          if (!pub) return <Gone key={s.pubId} onRemove={() => toggleSave(s.pubId)} />
          return (
            <Item key={s.pubId} pub={pub}>
              {lib.lists.length > 0 && (
                <select aria-label={`Move “${pub.title}” to a list`} value={s.listId ?? ''} onChange={e => moveSave(s.pubId, e.target.value || null)} className='border-r-line bg-r-bg h-9 rounded-lg border px-2 text-sm'>
                  <option value=''>Move to…</option>{lib.lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              )}
              <button type='button' onClick={() => toggleSave(s.pubId)} className='border-r-line hover:bg-r-surface h-9 rounded-lg border px-3 text-sm font-medium'>Remove</button>
            </Item>
          )
        })}
      </ul>
    </>
  )
}

function Following({ pubs, updates }: { pubs: Map<string, Pub>; updates: ReturnType<typeof updatesSince> }) {
  const { lib, toggleFollow, markUpdatesSeen } = useReader()
  const { bundle } = useBundle()
  const topics = lib.follows.filter(f => f.kind === 'topic').map(f => ({ f, t: bundle?.topics.find(t => t.slug === f.slug) }))
  const invs = lib.follows.filter(f => f.kind === 'investigation').map(f => ({ f, i: bundle?.investigations.find(i => i.slug === f.slug) }))
  const more = (bundle?.topics ?? []).filter(t => !lib.follows.some(f => f.kind === 'topic' && f.slug === t.slug))
  void pubs

  return (
    <div className='space-y-12'>
      <section aria-labelledby='upd'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <h2 id='upd' className='reader-kicker'>Since you last looked</h2>
          {updates.length > 0 && <button type='button' onClick={markUpdatesSeen} className='text-sm underline underline-offset-4'>Mark all as seen</button>}
        </div>
        {lib.follows.length === 0 ? <p className='text-r-muted mt-4 text-sm'>Follow a subject or an investigation and new publications and updates will be listed here. These are shown inside SAIRE only: no emails or notifications are sent.</p>
          : updates.length === 0 ? <p className='text-r-muted mt-4 text-sm'>Nothing new in what you follow. You are up to date.</p>
          : <ul className='mt-2'>{updates.map(u => <Item key={u.pub.id} pub={u.pub}><span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', u.kind === 'new' ? 'bg-r-accent text-white' : 'border-r-line border')}>{u.kind === 'new' ? 'New' : 'Updated'}</span></Item>)}</ul>}
      </section>

      <section aria-labelledby='fol'>
        <h2 id='fol' className='reader-kicker'>What you follow</h2>
        {lib.follows.length === 0 && <Empty title='You are not following anything yet.' action={<Link to='/read/topics' className={btnSolid}>Choose subjects</Link>}>Following keeps track of a subject or an investigation for you.</Empty>}
        <ul className='mt-3'>
          {topics.map(({ f, t }) => <li key={`t${f.slug}`} className='border-r-line flex items-center justify-between gap-4 border-t py-4 first:border-t-0'><div><p className='text-xs font-semibold tracking-wide uppercase text-r-accent'>Subject</p><p className='font-semibold tracking-tight'>{t ? <Link to={`/read/topics/${f.slug}`} className='hover:underline'>{t.name}</Link> : f.slug}</p></div><button type='button' onClick={() => toggleFollow('topic', f.slug)} className='border-r-line hover:bg-r-surface h-9 rounded-lg border px-3 text-sm font-medium'>Unfollow</button></li>)}
          {invs.map(({ f, i }) => <li key={`i${f.slug}`} className='border-r-line flex items-center justify-between gap-4 border-t py-4'><div><p className='text-xs font-semibold tracking-wide uppercase text-r-accent'>Investigation</p><p className='font-semibold tracking-tight'>{i ? <Link to={`/read/investigations/${f.slug}`} className='hover:underline'>{i.title}</Link> : f.slug}</p>{i && <div className='mt-1.5'><StatusChip status={i.status} /></div>}</div><button type='button' onClick={() => toggleFollow('investigation', f.slug)} className='border-r-line hover:bg-r-surface h-9 rounded-lg border px-3 text-sm font-medium'>Unfollow</button></li>)}
        </ul>
      </section>

      {more.length > 0 && lib.follows.length > 0 && (
        <section aria-labelledby='more'>
          <h2 id='more' className='reader-kicker'>Subjects you could follow</h2>
          <ul className='mt-4 flex flex-wrap gap-2'>{more.map(t => <li key={t.slug}><button type='button' onClick={() => toggleFollow('topic', t.slug)} className='border-r-line hover:bg-r-surface inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium'><Plus className='size-3.5' aria-hidden='true' />{t.name}</button></li>)}</ul>
        </section>
      )}
    </div>
  )
}

function History({ pubs }: { pubs: Map<string, Pub> }) {
  const { lib, removeHistory, clearHistory, setSettings } = useReader()
  return (
    <>
      {!lib.settings.keepHistory && <div className='bg-r-surface mb-6 rounded-xl px-4 py-3 text-sm'>Reading history is switched off, so nothing new is recorded. <button type='button' className='underline underline-offset-4' onClick={() => setSettings({ keepHistory: true })}>Switch it on</button></div>}
      {lib.history.length === 0 ? <Empty title='No reading history yet.'>Pieces you open are listed here with how far you got, so you can pick them up again. You can turn this off or clear it at any time.</Empty> : (
        <>
          <div className='flex justify-end'><button type='button' onClick={() => { if (window.confirm('Clear all of your reading history?')) clearHistory() }} className='text-sm underline underline-offset-4'>Clear history</button></div>
          <ul>
            {lib.history.map(h => {
              const pub = pubs.get(h.pubId)
              if (!pub) return <Gone key={h.pubId} onRemove={() => removeHistory(h.pubId)} />
              return (
                <Item key={h.pubId} pub={pub}>
                  <div className='text-r-muted w-36 text-right text-xs'>
                    <div className='bg-r-line mb-1.5 h-1 overflow-hidden rounded-full'><div className='bg-r-accent h-full' style={{ width: `${Math.round(h.progress * 100)}%` }} /></div>
                    {h.progress >= 0.9 ? 'Finished' : `${Math.round(h.progress * 100)}% · ${readingMinutes(Math.round(pub.words * (1 - h.progress)))} min left`} · {fmtShort(h.at)}
                  </div>
                  <button type='button' aria-label={`Remove “${pub.title}” from history`} onClick={() => removeHistory(h.pubId)} className='hover:bg-r-surface grid size-9 place-items-center rounded-lg'><Trash2 className='size-4' /></button>
                </Item>
              )
            })}
          </ul>
        </>
      )}
    </>
  )
}
