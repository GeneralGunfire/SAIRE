import { useEffect, useState } from 'react'

import { btn, btnGhost, Field, input, Notice, Select, textarea, useAction } from '@/components/research/ui'
import { Dialog } from '@/components/ui/dialog'
import type { Article } from '@/lib/articles/api'
import { listPublicInvestigations, listTopics, publicationFor, publicRefsFor, publishToReaders, type Publication, type PublishMeta } from '@/lib/articles/publish'
import { TYPES, type ContentType, type PublicRef } from '@/lib/reader/api'
import { listAssets, STOCK } from '@/lib/story/assets'
import type { ImageRef } from '@/lib/story/model'
import { useAsync } from '@/lib/use-async'

/** The editor's final step: choose how a piece appears to readers, then publish it. Everything here is the public copy only. */
export function PublishDialog({ open, onClose, article, onPublished }: { open: boolean; onClose: () => void; article: Article; onPublished: (a: Article) => void }) {
  const act = useAction()
  const data = useAsync(async () => {
    const [topics, invs, refs, assets, pub] = await Promise.all([listTopics(), listPublicInvestigations(), article.format === 'document' ? publicRefsFor(article) : Promise.resolve<PublicRef[]>([]), listAssets(article.id), publicationFor(article.id)])
    return { topics, invs, refs, assets, pub }
  }, [article.id, open])
  const [type, setType] = useState<ContentType>('article')
  const [topics, setTopics] = useState<string[]>([])
  const [byline, setByline] = useState('')
  const [inv, setInv] = useState('')
  const [featured, setFeatured] = useState(false)
  const [cover, setCover] = useState('')
  const [shown, setShown] = useState<Set<string>>(new Set())
  const [note, setNote] = useState('')

  const d = data.data
  const existing: Publication | null = d?.pub ?? null
  useEffect(() => {
    if (!d) return
    const p = d.pub
    setType(p?.content_type ?? (article.format === 'story' ? 'special' : 'article'))
    setTopics(p?.topics ?? []); setByline(p?.byline === 'SAIRE Research' ? '' : p?.byline ?? ''); setInv(p?.investigation_slug ?? ''); setFeatured(p?.featured ?? false)
    setCover(p?.cover ? `${p.cover.kind}:${p.cover.ref}` : ''); setShown(new Set(d.refs.map(r => r.id))); setNote('')
  }, [d, article.format])

  const coverRef = (): ImageRef | null => { if (!cover) return null; const i = cover.indexOf(':'); return { kind: cover.slice(0, i) as 'asset' | 'stock', ref: cover.slice(i + 1) } }
  const coverOptions = [{ value: '', label: 'No picture' }, ...(d?.assets ?? []).map(a => ({ value: `asset:${a.path}`, label: `From the story: ${a.name ?? 'picture'}` })), ...STOCK.map(s => ({ value: `stock:${s.ref}`, label: s.label }))]
  const toggle = (set: string[], v: string) => (set.includes(v) ? set.filter(x => x !== v) : [...set, v])

  const publish = async () => {
    const meta: PublishMeta = { content_type: type, topics, byline: byline.trim(), investigation_slug: inv || null, featured, cover: coverRef(), references: (d?.refs ?? []).filter(r => shown.has(r.id)), update_note: note }
    const a = await act.run(() => publishToReaders(article, meta))
    if (a) { onPublished(a); onClose() }
  }

  return (
    <Dialog open={open} onClose={onClose} title={existing && existing.state === 'published' ? 'Publish an update to readers' : 'Publish to readers'} size='xl'
      footer={<><button type='button' className={btnGhost} onClick={onClose}>Cancel</button><button type='button' className={btn} disabled={act.pending || !d} onClick={publish}>{act.pending ? 'Publishing…' : existing?.state === 'published' ? 'Publish update' : 'Publish'}</button></>}>
      <div className='space-y-5'>
        <Notice tone='info'>Readers will see a copy of this article exactly as it is now. Your notes, claims, comments, reviews and sources stay private; only what you choose below becomes public.</Notice>
        {act.error && <Notice>{act.error}</Notice>}
        {data.loading && !d && <p className='text-muted-foreground text-sm'>Loading…</p>}
        {data.error && <Notice>The publishing options could not be loaded. Has supabase/saire/011_readers.sql been run?</Notice>}
        {d && (
          <>
            <div className='grid gap-4 sm:grid-cols-2'>
              <Field label='Kind of piece' htmlFor='pb-type'><Select id='pb-type' value={type} onChange={v => v && setType(v as ContentType)} options={TYPES.map(t => ({ value: t.value, label: t.label }))} /></Field>
              <Field label='Byline' hint='Who readers see as the author. Add names yourself; left empty it reads “SAIRE Research”.' htmlFor='pb-by'><input id='pb-by' className={input} maxLength={200} value={byline} placeholder='SAIRE Research' onChange={e => setByline(e.target.value)} /></Field>
            </div>

            <Field label='Subjects' hint='Where readers can find it. Add or edit subjects on the Publishing page.'>
              {d.topics.length === 0 ? <p className='text-muted-foreground text-sm'>There are no subjects yet.</p> : (
                <div className='flex flex-wrap gap-2'>{d.topics.map(t => (
                  <label key={t.slug} className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${topics.includes(t.slug) ? 'bg-primary text-primary-foreground border-transparent' : 'bg-white'}`}>
                    <input type='checkbox' className='sr-only' checked={topics.includes(t.slug)} onChange={() => setTopics(toggle(topics, t.slug))} />{t.name}
                  </label>))}
                </div>
              )}
            </Field>

            <div className='grid gap-4 sm:grid-cols-2'>
              <Field label='Part of a public investigation' htmlFor='pb-inv'><Select id='pb-inv' value={inv} onChange={v => setInv(v ?? '')} placeholder='None' options={d.invs.filter(i => i.published || i.slug === inv).map(i => ({ value: i.slug, label: i.title + (i.published ? '' : ' (not public yet)') }))} /></Field>
              <Field label='Picture for lists and sharing' htmlFor='pb-cover'><Select id='pb-cover' value={cover} onChange={v => setCover(v ?? '')} options={coverOptions} /></Field>
            </div>

            <label className='flex items-start gap-3 text-sm'><input type='checkbox' className='mt-1 accent-[#2a2926]' checked={featured} onChange={e => setFeatured(e.target.checked)} /><span><span className='font-medium'>Feature on the reader home page</span><span className='text-muted-foreground block text-xs'>Featured pieces lead the front page, newest first.</span></span></label>

            {article.format === 'document' && (
              <Field label='Sources shown to readers' hint='Only the title, publisher, date and web address of each source are shown. Untick any you do not want listed. Readers never see your notes or files.'>
                {d.refs.length === 0 ? <p className='text-muted-foreground text-sm'>This article cites no sources, so readers will see no reference list.</p> : (
                  <ul className='max-h-48 divide-y overflow-auto rounded-lg border bg-white'>{d.refs.map(r => (
                    <li key={r.id}><label className='flex cursor-pointer items-start gap-3 px-3 py-2 text-sm'><input type='checkbox' className='mt-0.5' checked={shown.has(r.id)} onChange={() => setShown(s => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n })} /><span className='min-w-0'><span className='font-medium'>{r.title}</span><span className='text-muted-foreground block truncate text-xs'>{[r.publisher, r.url].filter(Boolean).join(' · ') || 'No address'}</span></span></label></li>))}
                  </ul>
                )}
              </Field>
            )}
            {article.format === 'story' && <p className='text-muted-foreground text-xs'>The pictures in this story are copied to the public site. Charts show the saved result of their analysis (the table behind the chart), not the whole dataset.</p>}

            {existing?.state === 'published' && (
              <Field label='What changed (shown to readers)' hint='Optional. Appears under “Updates and corrections” on the piece, with today’s date.' htmlFor='pb-note'><textarea id='pb-note' rows={2} className={textarea} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder='For example: corrected the 2023/24 figure in the third section.' /></Field>
            )}
          </>
        )}
      </div>
    </Dialog>
  )
}
