import { useMemo, useState } from 'react'

import { Link } from 'react-router-dom'
import { FolderPlus, Link2, Plus, Sparkles } from 'lucide-react'

import { PerplexityImport } from '@/components/research/perplexity-import'
import { AddSourceDialog, SourcePicker } from '@/components/research/source-add'
import { LinkSourcesDialog, OpenOriginal, sourceMeta, VerificationChip } from '@/components/research/source-bits'
import { btn, btnGhost, btnSm, Chip, EmptyState, ErrorState, input, Notice, Select, textarea, useAction, useConfirm } from '@/components/research/ui'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import { linkSources, listInvestigationSources, setLinkNote, unlinkSource } from '@/lib/research/sources'
import { SOURCE_TYPES, VERIFICATION } from '@/lib/research/types'
import { findingSources, listFindings, listQuestions, questionSourceLinks, setQuestionSources } from '@/lib/research/work'
import { useAsync } from '@/lib/use-async'

import { useInv } from '../Investigation'

export default function Sources() {
  const { inv, reloadCounts } = useInv()
  const me = useMe()
  const confirm = useConfirm()
  const [picking, setPicking] = useState(false)
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')

  const data = useAsync(async () => {
    const [rows, questions, findings] = await Promise.all([listInvestigationSources(inv.id), listQuestions(inv.id), listFindings(inv.id)])
    const [ql, fl] = await Promise.all([questionSourceLinks(questions.map(x => x.id)), findingSources(findings.map(x => x.id))])
    return { rows, questions, findings, ql, fl }
  }, [inv.id])
  const refresh = () => {
    data.reload()
    reloadCounts()
  }

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (data.data?.rows ?? []).filter(({ source: s }) => (!type || s.source_type === type) && (!status || s.verification_status === status) && (!term || [s.title, s.publisher, s.author, s.description, ...(s.tags ?? [])].join(' ').toLowerCase().includes(term)))
  }, [data.data, q, type, status])

  const attach = async (ids: string[]) => {
    await linkSources(inv.id, me.id, ids)
    refresh()
  }
  const total = data.data?.rows.length ?? 0

  return (
    <div className='max-w-5xl'>
      <div className='flex flex-wrap items-start justify-between gap-4'>
        <p className='text-muted-foreground max-w-2xl text-sm'>Sources live in the shared Research Repository, so the same material can serve several investigations. Removing a source here only removes it from this investigation.</p>
        <div className='flex flex-wrap gap-2'>
          <button type='button' className={btn} onClick={() => setPicking(true)}>
            <FolderPlus className='size-4' aria-hidden='true' /> From the repository
          </button>
          <button type='button' className={btnGhost} onClick={() => setAdding(true)}>
            <Plus className='size-4' aria-hidden='true' /> New source
          </button>
          <button type='button' className={btnGhost} onClick={() => setImporting(true)}>
            <Sparkles className='size-4' aria-hidden='true' /> Perplexity export
          </button>
        </div>
      </div>

      {total > 0 && (
        <div className='mt-6 flex flex-wrap gap-2'>
          <input aria-label='Search this investigation’s sources' className={input + ' min-w-0 flex-1 sm:max-w-xs'} value={q} onChange={e => setQ(e.target.value)} placeholder='Search these sources' />
          <Select aria-label='Type' className='w-44' value={type} onChange={setType} placeholder='All types' options={SOURCE_TYPES} />
          <Select aria-label='Verification' className='w-44' value={status} onChange={setStatus} placeholder='Any status' options={VERIFICATION} />
        </div>
      )}

      <div className='mt-4'>
        {data.loading && !data.data ? (
          <Loading rows={4} />
        ) : data.error || !data.data ? (
          <ErrorState message='The sources could not be loaded.' onRetry={data.reload} />
        ) : total === 0 ? (
          <EmptyState title='No sources yet.' action={<button type='button' className={btn} onClick={() => setPicking(true)}>Add from the repository</button>}>
            Add reports, articles, records and data. Each source keeps its own status and notes, and shows up in every investigation that uses it.
          </EmptyState>
        ) : shown.length === 0 ? (
          <EmptyState title='No sources match.' />
        ) : (
          <ul className='divide-y border-y'>
            {shown.map(({ source: s, link }) => (
              <SourceRowItem
                key={s.id}
                s={s}
                note={link.relevance_note ?? ''}
                questionIds={data.data!.ql.filter(l => l.source_id === s.id).map(l => l.question_id)}
                questions={data.data!.questions}
                findings={data.data!.findings.filter(f => data.data!.fl.some(l => l.finding_id === f.id && l.source_id === s.id))}
                invId={inv.id}
                onChanged={refresh}
                onRemove={async () => {
                  if (!(await confirm({ title: 'Remove this source from the investigation?', body: 'The source stays in the Research Repository and in any other investigation that uses it. Questions and findings here lose their link to it.', confirmLabel: 'Remove' }))) return
                  await unlinkSource(inv.id, s.id).then(refresh, () => null)
                }}
              />
            ))}
          </ul>
        )}
      </div>

      <SourcePicker open={picking} onClose={() => setPicking(false)} exclude={(data.data?.rows ?? []).map(r => r.source.id)} onPick={attach} confirmLabel='Add to investigation' title='Add sources from the repository' />
      <PerplexityImport open={importing} investigationId={inv.id} onClose={() => setImporting(false)} onImported={() => { setImporting(false); refresh(); reloadCounts() }} />
      <AddSourceDialog open={adding} onClose={() => setAdding(false)} onAdded={async id => { setAdding(false); await attach([id]) }} />
    </div>
  )
}

function SourceRowItem({ s, note, questionIds, questions, findings, invId, onChanged, onRemove }: {
  s: Awaited<ReturnType<typeof listInvestigationSources>>[number]['source']
  note: string
  questionIds: string[]
  questions: { id: string; question: string }[]
  findings: { id: string; title: string }[]
  invId: string
  onChanged: () => void
  onRemove: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(note)
  const [linking, setLinking] = useState(false)
  const act = useAction()
  const qs = questions.filter(q => questionIds.includes(q.id))

  return (
    <li className='py-4'>
      <div className='flex flex-wrap items-start justify-between gap-x-4 gap-y-2'>
        <div className='min-w-0 flex-1'>
          <Link to={`/team/repository/${s.id}`} className='font-medium hover:underline'>
            {s.title}
          </Link>
          <p className='text-muted-foreground mt-0.5 text-xs'>{sourceMeta(s)}</p>
          <div className='mt-1.5 flex flex-wrap items-center gap-1.5'>
            <VerificationChip status={s.verification_status} />
            {s.extraction_status === 'ok' ? <Chip tone='soft'>Text searchable</Chip> : <Chip tone='soft'>No readable text</Chip>}
          </div>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <OpenOriginal source={s} />
          <button type='button' className={btnSm} onClick={() => setLinking(true)}>
            <Link2 className='size-3.5' aria-hidden='true' /> Questions
          </button>
          <button type='button' className='text-muted-foreground hover:text-destructive text-xs underline-offset-4 hover:underline' onClick={onRemove}>
            Remove
          </button>
        </div>
      </div>

      <div className='mt-2 text-sm'>
        {editing ? (
          <div className='space-y-2'>
            <textarea aria-label='How this investigation uses the source' className={textarea} rows={2} value={text} onChange={e => setText(e.target.value)} placeholder='How is this source used here? What does it establish?' />
            <div className='flex gap-2'>
              <button type='button' className={btnSm} disabled={act.pending} onClick={async () => { const ok = await act.run(async () => (await setLinkNote(invId, s.id, text), true)); if (ok) { setEditing(false); onChanged() } }}>
                Save
              </button>
              <button type='button' className={btnSm} onClick={() => { setText(note); setEditing(false) }}>
                Cancel
              </button>
            </div>
            {act.error && <Notice>{act.error}</Notice>}
          </div>
        ) : note ? (
          <p className='text-muted-foreground'>
            <span className='text-foreground'>In this investigation:</span> {note}{' '}
            <button type='button' className='text-foreground text-xs underline underline-offset-4' onClick={() => setEditing(true)}>
              Edit
            </button>
          </p>
        ) : (
          <button type='button' className='text-muted-foreground hover:text-foreground text-xs underline underline-offset-4' onClick={() => setEditing(true)}>
            Add a note on how this investigation uses it
          </button>
        )}
      </div>

      {(qs.length > 0 || findings.length > 0) && (
        <p className='text-muted-foreground mt-2 text-xs'>
          {qs.length > 0 && <>Linked to {qs.length} question{qs.length === 1 ? '' : 's'}: {qs.map(q => q.question).join(' · ').slice(0, 160)}. </>}
          {findings.length > 0 && <>Supports {findings.length} finding{findings.length === 1 ? '' : 's'} (<Link to={`/team/investigations/${invId}/evidence`} className='underline underline-offset-4'>see findings</Link>).</>}
        </p>
      )}

      <LinkQuestions open={linking} onClose={() => setLinking(false)} questions={questions} selected={questionIds} sourceId={s.id} onSaved={onChanged} />
    </li>
  )
}

/** Link ONE source to several questions (the other direction from the Questions tab). */
function LinkQuestions({ open, onClose, questions, selected, sourceId, onSaved }: { open: boolean; onClose: () => void; questions: { id: string; question: string }[]; selected: string[]; sourceId: string; onSaved: () => void }) {
  return (
    <LinkSourcesDialog
      open={open}
      onClose={onClose}
      title='Which questions does this source help answer?'
      items={questions.map(q => ({ id: q.id, title: q.question }))}
      selected={selected}
      empty='This investigation has no research questions yet. Add some on the Questions tab.'
      onSave={async ids => {
        // Replace this source's links across all questions: add to chosen ones, remove from the rest.
        const existing = await questionSourceLinks(questions.map(q => q.id))
        for (const q of questions) {
          const current = existing.filter(l => l.question_id === q.id).map(l => l.source_id)
          const want = ids.includes(q.id)
          const has = current.includes(sourceId)
          if (want && !has) await setQuestionSources(q.id, [...current, sourceId])
          if (!want && has) await setQuestionSources(q.id, current.filter(x => x !== sourceId))
        }
        onSaved()
      }}
    />
  )
}
