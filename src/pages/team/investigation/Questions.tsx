import { useMemo, useState } from 'react'

import { Link, useNavigate } from 'react-router-dom'
import { Link2, MessageCircleQuestion, Sparkles, Trash2 } from 'lucide-react'

import { LinkSourcesDialog, sourceMeta } from '@/components/research/source-bits'
import { AiBadge, btn, btnGhost, btnSm, Chip, EmptyState, ErrorState, input, Notice, Select, textarea, useAction, useConfirm } from '@/components/research/ui'
import { Loading } from '@/components/ui/loading'
import { listInvestigationSources } from '@/lib/research/sources'
import { findingKindLabel, QUESTION_STATUSES, type Question, type QuestionStatus } from '@/lib/research/types'
import { createQuestion, deleteQuestion, listFindings, listQuestions, questionSourceLinks, setQuestionSources, updateQuestion } from '@/lib/research/work'
import { useAsync } from '@/lib/use-async'
import { cn } from '@/lib/utils'

import { useInv } from '../Investigation'

type Filter = 'all' | QuestionStatus | 'lacking'

export default function Questions() {
  const { inv, reloadCounts } = useInv()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const [text, setText] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const add = useAction()

  const data = useAsync(async () => {
    const [questions, findings, sources] = await Promise.all([listQuestions(inv.id), listFindings(inv.id), listInvestigationSources(inv.id)])
    const links = await questionSourceLinks(questions.map(q => q.id))
    return { questions, findings, sources: sources.map(s => s.source), links }
  }, [inv.id])

  const evidence = (q: Question) => ({
    sources: (data.data?.links ?? []).filter(l => l.question_id === q.id).map(l => l.source_id),
    findings: (data.data?.findings ?? []).filter(f => f.question_id === q.id),
  })
  const lacking = (q: Question) => q.status !== 'answered' && evidence(q).sources.length === 0 && evidence(q).findings.length === 0

  const shown = useMemo(
    () => (data.data?.questions ?? []).filter(q => (filter === 'all' ? true : filter === 'lacking' ? lacking(q) : q.status === filter)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.data, filter],
  )
  const refresh = () => {
    data.reload()
    reloadCounts()
  }
  const ask = (prompt: string) => navigate(`/team/investigations/${inv.id}/assistant`, { state: { prompt } })

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const id = await add.run(() => createQuestion(inv.id, text))
    if (id) {
      setText('')
      refresh()
    }
  }

  const counts = (s: QuestionStatus) => (data.data?.questions ?? []).filter(q => q.status === s).length
  const lackingN = (data.data?.questions ?? []).filter(lacking).length

  return (
    <div className='max-w-4xl'>
      <p className='text-muted-foreground max-w-2xl text-sm'>Write down what you need to find out. Unanswered and unresolved questions stay visible across the investigation. A question is only marked answered by you, never by Claude.</p>

      <form onSubmit={submit} className='mt-6 flex gap-2'>
        <input aria-label='New research question' className={input} value={text} onChange={e => setText(e.target.value)} placeholder='What do we need to find out?' maxLength={1000} />
        <button type='submit' className={btn} disabled={add.pending || !text.trim()}>
          Add question
        </button>
      </form>
      {add.error && <div className='mt-2'><Notice>{add.error}</Notice></div>}

      <div className='mt-6 flex flex-wrap items-center justify-between gap-3'>
        <div role='group' aria-label='Filter questions' className='flex flex-wrap gap-1.5'>
          {([['all', `All (${data.data?.questions.length ?? 0})`], ...QUESTION_STATUSES.map(s => [s.value, `${s.label} (${counts(s.value)})`]), ['lacking', `Lacking evidence (${lackingN})`]] as [Filter, string][]).map(([v, label]) => (
            <button key={v} type='button' aria-pressed={filter === v} onClick={() => setFilter(v)} className={cn('rounded-full border px-3 py-1 text-xs transition-colors', filter === v ? 'bg-primary text-primary-foreground border-transparent' : 'hover:bg-muted bg-white')}>
              {label}
            </button>
          ))}
        </div>
        <div className='flex flex-wrap gap-2'>
          <button type='button' className={btnSm} onClick={() => ask('Suggest new research questions we have not asked yet, based on what we have collected.')}>
            <Sparkles className='size-3.5' aria-hidden='true' /> Ask Claude for more questions
          </button>
          <button type='button' className={btnSm} onClick={() => ask('Which of our research questions lack sufficient evidence, and why? List each with what is missing.')}>
            <Sparkles className='size-3.5' aria-hidden='true' /> Which lack evidence?
          </button>
        </div>
      </div>

      <div className='mt-4'>
        {data.loading && !data.data ? (
          <Loading rows={4} />
        ) : data.error || !data.data ? (
          <ErrorState message='The questions could not be loaded.' onRetry={data.reload} />
        ) : shown.length === 0 ? (
          data.data.questions.length === 0 ? (
            <EmptyState title='No research questions yet.'>Start with the main question, then break it into the smaller questions that would answer it.</EmptyState>
          ) : (
            <EmptyState title='No questions in this view.' />
          )
        ) : (
          <ul className='divide-y border-y'>
            {shown.map(q => (
              <QuestionRow key={q.id} q={q} ev={evidence(q)} allSources={data.data!.sources} invId={inv.id} lacking={lacking(q)} onChanged={refresh} onAsk={ask} onDelete={async () => {
                if (!(await confirm({ title: 'Delete this question?', body: 'Its notes and source links are deleted. Findings that were linked to it stay, unlinked.' }))) return
                await deleteQuestion(q.id).then(refresh, () => null)
              }} />
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function QuestionRow({ q, ev, allSources, invId, lacking, onChanged, onAsk, onDelete }: {
  q: Question
  ev: { sources: string[]; findings: { id: string; title: string; kind: string }[] }
  allSources: Awaited<ReturnType<typeof listInvestigationSources>>[number]['source'][]
  invId: string
  lacking: boolean
  onChanged: () => void
  onAsk: (p: string) => void
  onDelete: () => void
}) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState(q.question)
  const [notes, setNotes] = useState(q.notes ?? '')
  const [linking, setLinking] = useState(false)
  const act = useAction()
  const linked = allSources.filter(s => ev.sources.includes(s.id))

  const patch = (p: Parameters<typeof updateQuestion>[1]) => act.run(async () => { await updateQuestion(q.id, p); onChanged() })

  return (
    <li className='py-4'>
      <div className='flex flex-wrap items-start gap-x-4 gap-y-2'>
        <MessageCircleQuestion className='text-muted-foreground mt-1 size-4 shrink-0' aria-hidden='true' />
        <div className='min-w-0 flex-1'>
          {open ? (
            <input aria-label='Question' className={input} value={text} maxLength={1000} onChange={e => setText(e.target.value)} onBlur={() => text.trim() && text !== q.question && patch({ question: text })} />
          ) : (
            <button type='button' onClick={() => setOpen(true)} className='text-left font-medium hover:underline'>
              {q.question}
            </button>
          )}
          <div className='text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs'>
            {q.origin === 'ai_suggested' && <AiBadge />}
            {lacking ? <span className='text-blue-700'>No evidence linked yet</span> : <span>{ev.sources.length} source{ev.sources.length === 1 ? '' : 's'} · {ev.findings.length} finding{ev.findings.length === 1 ? '' : 's'}</span>}
            {q.notes && !open && <span>Has notes</span>}
          </div>
        </div>
        <div className='flex items-center gap-2'>
          {q.origin === 'ai_suggested' && (
            <button type='button' className={btnSm} onClick={() => patch({ origin: 'researcher' })} title='Keep this question as your own'>
              Adopt
            </button>
          )}
          <Select aria-label='Status' className='w-36' value={q.status} onChange={v => v && patch({ status: v })} options={QUESTION_STATUSES} />
        </div>
      </div>

      {open && (
        <div className='mt-3 space-y-3 pl-7'>
          <textarea aria-label='Notes on this question' className={textarea} rows={3} value={notes} placeholder='Notes: what you have tried, what you suspect, what is still missing' onChange={e => setNotes(e.target.value)} onBlur={() => notes !== (q.notes ?? '') && patch({ notes })} />
          <div>
            <p className='text-muted-foreground text-[11px] font-medium tracking-[0.12em] uppercase'>Sources</p>
            {linked.length === 0 ? (
              <p className='text-muted-foreground mt-1 text-sm'>None linked.</p>
            ) : (
              <ul className='mt-1 space-y-1'>
                {linked.map(s => (
                  <li key={s.id}>
                    <Link to={`/team/repository/${s.id}`} className='text-sm hover:underline'>
                      {s.title}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {ev.findings.length > 0 && (
            <div>
              <p className='text-muted-foreground text-[11px] font-medium tracking-[0.12em] uppercase'>Findings</p>
              <ul className='mt-1 space-y-1'>
                {ev.findings.map(f => (
                  <li key={f.id} className='flex items-center gap-2 text-sm'>
                    <Chip>{findingKindLabel(f.kind)}</Chip>
                    <Link to={`/team/investigations/${invId}/evidence`} className='hover:underline'>
                      {f.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className='flex flex-wrap gap-2'>
            <button type='button' className={btnSm} onClick={() => setLinking(true)}>
              <Link2 className='size-3.5' aria-hidden='true' /> Link sources
            </button>
            <button type='button' className={btnSm} onClick={() => onAsk(`What do our sources currently establish about this question, and what do they not establish?\n\n"${q.question}"`)}>
              <Sparkles className='size-3.5' aria-hidden='true' /> What do we know?
            </button>
            <button type='button' className={btnGhost + ' !h-8 !px-3 text-xs'} onClick={() => setOpen(false)}>
              Close
            </button>
            <button type='button' className='text-muted-foreground hover:text-destructive ml-auto inline-flex h-8 items-center gap-1.5 px-2 text-xs' onClick={onDelete}>
              <Trash2 className='size-3.5' aria-hidden='true' /> Delete
            </button>
          </div>
          {act.error && <Notice>{act.error}</Notice>}
        </div>
      )}
      <LinkSourcesDialog open={linking} onClose={() => setLinking(false)} title='Sources for this question' items={allSources.map(s => ({ id: s.id, title: s.title, sub: sourceMeta(s) }))} selected={ev.sources} onSave={async ids => { await setQuestionSources(q.id, ids); onChanged() }} />
    </li>
  )
}
