import { useState, type ReactNode } from 'react'

import { Link, useNavigate } from 'react-router-dom'

import { blankInput, fromInvestigation, InvestigationForm } from '@/components/research/investigation-form'
import { VerificationChip } from '@/components/research/source-bits'
import { btn, btnDanger, btnGhost, Chip, EmptyState, ErrorState, Notice, TagList, useAction, useConfirm, useTeam } from '@/components/research/ui'
import { Dialog } from '@/components/ui/dialog'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import { deleteInvestigation, listMembers, updateInvestigation, type InvInput } from '@/lib/research/investigations'
import { listInvestigationSources } from '@/lib/research/sources'
import { categoryLabel, findingKindLabel, fmtDate, isClosed, normaliseStatus, PRIORITIES, statusLabel } from '@/lib/research/types'
import { listActivity, listFindings, listQuestions, questionSourceLinks } from '@/lib/research/work'
import { relativeTime } from '@/lib/team/dashboard'
import { useAsync } from '@/lib/use-async'

import { useInv } from '../Investigation'

const Block = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section className='border-border border-t pt-4'>
    <div className='mb-3 flex items-baseline justify-between gap-3'>
      <h2 className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>{title}</h2>
      {action}
    </div>
    {children}
  </section>
)

export default function Overview() {
  const { inv, counts, reload, reloadCounts } = useInv()
  const me = useMe()
  const navigate = useNavigate()
  const { name } = useTeam()
  const confirm = useConfirm()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<InvInput>(blankInput())
  const save = useAction()
  const del = useAction()

  const data = useAsync(async () => {
    const [questions, findings, sources, activity, members] = await Promise.all([listQuestions(inv.id), listFindings(inv.id), listInvestigationSources(inv.id), listActivity({ investigationId: inv.id, limit: 8 }), listMembers(inv.id)])
    const links = await questionSourceLinks(questions.map(q => q.id))
    return { questions, findings, sources, activity, members, links }
  }, [inv.id])

  const isLead = data.data?.members.some(m => m.user_id === me.id && m.role === 'lead') ?? false
  const s = normaliseStatus(inv.status)
  const priority = PRIORITIES.find(p => p.value === inv.priority)?.label

  const startEdit = () => {
    setDraft(fromInvestigation(inv))
    setEditing(true)
  }
  const submit = async () => {
    const ok = await save.run(async () => {
      await updateInvestigation(inv.id, draft)
      return true
    })
    if (ok) {
      setEditing(false)
      reload()
      reloadCounts()
      data.reload()
    }
  }

  const open = (data.data?.questions ?? []).filter(q => q.status !== 'answered')
  const lacking = open.filter(q => !(data.data?.links ?? []).some(l => l.question_id === q.id) && !(data.data?.findings ?? []).some(f => f.question_id === q.id))
  const key = (data.data?.findings ?? []).filter(f => f.reviewed && (f.kind === 'verified_fact' || f.confidence === 'high')).slice(0, 5)

  return (
    <div className='space-y-10'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <p className='text-muted-foreground text-sm'>
          Started {fmtDate(inv.created_at)} · last activity {relativeTime(inv.updated_at)}
        </p>
        <button type='button' className={btnGhost} onClick={startEdit}>
          Edit details
        </button>
      </div>

      <dl className='grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4'>
        {[
          ['Status', <Chip tone={s === 'completed' || s === 'archived' ? 'soft' : 'dark'}>{statusLabel(s)}</Chip>],
          ['Type', categoryLabel(inv.category) ?? <span className='text-muted-foreground'>Not set</span>],
          ['Priority', priority ?? 'Normal'],
          ['Target date', inv.target_date ? fmtDate(inv.target_date) : <span className='text-muted-foreground'>None</span>],
          ['Place', inv.location ?? <span className='text-muted-foreground'>Not set</span>],
          ['Team', data.data ? `${data.data.members.length} member${data.data.members.length === 1 ? '' : 's'}` : '…'],
          ['Tags', inv.tags?.length ? <TagList tags={inv.tags} to={t => `/team/investigations?tag=${encodeURIComponent(t)}`} /> : <span className='text-muted-foreground'>None</span>],
        ].map(([k, v]) => (
          <div key={k as string}>
            <dt className='text-muted-foreground text-[11px] font-medium tracking-[0.12em] uppercase'>{k as string}</dt>
            <dd className='mt-1 text-sm'>{v as ReactNode}</dd>
          </div>
        ))}
      </dl>

      <div className='grid gap-x-12 gap-y-8 lg:grid-cols-2'>
        {([
          ['Primary research question', inv.research_question, 'The one question this work is trying to answer.'],
          ['Description', inv.summary, 'A short description for the list view.'],
          ['Background and context', inv.background, 'Why this matters and what is already known.'],
          ['Objectives', inv.objectives, 'What this investigation should establish.'],
          ['Scope', inv.scope, 'What is in, and what is out.'],
        ] as const).map(([title, body, hint]) => (
          <Block key={title} title={title}>
            {body ? (
              <p className='max-w-prose text-sm leading-relaxed whitespace-pre-line'>{body}</p>
            ) : (
              <p className='text-muted-foreground text-sm'>
                {hint}{' '}
                <button type='button' onClick={startEdit} className='text-foreground underline underline-offset-4'>
                  Add it
                </button>
              </p>
            )}
          </Block>
        ))}
      </div>

      {data.loading && !data.data ? (
        <Loading rows={3} />
      ) : data.error || !data.data ? (
        <ErrorState message='The research summary could not be loaded.' onRetry={data.reload} />
      ) : (
        <>
          <Block title='Research so far'>
            <dl className='grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-5'>
              {[
                ['Research questions', data.data.questions.length, `${open.length} still open`, 'questions'],
                ['Sources', data.data.sources.length, `${data.data.sources.filter(x => x.source.verification_status === 'unreviewed').length} unreviewed`, 'sources'],
                ['Findings', data.data.findings.length, `${data.data.findings.filter(f => f.kind === 'verified_fact').length} verified`, 'evidence'],
                ['Notes', counts?.notes ?? 0, 'analysis and leads', 'notes'],
                ['Drafts', counts?.drafts ?? 0, 'in Writing', 'writing'],
              ].map(([k, n, hint, to]) => (
                <div key={k as string}>
                  <dt className='text-muted-foreground text-[11px] font-medium tracking-[0.12em] uppercase'>{k as string}</dt>
                  <dd className='mt-1 text-2xl font-semibold tabular-nums'>
                    <Link to={`/team/investigations/${inv.id}/${to}`} className='hover:underline'>
                      {n as number}
                    </Link>
                  </dd>
                  <p className='text-muted-foreground text-xs'>{hint as string}</p>
                </div>
              ))}
            </dl>
          </Block>

          <div className='grid gap-x-12 gap-y-10 lg:grid-cols-2'>
            <Block title='Outstanding questions' action={<Link to={`/team/investigations/${inv.id}/questions`} className='text-muted-foreground hover:text-foreground text-xs'>All questions</Link>}>
              {open.length === 0 ? (
                data.data.questions.length === 0 ? (
                  <EmptyState title='No research questions yet.'>Write down what you need to find out. Unresolved questions stay visible here.</EmptyState>
                ) : (
                  <p className='text-sm'>Every question is marked answered. Check the evidence behind each before you rely on that.</p>
                )
              ) : (
                <ul className='divide-y'>
                  {open.slice(0, 6).map(q => (
                    <li key={q.id} className='py-2.5 first:pt-0'>
                      <Link to={`/team/investigations/${inv.id}/questions`} className='block text-sm hover:underline'>
                        {q.question}
                      </Link>
                      <span className='text-muted-foreground mt-0.5 flex flex-wrap items-center gap-2 text-xs'>
                        <span className='capitalize'>{q.status}</span>
                        {lacking.includes(q) && <span className='text-blue-700'>No evidence linked yet</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Block>

            <Block title='Key findings' action={<Link to={`/team/investigations/${inv.id}/evidence`} className='text-muted-foreground hover:text-foreground text-xs'>All findings</Link>}>
              {key.length === 0 ? (
                <p className='text-muted-foreground text-sm'>Verified facts and high-confidence findings that a researcher has reviewed appear here. Nothing qualifies yet.</p>
              ) : (
                <ul className='divide-y'>
                  {key.map(f => (
                    <li key={f.id} className='py-2.5 first:pt-0'>
                      <Link to={`/team/investigations/${inv.id}/evidence`} className='block text-sm hover:underline'>
                        {f.title}
                      </Link>
                      <span className='text-muted-foreground text-xs'>{findingKindLabel(f.kind)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Block>

            <Block title='Recent sources' action={<Link to={`/team/investigations/${inv.id}/sources`} className='text-muted-foreground hover:text-foreground text-xs'>All sources</Link>}>
              {data.data.sources.length === 0 ? (
                <EmptyState title='No sources yet.'>Add material from the repository, or a new web address or file, on the Sources tab.</EmptyState>
              ) : (
                <ul className='divide-y'>
                  {data.data.sources.slice(0, 5).map(({ source }) => (
                    <li key={source.id} className='flex items-start justify-between gap-3 py-2.5 first:pt-0'>
                      <Link to={`/team/repository/${source.id}`} className='min-w-0 text-sm hover:underline'>
                        {source.title}
                      </Link>
                      <VerificationChip status={source.verification_status} />
                    </li>
                  ))}
                </ul>
              )}
            </Block>

            <Block title='Recent activity'>
              {data.data.activity.length === 0 ? (
                <p className='text-muted-foreground text-sm'>Changes to this investigation will be listed here.</p>
              ) : (
                <ol className='divide-y'>
                  {data.data.activity.map(a => (
                    <li key={a.id} className='flex items-baseline justify-between gap-3 py-2 text-sm first:pt-0'>
                      <span className='min-w-0'>
                        <span className='text-muted-foreground'>{name(a.actor_id)} </span>
                        {a.summary}
                      </span>
                      <time dateTime={a.created_at} className='text-muted-foreground shrink-0 text-[11px]'>
                        {relativeTime(a.created_at)}
                      </time>
                    </li>
                  ))}
                </ol>
              )}
            </Block>
          </div>
        </>
      )}

      <Block title='Manage'>
        <div className='flex flex-wrap items-center gap-3'>
          {s !== 'archived' ? (
            <button
              type='button'
              className={btnGhost}
              onClick={async () => {
                if (!(await confirm({ title: 'Archive this investigation?', body: 'It moves to the Archived list. All research, notes and Claude history are kept, and you can reopen it at any time.', confirmLabel: 'Archive' }))) return
                await updateInvestigation(inv.id, { status: 'archived' }, 'Archived the investigation').catch(() => null)
                reload()
              }}
            >
              Archive
            </button>
          ) : (
            <button type='button' className={btnGhost} onClick={async () => { await updateInvestigation(inv.id, { status: 'active' }, 'Reopened the investigation').catch(() => null); reload() }}>
              Reopen
            </button>
          )}
          {isLead && (
            <button
              type='button'
              className={btnDanger}
              disabled={del.pending}
              onClick={async () => {
                if (!(await confirm({ title: 'Delete this investigation permanently?', body: 'Its questions, findings, notes, drafts and Claude conversations are deleted with it. Repository sources are not deleted. This cannot be undone. Archive it instead if you may need it again.' }))) return
                const ok = await del.run(async () => (await deleteInvestigation(inv.id), true))
                if (ok) navigate('/team/investigations', { replace: true })
              }}
            >
              Delete permanently
            </button>
          )}
        </div>
        {!isLead && <p className='text-muted-foreground mt-2 text-xs'>Only the investigation's lead can delete it.</p>}
        {del.error && <div className='mt-3'><Notice>{del.error}</Notice></div>}
        {isClosed(s) && <p className='text-muted-foreground mt-2 text-xs'>Closed investigations stay fully readable and editable.</p>}
      </Block>

      <Dialog
        open={editing}
        onClose={() => setEditing(false)}
        title='Edit investigation'
        size='lg'
        footer={
          <>
            <button type='button' className={btnGhost} onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button type='button' className={btn} disabled={save.pending || !draft.title.trim()} onClick={submit}>
              {save.pending ? 'Saving…' : 'Save changes'}
            </button>
          </>
        }
        notice={save.error}
      >
        <InvestigationForm value={draft} onChange={setDraft} detailOpen />
      </Dialog>
    </div>
  )
}
