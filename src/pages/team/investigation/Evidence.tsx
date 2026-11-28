import { useMemo, useState } from 'react'

import { Link } from 'react-router-dom'
import { Pencil, Plus, Trash2 } from 'lucide-react'

import { AiBadge, btn, btnGhost, btnSm, Chip, EmptyState, ErrorState, Field, input, Notice, Select, textarea, useAction, useConfirm, useTeam } from '@/components/research/ui'
import { Dialog } from '@/components/ui/dialog'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import { listInvestigationSources } from '@/lib/research/sources'
import { CONFIDENCES, FINDING_KINDS, findingKindLabel, fmtDate, type Finding, type FindingKind, type Question, type SourceRow } from '@/lib/research/types'
import { createFinding, deleteFinding, findingSources, listFindings, listQuestions, updateFinding, type FindingInput } from '@/lib/research/work'
import { useAsync } from '@/lib/use-async'
import { cn } from '@/lib/utils'

import { useInv } from '../Investigation'

type Draft = FindingInput & { sources: { source_id: string; excerpt: string }[] }
const blank = (): Draft => ({ title: '', description: '', support: '', kind: 'observation', confidence: null, notes: '', question_id: null, sources: [] })

export default function Evidence() {
  const { inv, reloadCounts } = useInv()
  const me = useMe()
  const { name } = useTeam()
  const confirm = useConfirm()
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null)
  const [kind, setKind] = useState('')
  const [question, setQuestion] = useState('')
  const [review, setReview] = useState('')
  const act = useAction()

  const data = useAsync(async () => {
    const [findings, questions, sources] = await Promise.all([listFindings(inv.id), listQuestions(inv.id), listInvestigationSources(inv.id)])
    const fs = await findingSources(findings.map(f => f.id))
    return { findings, questions, sources: sources.map(s => s.source), fs }
  }, [inv.id])
  const refresh = () => {
    data.reload()
    reloadCounts()
  }

  const shown = useMemo(
    () => (data.data?.findings ?? []).filter(f => (!kind || f.kind === kind) && (!question || f.question_id === question) && (!review || (review === 'unreviewed' ? !f.reviewed : f.reviewed))),
    [data.data, kind, question, review],
  )

  const open = (f?: Finding) => {
    if (!f) return setEditing({ id: null, draft: blank() })
    setEditing({
      id: f.id,
      draft: { title: f.title, description: f.description ?? '', support: f.support ?? '', kind: f.kind, confidence: f.confidence, notes: f.notes ?? '', question_id: f.question_id, sources: (data.data?.fs ?? []).filter(l => l.finding_id === f.id).map(l => ({ source_id: l.source_id, excerpt: l.excerpt ?? '' })) },
    })
  }

  async function save() {
    if (!editing) return
    const d = editing.draft
    const ok = await act.run(async () => {
      if (editing.id) await updateFinding(editing.id, me.id, d, d.sources)
      else await createFinding(inv.id, d, d.sources)
      return true
    })
    if (ok) {
      setEditing(null)
      refresh()
    }
  }

  const unreviewed = (data.data?.findings ?? []).filter(f => !f.reviewed).length

  return (
    <div className='max-w-5xl'>
      <div className='flex flex-wrap items-start justify-between gap-4'>
        <p className='text-muted-foreground max-w-2xl text-sm'>
          Record what the research shows, and how firmly. A claim made by a source is saved as a <em>source claim</em>, not as fact. Only a researcher can mark something a <em>verified fact</em>.
        </p>
        <button type='button' className={btn} onClick={() => open()}>
          <Plus className='size-4' aria-hidden='true' /> Add finding
        </button>
      </div>

      {unreviewed > 0 && <div className='mt-4'><Notice tone='info'>{unreviewed} finding{unreviewed === 1 ? ' was' : 's were'} suggested by Claude and not yet reviewed. Check each against its sources, then adopt or delete it.</Notice></div>}

      <div className='mt-6 flex flex-wrap gap-2'>
        <Select aria-label='Type of finding' className='w-48' value={kind} onChange={setKind} placeholder='All types' options={FINDING_KINDS} />
        <Select aria-label='Research question' className='w-60' value={question} onChange={setQuestion} placeholder='Any question' options={(data.data?.questions ?? []).map(q => ({ value: q.id, label: q.question.slice(0, 60) }))} />
        <Select aria-label='Review state' className='w-44' value={review} onChange={setReview} placeholder='Reviewed or not' options={[{ value: 'unreviewed', label: 'Not yet reviewed' }, { value: 'reviewed', label: 'Reviewed' }]} />
      </div>

      <div className='mt-4'>
        {data.loading && !data.data ? (
          <Loading rows={4} />
        ) : data.error || !data.data ? (
          <ErrorState message='The findings could not be loaded.' onRetry={data.reload} />
        ) : shown.length === 0 ? (
          data.data.findings.length === 0 ? (
            <EmptyState title='No findings yet.' action={<button type='button' className={btn} onClick={() => open()}>Add the first finding</button>}>
              Findings keep their source relationships, so anyone can trace a statement back to the evidence behind it.
            </EmptyState>
          ) : (
            <EmptyState title='No findings in this view.' />
          )
        ) : (
          <ul className='divide-y border-y'>
            {shown.map(f => {
              const links = data.data!.fs.filter(l => l.finding_id === f.id)
              const q = data.data!.questions.find(x => x.id === f.question_id)
              return (
                <li key={f.id} className='py-5'>
                  <div className='flex flex-wrap items-start justify-between gap-x-4 gap-y-2'>
                    <div className='min-w-0 flex-1'>
                      <div className='mb-1.5 flex flex-wrap items-center gap-1.5'>
                        <Chip tone={f.kind === 'verified_fact' ? 'dark' : f.kind === 'allegation' || f.kind === 'unresolved' ? 'amber' : 'plain'}>{findingKindLabel(f.kind)}</Chip>
                        {f.confidence && <Chip tone='soft'>{CONFIDENCES.find(c => c.value === f.confidence)?.label}</Chip>}
                        {f.origin === 'ai_suggested' && <AiBadge reviewed={f.reviewed} />}
                      </div>
                      <h3 className='font-semibold tracking-tight'>{f.title}</h3>
                    </div>
                    <div className='flex items-center gap-2'>
                      {!f.reviewed && (
                        <button type='button' className={btnSm} onClick={async () => { await updateFinding(f.id, me.id, { reviewed: true }).then(refresh, () => null) }} title='You have checked this against its sources'>
                          Adopt as reviewed
                        </button>
                      )}
                      <button type='button' aria-label={`Edit ${f.title}`} className='hover:bg-muted grid size-8 place-items-center rounded-md' onClick={() => open(f)}>
                        <Pencil className='size-4' />
                      </button>
                      <button type='button' aria-label={`Delete ${f.title}`} className='text-muted-foreground hover:text-destructive hover:bg-muted grid size-8 place-items-center rounded-md' onClick={async () => {
                        if (!(await confirm({ title: 'Delete this finding?', body: 'The finding and its source links are deleted. The sources themselves are not.' }))) return
                        await deleteFinding(f.id).then(refresh, () => null)
                      }}>
                        <Trash2 className='size-4' />
                      </button>
                    </div>
                  </div>
                  {f.description && <p className='mt-2 max-w-3xl text-sm leading-relaxed whitespace-pre-line'>{f.description}</p>}
                  {f.support && <p className='text-muted-foreground mt-2 max-w-3xl text-sm whitespace-pre-line'><span className='text-foreground'>Supporting information: </span>{f.support}</p>}
                  {links.length > 0 && (
                    <ul className='mt-3 space-y-2'>
                      {links.map(l => {
                        const s = data.data!.sources.find(x => x.id === l.source_id)
                        return (
                          <li key={l.source_id} className='border-border border-l-2 pl-3 text-sm'>
                            <Link to={`/team/repository/${l.source_id}`} className='font-medium hover:underline'>{s?.title ?? 'A source no longer in this investigation'}</Link>
                            {l.excerpt && <blockquote className='text-muted-foreground mt-0.5 italic'>“{l.excerpt}”</blockquote>}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  {links.length === 0 && f.kind !== 'unresolved' && f.kind !== 'hypothesis' && <p className='mt-2 text-xs text-blue-700'>No source is linked to this finding.</p>}
                  {f.notes && <p className='text-muted-foreground mt-2 text-sm whitespace-pre-line'><span className='text-foreground'>Notes: </span>{f.notes}</p>}
                  <p className='text-muted-foreground mt-3 text-[11px]'>
                    {q && <>Answers: “{q.question.slice(0, 80)}” · </>}Added by {name(f.created_by)} on {fmtDate(f.created_at)}
                    {f.updated_by && f.updated_at !== f.created_at && <> · edited by {name(f.updated_by)} on {fmtDate(f.updated_at)}</>}
                  </p>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <FindingDialog state={editing} onChange={d => setEditing(s => (s ? { ...s, draft: d } : s))} onClose={() => setEditing(null)} onSave={save} pending={act.pending} error={act.error} questions={data.data?.questions ?? []} sources={data.data?.sources ?? []} />
    </div>
  )
}

function FindingDialog({ state, onChange, onClose, onSave, pending, error, questions, sources }: { state: { id: string | null; draft: Draft } | null; onChange: (d: Draft) => void; onClose: () => void; onSave: () => void; pending: boolean; error: string | null; questions: Question[]; sources: SourceRow[] }) {
  const d = state?.draft
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => d && onChange({ ...d, [k]: v })
  const kindHint = FINDING_KINDS.find(k => k.value === d?.kind)?.hint
  const toggle = (id: string) => d && onChange({ ...d, sources: d.sources.some(s => s.source_id === id) ? d.sources.filter(s => s.source_id !== id) : [...d.sources, { source_id: id, excerpt: '' }] })
  return (
    <Dialog
      open={!!state}
      onClose={onClose}
      title={state?.id ? 'Edit finding' : 'Add a finding'}
      size='lg'
      footer={
        <>
          <button type='button' className={btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button type='button' className={btn} disabled={pending || !d?.title.trim()} onClick={onSave}>
            {pending ? 'Saving…' : 'Save finding'}
          </button>
        </>
      }
      notice={error}
    >
      {d && (
        <div className='space-y-4'>
          <Field label='Finding' htmlFor='f-title' hint='A clear statement of what was found.'>
            <input id='f-title' data-autofocus className={input} value={d.title} maxLength={500} onChange={e => set('title', e.target.value)} />
          </Field>
          <div className='grid gap-4 sm:grid-cols-2'>
            <Field label='What kind of finding is this?' htmlFor='f-kind' hint={kindHint}>
              <Select id='f-kind' value={d.kind} onChange={v => set('kind', (v || 'observation') as FindingKind)} options={FINDING_KINDS} />
            </Field>
            <Field label='Confidence' htmlFor='f-conf'>
              <Select id='f-conf' value={d.confidence ?? ''} onChange={v => set('confidence', (v || null) as Draft['confidence'])} options={CONFIDENCES} placeholder='Not stated' />
            </Field>
          </div>
          {d.kind === 'verified_fact' && <Notice tone='info'>Only mark a finding as a verified fact once you have checked it against reliable evidence, and link that evidence below. A source saying something is not enough.</Notice>}
          <Field label='Description' htmlFor='f-desc'>
            <textarea id='f-desc' className={textarea} rows={3} value={d.description ?? ''} onChange={e => set('description', e.target.value)} />
          </Field>
          <Field label='Supporting information' htmlFor='f-support' hint='Why this is believed, and how firmly.'>
            <textarea id='f-support' className={textarea} rows={2} value={d.support ?? ''} onChange={e => set('support', e.target.value)} />
          </Field>
          <Field label='Answers research question' htmlFor='f-q'>
            <Select id='f-q' value={d.question_id ?? ''} onChange={v => set('question_id', v || null)} options={questions.map(q => ({ value: q.id, label: q.question.slice(0, 90) }))} placeholder='Not linked' />
          </Field>
          <fieldset>
            <legend className='text-sm font-medium'>Sources and quotations</legend>
            <p className='text-muted-foreground mt-0.5 text-xs'>Tick each source this rests on. Paste the exact passage relied on.</p>
            {sources.length === 0 ? (
              <p className='text-muted-foreground mt-2 text-sm'>This investigation has no sources yet. Add some on the Sources tab.</p>
            ) : (
              <ul className='mt-2 space-y-2'>
                {sources.map(s => {
                  const on = d.sources.find(x => x.source_id === s.id)
                  return (
                    <li key={s.id} className={cn('rounded-lg border p-2.5', on && 'bg-white')}>
                      <label className='flex cursor-pointer items-start gap-2 text-sm'>
                        <input type='checkbox' className='mt-1 accent-[#2a2926]' checked={!!on} onChange={() => toggle(s.id)} />
                        <span className='font-medium'>{s.title}</span>
                      </label>
                      {on && <textarea aria-label={`Quotation from ${s.title}`} className={cn(textarea, 'mt-2')} rows={2} value={on.excerpt} placeholder='Exact quotation or passage (optional)' onChange={e => onChange({ ...d, sources: d.sources.map(x => (x.source_id === s.id ? { ...x, excerpt: e.target.value } : x)) })} />}
                    </li>
                  )
                })}
              </ul>
            )}
          </fieldset>
          <Field label='Notes' htmlFor='f-notes'>
            <textarea id='f-notes' className={textarea} rows={2} value={d.notes ?? ''} onChange={e => set('notes', e.target.value)} />
          </Field>
        </div>
      )}
    </Dialog>
  )
}
