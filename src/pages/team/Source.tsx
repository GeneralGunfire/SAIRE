import { useEffect, useMemo, useState, type ReactNode } from 'react'

import { Link, useNavigate, useParams } from 'react-router-dom'
import { FolderPlus, Sparkles } from 'lucide-react'

import { Assistant } from '@/components/research/assistant'
import { FilePreview } from '@/components/research/file-preview'
import { OpenOriginal, sourceMeta, VerificationChip } from '@/components/research/source-bits'
import { AiBadge, btn, btnDanger, btnGhost, btnSm, Chip, EmptyState, ErrorState, Field, input, Notice, Select, TagInput, TagList, textarea, useAction, useConfirm, useTeam } from '@/components/research/ui'
import { Dialog } from '@/components/ui/dialog'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import { suggestMeta, suggestRelations, type SuggestedMeta } from '@/lib/research/ai'
import { isSetupError } from '@/lib/research/db'
import { linkSources, addRelation, deleteSource, getSource, getSourcesByIds, listRelations, listSources, listTags, setRelationStatus, setSourceText, sourceUsage, updateSource, deleteRelation } from '@/lib/research/sources'
import { listInvestigations } from '@/lib/research/investigations'
import { cleanTags, fmtDate, fmtDateTime, findingKindLabel, RELATIONS, relationLabel, SOURCE_TYPES, sourceTypeLabel, VERIFICATION, type Relation, type Source, type SourceType, type Verification } from '@/lib/research/types'
import { listActivity } from '@/lib/research/work'
import { relativeTime } from '@/lib/team/dashboard'
import { SetupNotice } from '@/components/team/ui'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'

import { NotesAbout } from '@/components/notes/notes-about'

import NotFound from '../NotFound'
import { DatePicker } from '@/components/ui/date-picker'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const Block = ({ title, action, children, id }: { title: string; action?: ReactNode; children: ReactNode; id?: string }) => (
  <section aria-labelledby={id} className='border-border border-t pt-4'>
    <div className='mb-3 flex items-baseline justify-between gap-3'>
      <h2 id={id} className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>{title}</h2>
      {action}
    </div>
    {children}
  </section>
)

export default function SourcePage() {
  const { id = '' } = useParams()
  const valid = UUID.test(id)
  const navigate = useNavigate()
  const me = useMe()
  const confirm = useConfirm()
  const { name } = useTeam()
  const [editing, setEditing] = useState(false)
  const [picking, setPicking] = useState(false)
  const [asking, setAsking] = useState(false)
  const act = useAction()

  const src = useAsync(() => (valid ? getSource(id) : Promise.resolve(null)), [id, valid])
  const usage = useAsync(() => (valid ? sourceUsage(id) : Promise.resolve(null)), [id, valid])
  const rels = useAsync(() => (valid ? listRelations(id) : Promise.resolve([] as Relation[])), [id, valid])
  const activity = useAsync(() => (valid ? listActivity({ sourceId: id, limit: 12 }) : Promise.resolve([])), [id, valid])
  const s = src.data
  useTitle(s ? `${s.title} — Repository` : 'Source — Repository')

  const relatedIds = useMemo(() => [...new Set((rels.data ?? []).map(r => (r.source_id === id ? r.related_id : r.source_id)))], [rels.data, id])
  const related = useAsync(() => getSourcesByIds(relatedIds), [relatedIds.join(',')])

  const refresh = () => {
    src.reload()
    usage.reload()
    rels.reload()
    activity.reload()
  }

  if (!valid) return <NotFound inApp />
  if (isSetupError(src.err)) return <SetupNotice />
  if (src.loading && !src.data) return <Loading variant='detail' />
  if (src.error) return <ErrorState message='This source could not be loaded.' onRetry={src.reload} />
  if (!s) return <NotFound inApp />

  const archived = s.verification_status === 'archived'
  const mine = s.created_by === me.id
  const used = usage.data?.investigations ?? []

  return (
    <div data-wide>
      <Link to='/team/repository' className='text-muted-foreground hover:text-foreground text-sm'>← Research Repository</Link>
      <div className='mt-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3'>
        <div className='min-w-0'>
          <p className='text-muted-foreground text-sm'>{sourceMeta(s)}</p>
          <h1 className='mt-1 max-w-4xl text-3xl font-semibold tracking-[-0.025em] text-balance sm:text-4xl'>{s.title}</h1>
          <div className='mt-3 flex flex-wrap items-center gap-2'>
            <VerificationChip status={s.verification_status} />
            <Chip tone='soft'>{used.length === 0 ? 'Not used yet' : `Used in ${used.length} investigation${used.length === 1 ? '' : 's'}`}</Chip>
            {s.extraction_status === 'ok' ? <Chip tone='soft'>Text searchable</Chip> : s.file_path ? <Chip tone='soft'>No readable text</Chip> : null}
          </div>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <OpenOriginal source={s} />
          <button type='button' className={btnGhost} onClick={() => setPicking(true)}>
            <FolderPlus className='size-4' aria-hidden='true' /> Add to an investigation
          </button>
          <button type='button' className={btnGhost} onClick={() => setEditing(true)}>Edit details</button>
        </div>
      </div>

      <div className='mt-10 grid gap-x-14 gap-y-10 lg:grid-cols-12'>
        <div className='space-y-10 lg:col-span-7'>
          <Block title='About this source' id='about'>
            <dl className='grid grid-cols-[9rem_1fr] gap-y-2.5 text-sm'>
              {([
                ['Type', sourceTypeLabel(s.source_type)],
                ['Publisher', s.publisher],
                ['Author', s.author],
                ['Published', s.published_at && fmtDate(s.published_at)],
                ['Retrieved', s.retrieved_at && fmtDate(s.retrieved_at)],
                ['Category', s.category],
                ['Web address', s.url && <a key='u' href={s.url} target='_blank' rel='noreferrer noopener' className='break-all underline underline-offset-4'>{s.url}</a>],
                ['File', s.file_name && `${s.file_name}${s.file_size ? ` (${(s.file_size / 1024).toFixed(0)} KB)` : ''}`],
                ['Added', `${name(s.created_by)}, ${fmtDate(s.created_at)}`],
              ] as [string, ReactNode][]).filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className='contents'>
                  <dt className='text-muted-foreground'>{k}</dt>
                  <dd className='min-w-0'>{v}</dd>
                </div>
              ))}
            </dl>
            {s.description && <p className='mt-4 max-w-prose text-sm leading-relaxed whitespace-pre-line'>{s.description}</p>}
            {s.tags.length > 0 && <div className='mt-3'><TagList tags={s.tags} to={t => `/team/repository?tag=${encodeURIComponent(t)}`} /></div>}
            {s.notes && (
              <div className='mt-4'>
                <p className='text-muted-foreground text-[11px] font-medium tracking-[0.12em] uppercase'>Researcher notes</p>
                <p className='mt-1 max-w-prose text-sm leading-relaxed whitespace-pre-line'>{s.notes}</p>
              </div>
            )}
          </Block>

          <Verification s={s} onSaved={refresh} />

          {s.file_path && (
            <Block title='The file' id='file'>
              <FilePreview source={s} />
            </Block>
          )}

          <ExtractedText s={s} onSaved={refresh} />
        </div>

        <div className='space-y-10 lg:col-span-5'>
          <Block title='Where it is used' id='used'>
            {usage.loading && !usage.data ? (
              <Loading rows={2} />
            ) : used.length === 0 ? (
              <EmptyState title='Not used in any investigation.'>Add it to an investigation and it will be listed here, with how each one uses it.</EmptyState>
            ) : (
              <ul className='divide-y'>
                {used.map(i => {
                  const link = usage.data!.links.find(l => l.investigation_id === i.id)
                  const qs = usage.data!.questions.filter(q => q.investigation_id === i.id)
                  const fs = usage.data!.findings.filter(f => f.investigation_id === i.id)
                  return (
                    <li key={i.id} className='py-3 first:pt-0'>
                      <Link to={`/team/investigations/${i.id}/sources`} className='font-medium hover:underline'>{i.title}</Link>
                      {link?.relevance_note && <p className='text-muted-foreground mt-0.5 text-sm'>{link.relevance_note}</p>}
                      {qs.map(q => <p key={q.id} className='text-muted-foreground mt-1 text-xs'>Helps answer: “{q.question.slice(0, 100)}”</p>)}
                      {fs.map(f => (
                        <p key={f.id} className='text-muted-foreground mt-1 text-xs'>
                          Supports a finding: <Link to={`/team/investigations/${i.id}/evidence`} className='underline underline-offset-4'>{f.title}</Link> ({findingKindLabel(f.kind)})
                          {f.excerpt && <span className='block italic'>“{f.excerpt.slice(0, 160)}”</span>}
                        </p>
                      ))}
                    </li>
                  )
                })}
              </ul>
            )}
          </Block>

          <Block title='Notes' id='notes'>
            <NotesAbout kind='source' id={s.id} label={s.title} heading='Notes that refer to this source' />
          </Block>

          <Related id={id} rels={rels.data ?? []} related={related.data ?? []} onChanged={rels.reload} loading={rels.loading && !rels.data} />

          <Block title='Claude' id='claude'>
            <div className='space-y-4'>
              <AiMeta s={s} onSaved={refresh} />
              <div>
                <button type='button' className={btnGhost} onClick={() => setAsking(true)}>
                  <Sparkles className='size-4' aria-hidden='true' /> Ask Claude about this source
                </button>
                {s.extraction_status !== 'ok' && <p className='text-muted-foreground mt-1.5 text-xs'>This source has no readable text, so Claude can only work from its listed details.</p>}
              </div>
            </div>
          </Block>

          <Block title='Activity' id='activity'>
            {activity.data && activity.data.length > 0 ? (
              <ol className='divide-y'>
                {activity.data.map(a => (
                  <li key={a.id} className='flex items-baseline justify-between gap-3 py-2 text-sm first:pt-0'>
                    <span><span className='text-muted-foreground'>{name(a.actor_id)} </span>{a.summary}</span>
                    <time dateTime={a.created_at} className='text-muted-foreground shrink-0 text-[11px]' title={fmtDateTime(a.created_at)}>{relativeTime(a.created_at)}</time>
                  </li>
                ))}
              </ol>
            ) : (
              <p className='text-muted-foreground text-sm'>Changes to this source are listed here.</p>
            )}
          </Block>

          <Block title='Manage' id='manage'>
            <div className='flex flex-wrap gap-2'>
              <button type='button' className={btnGhost} disabled={act.pending} onClick={async () => {
                if (!archived && !(await confirm({ title: 'Archive this source?', body: 'It is hidden from normal browsing but stays in every investigation that uses it. You can restore it at any time.', confirmLabel: 'Archive' }))) return
                await act.run(async () => { await updateSource(id, { verification_status: archived ? 'unreviewed' : 'archived' }, archived ? 'Restored the source from the archive' : 'Archived the source'); refresh() })
              }}>
                {archived ? 'Restore from archive' : 'Archive'}
              </button>
              {mine && (
                <button type='button' className={btnDanger} disabled={act.pending} onClick={async () => {
                  const n = used.length
                  if (!(await confirm({ title: 'Delete this source permanently?', body: n ? `It is used in ${n} investigation${n === 1 ? '' : 's'}. Deleting removes it from all of them, along with any quotations saved from it. Archive it instead if you may need it.` : 'The source and its stored file are deleted. This cannot be undone.' }))) return
                  const ok = await act.run(async () => (await deleteSource(id, s.file_path), true))
                  if (ok) navigate('/team/repository', { replace: true })
                }}>
                  Delete permanently
                </button>
              )}
            </div>
            {!mine && <p className='text-muted-foreground mt-2 text-xs'>Only the person who added a source can delete it. Anyone can archive it.</p>}
            {act.error && <div className='mt-3'><Notice>{act.error}</Notice></div>}
          </Block>
        </div>
      </div>

      <EditDialog s={s} open={editing} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); refresh() }} />
      <InvestigationPicker open={picking} onClose={() => setPicking(false)} sourceId={id} already={used.map(i => i.id)} onAdded={refresh} />
      <Dialog open={asking} onClose={() => setAsking(false)} title={`Ask Claude about “${s.title.slice(0, 60)}”`} size='xl'>
        <Assistant sourceId={id} sources={[s]} fixedSelection initialSourceIds={[id]} heading='Claude, with this source' prompts={['Summarise the key findings of this document.', 'Extract every date mentioned, with what happened on each.', 'What claims does this source make, and what evidence does it give for each?', 'What are this source’s limitations or possible biases, from what is shown?', 'What research questions could this source help answer?']} />
      </Dialog>
    </div>
  )
}

/* ---------- verification ---------- */

function Verification({ s, onSaved }: { s: Source; onSaved: () => void }) {
  const [status, setStatus] = useState<Verification>(s.verification_status)
  const [notes, setNotes] = useState(s.verification_notes ?? '')
  const [limits, setLimits] = useState(s.limitations ?? '')
  const act = useAction()
  const dirty = status !== s.verification_status || notes !== (s.verification_notes ?? '') || limits !== (s.limitations ?? '')
  useEffect(() => {
    setStatus(s.verification_status)
    setNotes(s.verification_notes ?? '')
    setLimits(s.limitations ?? '')
  }, [s])
  return (
    <Block title='Verification and reliability' id='verify'>
      <p className='text-muted-foreground max-w-prose text-sm'>This records how far <em>the source</em> can be relied on. It does not make every statement inside it true. Say what you checked, and note any limits, conflicts of interest or gaps.</p>
      <div className='mt-4 space-y-4'>
        <Field label='Status' htmlFor='v-status' hint={VERIFICATION.find(v => v.value === status)?.hint}>
          <Select id='v-status' className='max-w-xs' value={status} onChange={v => setStatus((v || 'unreviewed') as Verification)} options={VERIFICATION} />
        </Field>
        <Field label='Verification notes' htmlFor='v-notes' hint='What you checked, against what, and what you found.'>
          <textarea id='v-notes' className={textarea} rows={3} value={notes} onChange={e => setNotes(e.target.value)} />
        </Field>
        <Field label='Limitations and concerns' htmlFor='v-limits' hint='Conflicts of interest, missing information, methodology or reliability concerns.'>
          <textarea id='v-limits' className={textarea} rows={3} value={limits} onChange={e => setLimits(e.target.value)} />
        </Field>
        <div className='flex items-center gap-3'>
          <button type='button' className={btn} disabled={!dirty || act.pending} onClick={async () => { const ok = await act.run(async () => (await updateSource(s.id, { verification_status: status, verification_notes: notes, limitations: limits }, `Set the status to ${status}`), true)); if (ok) onSaved() }}>
            {act.pending ? 'Saving…' : 'Save verification'}
          </button>
          {dirty && <button type='button' className={btnGhost} onClick={() => { setStatus(s.verification_status); setNotes(s.verification_notes ?? ''); setLimits(s.limitations ?? '') }}>Discard</button>}
        </div>
        {act.error && <Notice>{act.error}</Notice>}
      </div>
    </Block>
  )
}

/* ---------- extracted text ---------- */

function ExtractedText({ s, onSaved }: { s: Source; onSaved: () => void }) {
  const [q, setQ] = useState('')
  const [manual, setManual] = useState(false)
  const [text, setText] = useState('')
  const act = useAction()
  const full = s.extracted_text ?? ''
  const hits = q.trim().length > 1 ? full.toLowerCase().split(q.trim().toLowerCase()).length - 1 : 0
  const shown = full.slice(0, 20000)

  return (
    <Block title='Readable text' id='text' action={<button type='button' className={btnSm} onClick={() => { setManual(true); setText(full) }}>{full ? 'Replace the text' : 'Paste the text in'}</button>}>
      {s.extraction_status === 'ok' ? (
        <>
          <div className='flex flex-wrap items-center gap-3'>
            <input aria-label='Find in the text' className={input + ' max-w-xs'} value={q} onChange={e => setQ(e.target.value)} placeholder='Find in the text' />
            {q.trim().length > 1 && <span className='text-muted-foreground text-xs'>{hits} match{hits === 1 ? '' : 'es'}</span>}
            <span className='text-muted-foreground text-xs'>{full.length.toLocaleString('en-ZA')} characters. This is what Claude reads.</span>
          </div>
          {s.extraction_note && <p className='text-muted-foreground mt-2 text-xs'>{s.extraction_note}</p>}
          <details className='mt-3'>
            <summary className='cursor-pointer text-sm font-medium'>Show the text</summary>
            <pre className='mt-2 max-h-96 overflow-auto rounded-lg border bg-white p-4 text-xs leading-relaxed whitespace-pre-wrap'>{highlight(shown, q)}{full.length > shown.length ? '\n\n… (the rest is not shown here; Claude can read all of it)' : ''}</pre>
          </details>
        </>
      ) : (
        <Notice tone='info'>
          {s.extraction_status === 'failed' ? 'The text could not be read from this source. ' : s.extraction_status === 'unsupported' ? 'The text of this kind of file cannot be read here. ' : 'This source has no readable text. '}
          {s.extraction_note} Search and Claude can only use its listed details. If you have the text, paste it in.
        </Notice>
      )}
      <Dialog open={manual} onClose={() => setManual(false)} title='The text of this source' size='lg' notice={act.error} footer={<><button type='button' className={btnGhost} onClick={() => setManual(false)}>Cancel</button><button type='button' className={btn} disabled={act.pending || !text.trim()} onClick={async () => { const ok = await act.run(async () => (await setSourceText(s.id, text.trim(), 'ok', 'Entered by hand by a researcher.'), true)); if (ok) { setManual(false); onSaved() } }}>{act.pending ? 'Saving…' : 'Save the text'}</button></>}>
        <p className='text-muted-foreground mb-3 text-sm'>Paste the source’s text exactly as it appears. Claude will treat it as the content of this source, so only paste what the source actually says.</p>
        <textarea aria-label='Source text' data-autofocus className={textarea} rows={14} value={text} onChange={e => setText(e.target.value)} />
      </Dialog>
    </Block>
  )
}

function highlight(text: string, q: string): ReactNode {
  const term = q.trim()
  if (term.length < 2) return text
  const parts = text.split(new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'))
  return parts.map((p, i) => (i % 2 ? <mark key={i} className='bg-blue-200'>{p}</mark> : p))
}

/* ---------- Claude-suggested tags and summary, reviewed before anything is saved ---------- */

function AiMeta({ s, onSaved }: { s: Source; onSaved: () => void }) {
  const [meta, setMeta] = useState<SuggestedMeta | null>(null)
  const [tags, setTags] = useState<string[]>([])
  const [summary, setSummary] = useState('')
  const ask = useAction()
  const save = useAction()

  return (
    <div>
      {s.ai_summary && (
        <div className='mb-3 rounded-xl border bg-white p-3'>
          <div className='mb-1 flex items-center gap-2'><p className='text-muted-foreground text-[11px] font-medium tracking-[0.12em] uppercase'>Summary</p><AiBadge reviewed /></div>
          <p className='text-sm leading-relaxed whitespace-pre-line'>{s.ai_summary}</p>
        </div>
      )}
      {!meta ? (
        <button type='button' className={btnSm} disabled={ask.pending} onClick={async () => { const m = await ask.run(() => suggestMeta(s.id)); if (m) { setMeta(m); setTags(m.tags); setSummary(m.summary) } }}>
          {ask.pending ? 'Asking Claude…' : s.ai_summary ? 'Suggest tags and a new summary' : 'Suggest tags and a summary'}
        </button>
      ) : (
        <div className='space-y-3 rounded-xl border border-blue-600/30 bg-blue-600/5 p-3'>
          <p className='text-xs font-medium'>Suggested by Claude. Edit anything, then save only what you agree with. Nothing has changed yet.</p>
          <Field label='Summary' htmlFor='ai-sum'><textarea id='ai-sum' className={textarea} rows={5} value={summary} onChange={e => setSummary(e.target.value)} /></Field>
          <Field label='Tags to add'><TagInput value={tags} onChange={setTags} /></Field>
          <div className='flex flex-wrap gap-2'>
            <button type='button' className={btn} disabled={save.pending} onClick={async () => {
              const ok = await save.run(async () => {
                await updateSource(s.id, { ...(summary.trim() ? { ai_summary: summary } : {}), tags: cleanTags([...s.tags, ...tags]) }, 'Accepted a Claude-suggested summary and tags')
                return true
              })
              if (ok) { setMeta(null); onSaved() }
            }}>
              {save.pending ? 'Saving…' : 'Save my edits'}
            </button>
            <button type='button' className={btnGhost} onClick={() => setMeta(null)}>Discard</button>
          </div>
          {save.error && <Notice>{save.error}</Notice>}
        </div>
      )}
      {ask.error && <div className='mt-2'><Notice>{ask.error}</Notice></div>}
    </div>
  )
}

/* ---------- related sources ---------- */

function Related({ id, rels, related, onChanged, loading }: { id: string; rels: Relation[]; related: { id: string; title: string; source_type: string; publisher: string | null }[]; onChanged: () => void; loading: boolean }) {
  const me = useMe()
  const [adding, setAdding] = useState(false)
  const [relation, setRelation] = useState('similar_topic')
  const [target, setTarget] = useState('')
  const [options, setOptions] = useState<{ value: string; label: string }[]>([])
  const find = useAction()
  const save = useAction()
  const title = (rid: string) => related.find(r => r.id === rid)?.title ?? 'A source'
  const other = (r: Relation) => (r.source_id === id ? r.related_id : r.source_id)
  const suggested = rels.filter(r => r.status === 'suggested')
  const confirmed = rels.filter(r => r.status === 'confirmed')

  useEffect(() => {
    if (!adding) return
    listSources({ sort: 'title' }).then(rows => setOptions(rows.filter(r => r.id !== id).map(r => ({ value: r.id, label: r.title.slice(0, 80) }))), () => setOptions([]))
  }, [adding, id])

  return (
    <Block title='Related sources' id='related' action={<button type='button' className={btnSm} onClick={() => setAdding(true)}>Link a source</button>}>
      {loading ? (
        <Loading rows={2} />
      ) : (
        <>
          {confirmed.length === 0 && suggested.length === 0 && <p className='text-muted-foreground text-sm'>No related sources recorded yet.</p>}
          {confirmed.length > 0 && (
            <ul className='divide-y'>
              {confirmed.map(r => (
                <li key={r.id} className='flex items-start justify-between gap-3 py-2.5 first:pt-0'>
                  <span className='min-w-0 text-sm'>
                    <Link to={`/team/repository/${other(r)}`} className='font-medium hover:underline'>{title(other(r))}</Link>
                    <span className='text-muted-foreground block text-xs'>{relationLabel(r.relation)}{r.origin === 'ai_suggested' ? ' · suggested by Claude, confirmed by a researcher' : ''}{r.note ? ` · ${r.note}` : ''}</span>
                  </span>
                  <button type='button' className='text-muted-foreground hover:text-destructive text-xs underline-offset-4 hover:underline' onClick={() => void deleteRelation(r.id).then(onChanged, () => null)}>Remove</button>
                </li>
              ))}
            </ul>
          )}
          {suggested.length > 0 && (
            <div className='mt-4 rounded-xl border border-blue-600/30 bg-blue-600/5 p-3'>
              <p className='text-xs font-medium'>Suggested by Claude. Not confirmed: check before accepting.</p>
              <ul className='mt-2 space-y-2'>
                {suggested.map(r => (
                  <li key={r.id} className='text-sm'>
                    <Link to={`/team/repository/${other(r)}`} className='font-medium hover:underline'>{title(other(r))}</Link>
                    <span className='text-muted-foreground block text-xs'>{relationLabel(r.relation)}{r.note ? `: ${r.note}` : ''}</span>
                    <span className='mt-1 flex gap-2'>
                      <button type='button' className={btnSm} onClick={() => void setRelationStatus(r.id, 'confirmed').then(onChanged, () => null)}>Accept</button>
                      <button type='button' className={btnSm} onClick={() => void setRelationStatus(r.id, 'dismissed').then(onChanged, () => null)}>Dismiss</button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className='mt-4'>
            <button type='button' className={btnSm} disabled={find.pending} onClick={async () => {
              const r = await find.run(() => suggestRelations(id))
              if (!r) return
              for (const i of r.items) await addRelation(me.id, { source_id: id, related_id: i.related_id, relation: i.relation, note: i.note, origin: 'ai_suggested' }).catch(() => null)
              onChanged()
              if (r.items.length === 0) find.clear()
            }}>
              <Sparkles className='size-3.5' aria-hidden='true' /> {find.pending ? 'Looking…' : 'Find related sources with Claude'}
            </button>
            {find.error && <div className='mt-2'><Notice>{find.error}</Notice></div>}
          </div>
        </>
      )}
      <Dialog open={adding} onClose={() => setAdding(false)} title='Link a related source' size='sm' notice={save.error} footer={<><button type='button' className={btnGhost} onClick={() => setAdding(false)}>Cancel</button><button type='button' className={btn} disabled={!target || save.pending} onClick={async () => { const ok = await save.run(async () => (await addRelation(me.id, { source_id: id, related_id: target, relation }), true)); if (ok) { setAdding(false); setTarget(''); onChanged() } }}>Link</button></>}>
        <div className='space-y-4'>
          <Field label='Source' htmlFor='rel-target'><Select id='rel-target' value={target} onChange={setTarget} options={options} placeholder='Choose a source…' /></Field>
          <Field label='How are they related?' htmlFor='rel-type'><Select id='rel-type' value={relation} onChange={v => setRelation(v || 'similar_topic')} options={RELATIONS} /></Field>
        </div>
      </Dialog>
    </Block>
  )
}

/* ---------- editing details ---------- */

function EditDialog({ s, open, onClose, onSaved }: { s: Source; open: boolean; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState(() => init(s))
  const [tags, setTags] = useState<string[]>([])
  const act = useAction()
  useEffect(() => {
    if (open) {
      setF(init(s))
      listTags().then(t => setTags(t.map(x => x[0])), () => setTags([]))
    }
  }, [open, s])
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(x => ({ ...x, [k]: v }))
  return (
    <Dialog open={open} onClose={onClose} title='Edit source details' size='lg' notice={act.error} footer={<><button type='button' className={btnGhost} onClick={onClose}>Cancel</button><button type='button' className={btn} disabled={act.pending || !f.title.trim()} onClick={async () => { const ok = await act.run(async () => (await updateSource(s.id, { ...f, source_type: f.source_type as SourceType }), true)); if (ok) onSaved() }}>{act.pending ? 'Saving…' : 'Save changes'}</button></>}>
      <div className='space-y-4'>
        <Field label='Title' htmlFor='e-title'><input id='e-title' data-autofocus className={input} value={f.title} maxLength={500} onChange={e => set('title', e.target.value)} /></Field>
        <div className='grid gap-4 sm:grid-cols-2'>
          <Field label='Type' htmlFor='e-type'><Select id='e-type' value={f.source_type} onChange={v => set('source_type', v || 'other')} options={SOURCE_TYPES} /></Field>
          <Field label='Publisher' htmlFor='e-pub'><input id='e-pub' className={input} value={f.publisher} onChange={e => set('publisher', e.target.value)} /></Field>
          <Field label='Author' htmlFor='e-auth'><input id='e-auth' className={input} value={f.author} onChange={e => set('author', e.target.value)} /></Field>
          <Field label='Web address' htmlFor='e-url'><input id='e-url' className={input} value={f.url} onChange={e => set('url', e.target.value)} /></Field>
          <Field label='Publication date' htmlFor='e-pd'><DatePicker id='e-pd' clearable value={f.published_at} onChange={v => set('published_at', v)} /></Field>
          <Field label='Date retrieved' htmlFor='e-rd'><DatePicker id='e-rd' clearable value={f.retrieved_at} onChange={v => set('retrieved_at', v)} /></Field>
          <Field label='Category' htmlFor='e-cat'><input id='e-cat' className={input} value={f.category} onChange={e => set('category', e.target.value)} /></Field>
          <Field label='Tags'><TagInput value={f.tags} onChange={t => set('tags', t)} suggestions={tags} /></Field>
        </div>
        <Field label='Description' htmlFor='e-desc'><textarea id='e-desc' className={textarea} rows={3} value={f.description} onChange={e => set('description', e.target.value)} /></Field>
        <Field label='Notes' htmlFor='e-notes'><textarea id='e-notes' className={textarea} rows={3} value={f.notes} onChange={e => set('notes', e.target.value)} /></Field>
      </div>
    </Dialog>
  )
}
const init = (s: Source) => ({ title: s.title, source_type: s.source_type as string, publisher: s.publisher ?? '', author: s.author ?? '', url: s.url ?? '', published_at: s.published_at ?? '', retrieved_at: s.retrieved_at ?? '', category: s.category ?? '', tags: s.tags, description: s.description ?? '', notes: s.notes ?? '' })

/* ---------- adding to an investigation ---------- */

function InvestigationPicker({ open, onClose, sourceId, already, onAdded }: { open: boolean; onClose: () => void; sourceId: string; already: string[]; onAdded: () => void }) {
  const me = useMe()
  const list = useAsync(() => (open ? listInvestigations({ sort: 'title' }) : Promise.resolve([])), [open])
  const [chosen, setChosen] = useState<string[]>([])
  const act = useAction()
  useEffect(() => {
    if (open) setChosen([])
  }, [open])
  const rows = (list.data ?? []).filter(i => !already.includes(i.id))
  return (
    <Dialog open={open} onClose={onClose} title='Add to an investigation' size='md' notice={act.error} footer={<><button type='button' className={btnGhost} onClick={onClose}>Cancel</button><button type='button' className={btn} disabled={!chosen.length || act.pending} onClick={async () => { const ok = await act.run(async () => { for (const iid of chosen) await linkSources(iid, me.id, [sourceId]); return true }); if (ok) { onClose(); onAdded() } }}>{act.pending ? 'Adding…' : `Add${chosen.length ? ` to ${chosen.length}` : ''}`}</button></>}>
      {list.loading && !list.data ? <p className='text-muted-foreground text-sm'>Loading…</p> : rows.length === 0 ? <p className='text-muted-foreground text-sm'>{(list.data ?? []).length === 0 ? 'There are no investigations yet.' : 'This source is already in every current investigation.'}</p> : (
        <ul className='divide-y'>
          {rows.map(i => (
            <li key={i.id}>
              <label className='hover:bg-muted/50 -mx-2 flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2.5'>
                <input type='checkbox' className='mt-1 size-4 accent-[#2a2926]' checked={chosen.includes(i.id)} onChange={() => setChosen(c => (c.includes(i.id) ? c.filter(x => x !== i.id) : [...c, i.id]))} />
                <span className='text-sm font-medium'>{i.title}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
