import { useState } from 'react'

import { Link, useSearchParams } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'

import { btn, btnGhost, btnSm, Chip, EmptyState, ErrorState, Field, input, Notice, Select, textarea, useAction, useConfirm } from '@/components/research/ui'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import {
  deletePublicInvestigation, deleteTopic, listFeedback, listPublications, listPublicInvestigations, listTopics, saveTopic, savePublicInvestigation, slugOf, unpublish, updateFeedback, updatePublication,
  type FeedbackRow, type PublicInvRow, type TopicRow,
} from '@/lib/articles/publish'
import { FEEDBACK_KINDS, TYPES, typeLabel } from '@/lib/reader/api'
import { STOCK } from '@/lib/story/assets'
import { fmtDate, fmtDateTime } from '@/lib/research/types'
import { usePermissions } from '@/lib/team/roles'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { cn } from '@/lib/utils'

const TABS = [['live', 'Published'], ['topics', 'Subjects'], ['investigations', 'Investigations'], ['feedback', 'Reader feedback']] as const
type Tab = (typeof TABS)[number][0]

/** What readers can see, and the tools that control it. Only editors change anything here. */
export default function Publishing() {
  useTitle('Publishing — SAIRE Team')
  const [sp, setSp] = useSearchParams()
  const tab = (TABS.find(t => t[0] === sp.get('tab'))?.[0] ?? 'live') as Tab
  const { isEditor } = usePermissions()
  const fb = useAsync(listFeedback, [])
  const unread = (fb.data ?? []).filter(f => f.status === 'new').length

  return (
    <div data-wide>
      <h1 className='text-3xl font-bold tracking-[-0.025em] sm:text-4xl'>Publishing</h1>
      <p className='text-muted-foreground mt-2 max-w-2xl'>Everything readers can see is controlled here. Articles become public only when an editor publishes them from Article Studio.</p>
      <p className='mt-3 text-sm'><Link to='/read' target='_blank' className='underline underline-offset-4'>Open the reader site</Link></p>

      <div role='tablist' aria-label='Publishing' className='r-hide-scroll mt-7 flex gap-1 overflow-x-auto border-b'>
        {TABS.map(([k, label]) => (
          <button key={k} role='tab' aria-selected={tab === k} onClick={() => setSp({ tab: k }, { replace: true })} className={cn('-mb-px inline-flex h-10 shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-medium whitespace-nowrap', tab === k ? 'border-foreground' : 'text-muted-foreground hover:text-foreground border-transparent')}>
            {label}{k === 'feedback' && unread > 0 && <span className='rounded-full bg-blue-600 px-1.5 text-[10.5px] font-semibold text-white'>{unread}</span>}
          </button>
        ))}
      </div>
      <div className='pt-7'>
        {!isEditor && <div className='mb-5'><Notice tone='info'>You can look at everything here. Only editors and administrators can change it.</Notice></div>}
        {tab === 'live' && <Live canEdit={isEditor} />}
        {tab === 'topics' && <Topics canEdit={isEditor} />}
        {tab === 'investigations' && <Investigations canEdit={isEditor} />}
        {tab === 'feedback' && <Feedback state={fb} />}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ published ------------------------------------------------------------------ */

function Live({ canEdit }: { canEdit: boolean }) {
  const list = useAsync(listPublications, [])
  const topics = useAsync(listTopics, [])
  const act = useAction()
  const confirm = useConfirm()
  if (list.loading && !list.data) return <Loading rows={4} />
  if (list.error) return <ErrorState message='The publications could not be loaded. Has supabase/saire/011_readers.sql been run?' onRetry={list.reload} />
  const rows = list.data ?? []
  if (!rows.length) return <EmptyState title='Nothing has been published to readers yet.'>Approve an article in <Link to='/team/studio' className='underline underline-offset-4'>Article Studio</Link>, then use “Publish to readers” on its Review tab.</EmptyState>
  return (
    <>
      {act.error && <div className='mb-4'><Notice>{act.error}</Notice></div>}
      <ul className='divide-y'>
        {rows.map(p => (
          <li key={p.id} className='py-4'>
            <div className='flex flex-wrap items-start justify-between gap-3'>
              <div className='min-w-0'>
                <p className='font-medium'>{p.state === 'published' ? <a href={`/read/a/${p.slug}`} target='_blank' rel='noreferrer' className='hover:underline'>{p.title}</a> : p.title}</p>
                <p className='text-muted-foreground mt-1 text-xs'>{typeLabel(p.content_type)} · {p.format === 'story' ? 'Story' : 'Article'} · by {p.byline} · published {fmtDate(p.published_at)}{p.updates.length ? ` · ${p.updates.length} update${p.updates.length === 1 ? '' : 's'}` : ''}</p>
                <p className='mt-1.5 flex flex-wrap gap-1.5'>{p.topics.map(t => <Chip key={t} tone='soft'>{topics.data?.find(x => x.slug === t)?.name ?? t}</Chip>)}</p>
              </div>
              <div className='flex flex-wrap items-center gap-2'>
                <Chip tone={p.state === 'published' ? 'dark' : p.state === 'retracted' ? 'red' : 'soft'}>{p.state === 'published' ? 'Live' : p.state === 'retracted' ? 'Withdrawn' : 'Taken down'}</Chip>
                {p.article_id && <Link to={`/team/studio/${p.article_id}`} className={btnSm}>Open in Studio</Link>}
                {canEdit && p.state === 'published' && (
                  <>
                    <button type='button' className={btnSm} onClick={() => act.run(async () => { await updatePublication(p.id, { featured: !p.featured }); list.reload() })}>{p.featured ? 'Unfeature' : 'Feature'}</button>
                    <button type='button' className={btnSm} onClick={async () => { if (await confirm({ title: 'Take this down?', body: 'It disappears from the reader site, search and recommendations straight away.', confirmLabel: 'Take it down' })) await act.run(async () => { await unpublish(p.id, 'unpublish'); list.reload() }) }}>Take down</button>
                  </>
                )}
              </div>
            </div>
            {canEdit && p.state === 'published' && (
              <div className='mt-3 flex flex-wrap items-center gap-2'>
                <span className='text-muted-foreground text-xs'>Subjects:</span>
                {(topics.data ?? []).map(t => (
                  <label key={t.slug} className={cn('cursor-pointer rounded-full border px-2.5 py-0.5 text-xs', p.topics.includes(t.slug) ? 'bg-primary text-primary-foreground border-transparent' : 'bg-white')}>
                    <input type='checkbox' className='sr-only' checked={p.topics.includes(t.slug)} onChange={() => act.run(async () => { await updatePublication(p.id, { topics: p.topics.includes(t.slug) ? p.topics.filter(x => x !== t.slug) : [...p.topics, t.slug] }); list.reload() })} />{t.name}
                  </label>
                ))}
                <Select aria-label='Kind of piece' className='h-8 w-40 text-xs' value={p.content_type} onChange={v => v && act.run(async () => { await updatePublication(p.id, { content_type: v as never }); list.reload() })} options={TYPES.map(t => ({ value: t.value, label: t.label }))} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

/* ------------------------------------------------------------------ subjects ------------------------------------------------------------------ */

function Topics({ canEdit }: { canEdit: boolean }) {
  const list = useAsync(listTopics, [])
  const [edit, setEdit] = useState<{ t: TopicRow; isNew: boolean } | null>(null)
  const act = useAction()
  const confirm = useConfirm()
  const blank: TopicRow = { slug: '', name: '', summary: '', intro: '', image: '', position: (list.data?.length ?? 0) + 1 }
  if (list.loading && !list.data) return <Loading rows={3} />
  return (
    <>
      <div className='mb-4 flex items-center justify-between gap-3'>
        <p className='text-muted-foreground max-w-xl text-sm'>Subjects are how readers browse. A subject page shows its introduction, related investigations and every piece tagged with it.</p>
        {canEdit && <button type='button' className={btn} onClick={() => setEdit({ t: blank, isNew: true })}><Plus className='size-4' aria-hidden='true' /> New subject</button>}
      </div>
      {act.error && <div className='mb-3'><Notice>{act.error}</Notice></div>}
      {(list.data ?? []).length === 0 ? <EmptyState title='No subjects yet.' /> : (
        <ul className='divide-y'>{(list.data ?? []).map(t => (
          <li key={t.slug} className='flex flex-wrap items-center justify-between gap-3 py-3'>
            <div><p className='font-medium'>{t.name}</p><p className='text-muted-foreground text-xs'>/read/topics/{t.slug}{t.summary ? ` · ${t.summary.slice(0, 80)}` : ''}</p></div>
            {canEdit && <div className='flex gap-2'><button type='button' className={btnSm} onClick={() => setEdit({ t, isNew: false })}>Edit</button><button type='button' aria-label={`Delete ${t.name}`} className={btnSm} onClick={async () => { if (await confirm({ title: `Delete “${t.name}”?`, body: 'Pieces tagged with it stay published, but no longer show under it.', confirmLabel: 'Delete' })) await act.run(async () => { await deleteTopic(t.slug); list.reload() }) }}><Trash2 className='size-3.5' /></button></div>}
          </li>))}
        </ul>
      )}
      {edit && (
        <Editor title={edit.isNew ? 'New subject' : `Edit ${edit.t.name}`} onClose={() => setEdit(null)} onSave={async () => { await saveTopic(edit.t, edit.isNew); list.reload(); setEdit(null) }}>
          <Field label='Name' htmlFor='tp-n'><input id='tp-n' className={input} value={edit.t.name} maxLength={80} onChange={e => setEdit({ ...edit, t: { ...edit.t, name: e.target.value, slug: edit.isNew ? slugOf(e.target.value) : edit.t.slug } })} /></Field>
          <Field label='Address' hint='Part of the web address. Fixed once created.' htmlFor='tp-s'><input id='tp-s' className={input} value={edit.t.slug} disabled={!edit.isNew} onChange={e => setEdit({ ...edit, t: { ...edit.t, slug: slugOf(e.target.value) } })} /></Field>
          <Field label='One-line summary' htmlFor='tp-sum'><input id='tp-sum' className={input} maxLength={300} value={edit.t.summary ?? ''} onChange={e => setEdit({ ...edit, t: { ...edit.t, summary: e.target.value } })} /></Field>
          <Field label='Why it matters' hint='A few paragraphs introducing the subject. Blank lines separate paragraphs.' htmlFor='tp-i'><textarea id='tp-i' rows={5} className={textarea} maxLength={6000} value={edit.t.intro ?? ''} onChange={e => setEdit({ ...edit, t: { ...edit.t, intro: e.target.value } })} /></Field>
          <Field label='Picture' htmlFor='tp-img'><Select id='tp-img' value={edit.t.image ?? ''} onChange={v => setEdit({ ...edit, t: { ...edit.t, image: v ?? '' } })} options={[{ value: '', label: 'None' }, ...STOCK.map(s => ({ value: s.ref, label: s.label })), ...['institutions-civic', 'society-transport', 'economy-small-business', 'infrastructure-energy', 'public-services-water', 'systems-street'].map(n => ({ value: `/assets/saire/${n}.webp`, label: n.replace(/-/g, ' ') }))].filter((o, i, a) => a.findIndex(x => x.value === o.value) === i)} /></Field>
        </Editor>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ investigations ------------------------------------------------------------------ */

function Investigations({ canEdit }: { canEdit: boolean }) {
  const list = useAsync(listPublicInvestigations, [])
  const topics = useAsync(listTopics, [])
  const [edit, setEdit] = useState<{ i: PublicInvRow; isNew: boolean } | null>(null)
  const act = useAction()
  const confirm = useConfirm()
  const blank: PublicInvRow = { slug: '', title: '', summary: '', background: '', status: 'ongoing', image: '', topics: [], timeline: [], published: false, published_at: null }
  if (list.loading && !list.data) return <Loading rows={3} />
  return (
    <>
      <div className='mb-4 flex items-center justify-between gap-3'>
        <p className='text-muted-foreground max-w-xl text-sm'>A public investigation page follows a body of work for readers: its background, a timeline and the pieces published under it. It is separate from the private investigation workspace, and shows only what you write here.</p>
        {canEdit && <button type='button' className={btn} onClick={() => setEdit({ i: blank, isNew: true })}><Plus className='size-4' aria-hidden='true' /> New public page</button>}
      </div>
      {act.error && <div className='mb-3'><Notice>{act.error}</Notice></div>}
      {(list.data ?? []).length === 0 ? <EmptyState title='No public investigation pages yet.' /> : (
        <ul className='divide-y'>{(list.data ?? []).map(i => (
          <li key={i.slug} className='flex flex-wrap items-center justify-between gap-3 py-3'>
            <div><p className='font-medium'>{i.title}</p><p className='text-muted-foreground text-xs'>{i.published ? 'Visible to readers' : 'Draft, not visible'} · {i.status}</p></div>
            {canEdit && <div className='flex gap-2'><button type='button' className={btnSm} onClick={() => setEdit({ i: { ...i, timeline: i.timeline ?? [] }, isNew: false })}>Edit</button><button type='button' aria-label={`Delete ${i.title}`} className={btnSm} onClick={async () => { if (await confirm({ title: `Delete “${i.title}”?`, body: 'Pieces published under it stay published.', confirmLabel: 'Delete' })) await act.run(async () => { await deletePublicInvestigation(i.slug); list.reload() }) }}><Trash2 className='size-3.5' /></button></div>}
          </li>))}
        </ul>
      )}
      {edit && (
        <Editor title={edit.isNew ? 'New public investigation page' : `Edit ${edit.i.title}`} onClose={() => setEdit(null)} onSave={async () => { await savePublicInvestigation(edit.i, edit.isNew); list.reload(); setEdit(null) }}>
          <Field label='Title' htmlFor='iv-t'><input id='iv-t' className={input} maxLength={200} value={edit.i.title} onChange={e => setEdit({ ...edit, i: { ...edit.i, title: e.target.value, slug: edit.isNew ? slugOf(e.target.value) : edit.i.slug } })} /></Field>
          <Field label='Address' htmlFor='iv-s'><input id='iv-s' className={input} value={edit.i.slug} disabled={!edit.isNew} onChange={e => setEdit({ ...edit, i: { ...edit.i, slug: slugOf(e.target.value) } })} /></Field>
          <Field label='Summary' hint='What this investigation is asking, in a few sentences.' htmlFor='iv-su'><textarea id='iv-su' rows={3} className={textarea} maxLength={600} value={edit.i.summary ?? ''} onChange={e => setEdit({ ...edit, i: { ...edit.i, summary: e.target.value } })} /></Field>
          <Field label='Background' hint='Context for readers. Nothing from the private workspace is added automatically.' htmlFor='iv-b'><textarea id='iv-b' rows={5} className={textarea} maxLength={12000} value={edit.i.background ?? ''} onChange={e => setEdit({ ...edit, i: { ...edit.i, background: e.target.value } })} /></Field>
          <div className='grid gap-4 sm:grid-cols-2'>
            <Field label='Status' htmlFor='iv-st'><Select id='iv-st' value={edit.i.status} onChange={v => v && setEdit({ ...edit, i: { ...edit.i, status: v as PublicInvRow['status'] } })} options={[{ value: 'ongoing', label: 'Ongoing' }, { value: 'paused', label: 'Paused' }, { value: 'concluded', label: 'Concluded' }]} /></Field>
            <Field label='Picture' htmlFor='iv-im'><Select id='iv-im' value={edit.i.image ?? ''} onChange={v => setEdit({ ...edit, i: { ...edit.i, image: v ?? '' } })} options={[{ value: '', label: 'None' }, ...STOCK.map(s => ({ value: s.ref, label: s.label }))]} /></Field>
          </div>
          <Field label='Subjects'>
            <div className='flex flex-wrap gap-2'>{(topics.data ?? []).map(t => (
              <label key={t.slug} className={cn('cursor-pointer rounded-full border px-3 py-1 text-sm', edit.i.topics.includes(t.slug) ? 'bg-primary text-primary-foreground border-transparent' : 'bg-white')}>
                <input type='checkbox' className='sr-only' checked={edit.i.topics.includes(t.slug)} onChange={() => setEdit({ ...edit, i: { ...edit.i, topics: edit.i.topics.includes(t.slug) ? edit.i.topics.filter(x => x !== t.slug) : [...edit.i.topics, t.slug] } })} />{t.name}
              </label>))}
            </div>
          </Field>
          <Field label='Timeline' hint='Key developments, in your own words. Published pieces are added to the timeline automatically.'>
            <div className='space-y-2'>
              {edit.i.timeline.map((t, n) => (
                <div key={n} className='grid gap-2 rounded-lg border bg-white p-2 sm:grid-cols-[9rem_1fr_auto]'>
                  <input aria-label='Date' type='date' className={input} value={t.date} onChange={e => setEdit({ ...edit, i: { ...edit.i, timeline: edit.i.timeline.map((x, k) => (k === n ? { ...x, date: e.target.value } : x)) } })} />
                  <div className='space-y-2'>
                    <input aria-label='What happened' placeholder='What happened' className={input} value={t.title} onChange={e => setEdit({ ...edit, i: { ...edit.i, timeline: edit.i.timeline.map((x, k) => (k === n ? { ...x, title: e.target.value } : x)) } })} />
                    <input aria-label='A line of detail' placeholder='A line of detail (optional)' className={input} value={t.note ?? ''} onChange={e => setEdit({ ...edit, i: { ...edit.i, timeline: edit.i.timeline.map((x, k) => (k === n ? { ...x, note: e.target.value } : x)) } })} />
                  </div>
                  <button type='button' aria-label='Remove this entry' className={btnSm} onClick={() => setEdit({ ...edit, i: { ...edit.i, timeline: edit.i.timeline.filter((_, k) => k !== n) } })}><Trash2 className='size-3.5' /></button>
                </div>
              ))}
              <button type='button' className={btnSm} onClick={() => setEdit({ ...edit, i: { ...edit.i, timeline: [...edit.i.timeline, { date: new Date().toISOString().slice(0, 10), title: '' }] } })}><Plus className='size-3.5' aria-hidden='true' /> Add an entry</button>
            </div>
          </Field>
          <label className='flex items-start gap-3 text-sm'><input type='checkbox' className='mt-1 accent-[#2a2926]' checked={edit.i.published} onChange={e => setEdit({ ...edit, i: { ...edit.i, published: e.target.checked } })} /><span><span className='font-medium'>Visible to readers</span><span className='text-muted-foreground block text-xs'>Untick to keep it as a draft.</span></span></label>
        </Editor>
      )}
    </>
  )
}

function Editor({ title, children, onClose, onSave }: { title: string; children: React.ReactNode; onClose: () => void; onSave: () => Promise<void> }) {
  const act = useAction()
  return (
    <div className='fixed inset-0 z-50 grid place-items-center bg-black/40 p-4' onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div role='dialog' aria-modal='true' aria-label={title} className='bg-card max-h-[90dvh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl border p-6 shadow-2xl'>
        <h2 className='text-lg font-semibold'>{title}</h2>
        {act.error && <Notice>{act.error}</Notice>}
        {children}
        <div className='flex justify-end gap-2 pt-2'><button type='button' className={btnGhost} onClick={onClose}>Cancel</button><button type='button' className={btn} disabled={act.pending} onClick={() => void act.run(onSave)}>{act.pending ? 'Saving…' : 'Save'}</button></div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ feedback ------------------------------------------------------------------ */

function Feedback({ state }: { state: ReturnType<typeof useAsync<FeedbackRow[]>> }) {
  const me = useMe()
  const { canWrite } = usePermissions()
  const pubs = useAsync(listPublications, [])
  const [show, setShow] = useState<'open' | 'all'>('open')
  const act = useAction()
  if (state.loading && !state.data) return <Loading rows={3} />
  const rows = (state.data ?? []).filter(f => show === 'all' || f.status === 'new' || f.status === 'seen')
  const title = (id: string | null) => (id ? pubs.data?.find(p => p.id === id)?.title : null)
  const set = (f: FeedbackRow, patch: Parameters<typeof updateFeedback>[1]) => act.run(async () => { await updateFeedback(f.id, patch, me.id); state.reload() })
  return (
    <>
      <div className='mb-4 flex flex-wrap items-center justify-between gap-3'>
        <p className='text-muted-foreground max-w-xl text-sm'>Corrections, doubts, questions and suggestions sent by readers. Only the message (and an email address if the reader chose to give one) is shown here. Check a correction against the evidence before changing anything: approving and publishing an update is still done in Article Studio.</p>
        <div className='flex gap-1 rounded-lg border bg-white p-0.5 text-sm'>{(['open', 'all'] as const).map(k => <button key={k} type='button' aria-pressed={show === k} onClick={() => setShow(k)} className={cn('h-8 rounded-md px-3', show === k && 'bg-primary text-primary-foreground')}>{k === 'open' ? 'To deal with' : 'Everything'}</button>)}</div>
      </div>
      {act.error && <div className='mb-3'><Notice>{act.error}</Notice></div>}
      {rows.length === 0 ? <EmptyState title={show === 'open' ? 'Nothing waiting.' : 'No messages yet.'} /> : (
        <ul className='space-y-3'>{rows.map(f => (
          <li key={f.id} className='rounded-xl border bg-white p-4'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <p className='flex flex-wrap items-center gap-2 text-sm'><Chip tone={f.status === 'new' ? 'dark' : 'soft'}>{f.status === 'new' ? 'New' : f.status === 'seen' ? 'Seen' : f.status === 'resolved' ? 'Resolved' : 'Dismissed'}</Chip><span className='font-medium'>{FEEDBACK_KINDS.find(k => k.value === f.kind)?.label ?? f.kind}</span>{title(f.publication_id) && <span className='text-muted-foreground'>on “{title(f.publication_id)}”</span>}</p>
              <span className='text-muted-foreground text-xs'>{fmtDateTime(f.created_at)}{f.signed_in ? ' · signed-in reader' : ''}</span>
            </div>
            <p className='mt-3 text-sm leading-relaxed whitespace-pre-line'>{f.message}</p>
            {f.contact && <p className='text-muted-foreground mt-2 text-xs'>Reply to: {f.contact}</p>}
            {canWrite && (
              <div className='mt-3 flex flex-wrap items-center gap-2'>
                {f.status === 'new' && <button type='button' className={btnSm} onClick={() => set(f, { status: 'seen' })}>Mark as seen</button>}
                {f.status !== 'resolved' && <button type='button' className={btnSm} onClick={() => set(f, { status: 'resolved' })}>Resolved</button>}
                {f.status !== 'dismissed' && <button type='button' className={btnSm} onClick={() => set(f, { status: 'dismissed' })}>Dismiss</button>}
                {f.publication_id && pubs.data?.find(p => p.id === f.publication_id)?.article_id && <Link className={btnSm} to={`/team/studio/${pubs.data!.find(p => p.id === f.publication_id)!.article_id}`}>Open the article</Link>}
              </div>
            )}
          </li>))}
        </ul>
      )}
    </>
  )
}
