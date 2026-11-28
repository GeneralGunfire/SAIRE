import { useMemo, useState } from 'react'

import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { FileText, Globe, ImageIcon, LayoutGrid, LayoutList, Plus, Sparkles, StickyNote, Table2, Tags } from 'lucide-react'

import { Assistant } from '@/components/research/assistant'
import { AddSourceDialog } from '@/components/research/source-add'
import { sourceMeta, VerificationChip } from '@/components/research/source-bits'
import { btn, btnGhost, btnSm, Chip, EmptyState, ErrorState, input, Notice, SearchBox, Select, TagList, useAction, useConfirm } from '@/components/research/ui'
import { SetupNotice } from '@/components/team/ui'
import { Dialog } from '@/components/ui/dialog'
import { Loading } from '@/components/ui/loading'
import { isSetupError } from '@/lib/research/db'
import { listInvestigations } from '@/lib/research/investigations'
import { listSources, listTags, listUsage, renameTag, type SourceSort } from '@/lib/research/sources'
import { fmtDate, SOURCE_TYPES, sourceTypeLabel, VERIFICATION, type SourceRow } from '@/lib/research/types'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { usePermissions } from '@/lib/team/roles'
import { cn } from '@/lib/utils'
import { DatePicker } from '@/components/ui/date-picker'

const SORTS = [
  { value: 'added', label: 'Recently added' },
  { value: 'published', label: 'Publication date' },
  { value: 'updated', label: 'Recently changed' },
  { value: 'title', label: 'Title A to Z' },
] as const
const SHOW = [
  { value: 'recent', label: 'Added in the last 30 days' },
  { value: 'multi', label: 'Used in several investigations' },
  { value: 'unused', label: 'Not used in any investigation' },
  { value: 'notext', label: 'No readable text' },
] as const

const iconFor = (t: string) => (t === 'image' ? ImageIcon : t === 'dataset' || t === 'spreadsheet' ? Table2 : t === 'web_article' || t === 'news_report' || t === 'website' ? Globe : t === 'note' ? StickyNote : FileText)
const DAY = 86_400_000

/** The shared library: every source the team has gathered, reusable across investigations. */
export default function Repository() {
  useTitle('Research Repository — SAIRE Team')
  const navigate = useNavigate()
  const { canWrite } = usePermissions()
  const [params, setParams] = useSearchParams()
  const q = (params.get('q') ?? '').trim()
  const type = params.get('type') ?? ''
  const tag = params.get('tag') ?? ''
  const publisher = params.get('publisher') ?? ''
  const status = params.get('status') ?? ''
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const inv = params.get('investigation') ?? ''
  const show = params.get('show') ?? ''
  const sort = (SORTS.some(s => s.value === params.get('sort')) ? params.get('sort') : 'added') as SourceSort
  const archived = params.get('archived') === '1'
  const grid = params.get('layout') === 'grid'

  const [adding, setAdding] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [asking, setAsking] = useState(false)
  const [tagsOpen, setTagsOpen] = useState(false)

  const list = useAsync(() => listSources({ q, type, tag, publisher, from, to, status, archived, sort }), [q, type, tag, publisher, from, to, status, archived, sort])
  const usage = useAsync(listUsage, [])
  const tags = useAsync(listTags, [])
  const invs = useAsync(() => listInvestigations({ sort: 'title' }), [])
  const all = useAsync(() => listSources({ archived: true, sort: 'added' }), []) // for publisher choices and "recent" counts

  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k)
    setParams(next, { replace: true })
  }
  const filtering = !!(q || type || tag || publisher || status || from || to || inv || show)
  const usedIn = (id: string) => usage.data?.get(id) ?? []

  const rows = useMemo(() => {
    const now = Date.now()
    return (list.data ?? []).filter(s => {
      const u = usedIn(s.id)
      if (inv && !u.includes(inv)) return false
      if (show === 'recent' && now - new Date(s.created_at).getTime() > 30 * DAY) return false
      if (show === 'multi' && u.length < 2) return false
      if (show === 'unused' && u.length > 0) return false
      if (show === 'notext' && s.extraction_status === 'ok') return false
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.data, usage.data, inv, show])

  const publishers = useMemo(() => [...new Set((all.data ?? []).map(s => s.publisher).filter((p): p is string => !!p))].sort((a, b) => a.localeCompare(b)), [all.data])
  const chosen = (list.data ?? []).filter(s => selected.includes(s.id))
  const toggle = (id: string) => setSelected(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id].slice(-20)))
  const setup = isSetupError(list.err)

  return (
    <div data-wide>
      <div className='flex flex-wrap items-end justify-between gap-4'>
        <div>
          <h1 className='text-3xl font-bold tracking-[-0.025em] sm:text-4xl'>Research Repository</h1>
          <p className='text-muted-foreground mt-2 max-w-2xl'>Everything the team has collected, in one place. A source is added once and can be used by any investigation.</p>
        </div>
        <div className='flex flex-wrap gap-2'>
          <button type='button' className={btnGhost} onClick={() => setTagsOpen(true)}>
            <Tags className='size-4' aria-hidden='true' /> Tags
          </button>
          {canWrite && (
            <button type='button' className={btn} onClick={() => setAdding(true)}>
              <Plus className='size-4' aria-hidden='true' /> Add to repository
            </button>
          )}
        </div>
      </div>

      {setup ? (
        <div className='mt-8'><SetupNotice /></div>
      ) : (
        <>
          <form role='search' onSubmit={e => e.preventDefault()} className='mt-8 flex flex-wrap gap-2'>
            <SearchBox label='Search the repository' value={q} onCommit={v => set({ q: v })} className='min-w-0 flex-1 sm:max-w-sm' placeholder='Search titles, publishers and the text of documents' />
            <Select aria-label='Type' className='w-40' value={type} onChange={v => set({ type: v })} placeholder='Any type' options={SOURCE_TYPES} />
            <Select aria-label='Tag' className='w-40' value={tag} onChange={v => set({ tag: v })} placeholder='Any tag' options={(tags.data ?? []).map(([t, n]) => ({ value: t, label: `${t} (${n})` }))} />
            <Select aria-label='Publisher' className='w-44' value={publisher} onChange={v => set({ publisher: v })} placeholder='Any publisher' options={publishers.map(p => ({ value: p, label: p }))} />
            <Select aria-label='Verification status' className='w-40' value={status} onChange={v => set({ status: v })} placeholder='Any status' options={VERIFICATION} />
            <Select aria-label='Investigation' className='w-52' value={inv} onChange={v => set({ investigation: v })} placeholder='Any investigation' options={(invs.data ?? []).map(i => ({ value: i.id, label: i.title.slice(0, 50) }))} />
            <Select aria-label='Show' className='w-52' value={show} onChange={v => set({ show: v })} placeholder='Show everything' options={SHOW} />
            <label className='text-muted-foreground flex items-center gap-1.5 text-xs'>
              From
              <DatePicker aria-label='Published from' clearable className='w-40' placeholder='Any' value={from} onChange={v => set({ from: v })} />
            </label>
            <label className='text-muted-foreground flex items-center gap-1.5 text-xs'>
              To
              <DatePicker aria-label='Published to' clearable className='w-40' placeholder='Any' value={to} onChange={v => set({ to: v })} />
            </label>
            <Select aria-label='Sort' className='w-44' value={sort} onChange={v => set({ sort: v === 'added' ? '' : v })} options={SORTS} />
          </form>

          <div className='mt-3 flex flex-wrap items-center justify-between gap-3'>
            <div className='text-muted-foreground flex items-center gap-4 text-xs'>
              <span>{list.data ? `${rows.length} source${rows.length === 1 ? '' : 's'}` : ''}</span>
              <label className='flex items-center gap-1.5'>
                <input type='checkbox' className='accent-[#2a2926]' checked={archived} onChange={e => set({ archived: e.target.checked ? '1' : '' })} /> Include archived
              </label>
              {filtering && (
                <button type='button' className='hover:text-foreground underline underline-offset-4' onClick={() => setParams(archived ? { archived: '1' } : {}, { replace: true })}>
                  Clear filters
                </button>
              )}
            </div>
            <div className='flex items-center gap-1' role='group' aria-label='Layout'>
              <button type='button' aria-pressed={!grid} aria-label='List' title='List' onClick={() => set({ layout: '' })} className={cn('grid size-8 place-items-center rounded-md', !grid ? 'bg-muted' : 'text-muted-foreground hover:bg-muted/60')}>
                <LayoutList className='size-4' />
              </button>
              <button type='button' aria-pressed={grid} aria-label='Grid' title='Grid' onClick={() => set({ layout: 'grid' })} className={cn('grid size-8 place-items-center rounded-md', grid ? 'bg-muted' : 'text-muted-foreground hover:bg-muted/60')}>
                <LayoutGrid className='size-4' />
              </button>
            </div>
          </div>

          {selected.length > 0 && (
            <div className='bg-primary text-primary-foreground sticky top-2 z-10 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm'>
              <span>{selected.length} selected{selected.length === 20 ? ' (the most Claude is given at once)' : ''}</span>
              <span className='flex gap-2'>
                <button type='button' className='bg-primary-foreground text-primary inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium' onClick={() => setAsking(true)}>
                  <Sparkles className='size-3.5' aria-hidden='true' /> Ask Claude about these
                </button>
                <button type='button' className='inline-flex h-8 items-center rounded-md border border-current/30 px-3 text-xs' onClick={() => setSelected([])}>
                  Clear
                </button>
              </span>
            </div>
          )}

          <div className='mt-3'>
            {list.loading && !list.data ? (
              <Loading rows={6} />
            ) : list.error ? (
              <ErrorState message='The repository could not be loaded.' onRetry={list.reload} />
            ) : rows.length === 0 ? (
              filtering ? (
                <EmptyState title='No sources match.'>Try a different search, or clear the filters.</EmptyState>
              ) : (
                <EmptyState title='The repository is empty.' action={canWrite ? <button type='button' className={btn} onClick={() => setAdding(true)}>Add the first source</button> : undefined}>
                  Add web pages, PDFs, reports, records, datasets and notes. Once something is here, any investigation can use it.
                </EmptyState>
              )
            ) : grid ? (
              <ul className='grid gap-4 sm:grid-cols-2 xl:grid-cols-3'>
                {rows.map(s => <GridItem key={s.id} s={s} used={usedIn(s.id).length} picked={selected.includes(s.id)} onPick={() => toggle(s.id)} />)}
              </ul>
            ) : (
              <ul className='divide-y border-y'>
                {rows.map(s => <ListItem key={s.id} s={s} used={usedIn(s.id).length} picked={selected.includes(s.id)} onPick={() => toggle(s.id)} />)}
              </ul>
            )}
          </div>
        </>
      )}

      <AddSourceDialog open={adding} onClose={() => setAdding(false)} onAdded={id => { setAdding(false); navigate(`/team/repository/${id}`) }} />
      <Dialog open={asking} onClose={() => setAsking(false)} title='Ask Claude about the selected sources' size='xl'>
        <Assistant sources={chosen} fixedSelection initialSourceIds={chosen.map(s => s.id)} heading='Claude, with the selected sources' />
      </Dialog>
      <TagsDialog open={tagsOpen} onClose={() => setTagsOpen(false)} tags={tags.data ?? []} onChanged={() => { tags.reload(); list.reload() }} />
    </div>
  )
}

function Flags({ s, used }: { s: SourceRow; used: number }) {
  return (
    <span className='text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs'>
      <span>{used === 0 ? 'Not used yet' : `Used in ${used} investigation${used === 1 ? '' : 's'}`}</span>
      {s.extraction_status === 'ok' ? <span>Text searchable</span> : s.file_path ? <span title={s.extraction_note ?? undefined}>No readable text</span> : null}
      <span>Added {fmtDate(s.created_at)}</span>
    </span>
  )
}

function ListItem({ s, used, picked, onPick }: { s: SourceRow; used: number; picked: boolean; onPick: () => void }) {
  const Icon = iconFor(s.source_type)
  return (
    <li className='flex items-start gap-3 py-3.5'>
      <input type='checkbox' aria-label={`Select ${s.title}`} className='mt-1.5 size-4 accent-[#2a2926]' checked={picked} onChange={onPick} />
      <Icon className='text-muted-foreground mt-1 size-4 shrink-0' aria-hidden='true' />
      <div className='min-w-0 flex-1'>
        <div className='flex flex-wrap items-start justify-between gap-x-4 gap-y-1'>
          <Link to={`/team/repository/${s.id}`} className='min-w-0 font-medium hover:underline'>{s.title}</Link>
          <VerificationChip status={s.verification_status} />
        </div>
        <p className='text-muted-foreground mt-0.5 text-xs'>{sourceMeta(s)}</p>
        {s.description && <p className='text-muted-foreground mt-1 line-clamp-2 max-w-3xl text-sm'>{s.description}</p>}
        <div className='mt-1.5 flex flex-wrap items-center justify-between gap-2'>
          <Flags s={s} used={used} />
          <TagList tags={s.tags} to={t => `/team/repository?tag=${encodeURIComponent(t)}`} />
        </div>
      </div>
    </li>
  )
}

function GridItem({ s, used, picked, onPick }: { s: SourceRow; used: number; picked: boolean; onPick: () => void }) {
  const Icon = iconFor(s.source_type)
  return (
    <li className={cn('hover:bg-muted/40 flex flex-col rounded-xl border bg-white p-4 transition-colors', picked && 'border-foreground')}>
      <div className='flex items-start justify-between gap-2'>
        <span className='bg-secondary/70 grid size-10 place-items-center rounded-lg'>
          <Icon className='size-5' aria-hidden='true' />
        </span>
        <input type='checkbox' aria-label={`Select ${s.title}`} className='size-4 accent-[#2a2926]' checked={picked} onChange={onPick} />
      </div>
      <Link to={`/team/repository/${s.id}`} className='mt-3 line-clamp-3 font-medium hover:underline'>{s.title}</Link>
      <p className='text-muted-foreground mt-1 text-xs'>{sourceMeta(s)}</p>
      <div className='mt-3 flex flex-wrap gap-1.5'><VerificationChip status={s.verification_status} /><Chip tone='soft'>{sourceTypeLabel(s.source_type)}</Chip></div>
      <div className='mt-auto pt-3'><Flags s={s} used={used} /></div>
    </li>
  )
}

function TagsDialog({ open, onClose, tags, onChanged }: { open: boolean; onClose: () => void; tags: [string, number][]; onChanged: () => void }) {
  const confirm = useConfirm()
  const act = useAction()
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState('')
  return (
    <Dialog open={open} onClose={onClose} title='Tags' notice={act.error} footer={<button type='button' className={btnGhost} onClick={onClose}>Done</button>}>
      {tags.length === 0 ? (
        <p className='text-muted-foreground text-sm'>No tags yet. Add tags to a source when you add or edit it.</p>
      ) : (
        <>
          <p className='text-muted-foreground mb-3 text-xs'>Renaming a tag changes it on every source that uses it. Renaming to an existing tag merges them.</p>
          <ul className='divide-y'>
            {tags.map(([t, n]) => (
              <li key={t} className='flex items-center justify-between gap-3 py-2 text-sm'>
                {editing === t ? (
                  <form className='flex flex-1 gap-2' onSubmit={async e => { e.preventDefault(); const ok = await act.run(async () => (await renameTag('sources', t, name), true)); if (ok) { setEditing(null); onChanged() } }}>
                    <input aria-label={`New name for ${t}`} data-autofocus className={cn(input, 'h-8')} value={name} onChange={e => setName(e.target.value)} />
                    <button type='submit' className={btnSm}>Save</button>
                    <button type='button' className={btnSm} onClick={() => setEditing(null)}>Cancel</button>
                  </form>
                ) : (
                  <>
                    <span><Link to={`/team/repository?tag=${encodeURIComponent(t)}`} onClick={onClose} className='hover:underline'>{t}</Link> <span className='text-muted-foreground text-xs'>{n} source{n === 1 ? '' : 's'}</span></span>
                    <span className='flex gap-3 text-xs'>
                      <button type='button' className='underline-offset-4 hover:underline' onClick={() => { setEditing(t); setName(t) }}>Rename</button>
                      <button type='button' className='text-destructive underline-offset-4 hover:underline' onClick={async () => {
                        if (!(await confirm({ title: `Remove the tag “${t}”?`, body: `It is taken off ${n} source${n === 1 ? '' : 's'}. The sources themselves are not touched.`, confirmLabel: 'Remove tag' }))) return
                        await act.run(async () => { await renameTag('sources', t, ''); onChanged() })
                      }}>Remove</button>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {act.error && <div className='mt-3 hidden'><Notice>{act.error}</Notice></div>}
    </Dialog>
  )
}
