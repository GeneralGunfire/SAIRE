import { useState } from 'react'

import { Check, Sparkles, X } from 'lucide-react'

import { ReferencePicker } from '@/components/notes/reference-picker'
import { AiBadge, btn, btnGhost, btnSm, Chip, Field, input, Notice, Select, textarea, useAction, useConfirm, useTeam } from '@/components/research/ui'
import { Avatar } from '@/components/ui/avatar'
import { Dialog } from '@/components/ui/dialog'
import {
  addClaim, addComment, deleteClaim, deleteComment, publishArticle, requestReview, resolveComment, respondToReview, restoreVersion, snapshot, updateClaim,
  type Article, type Claim, type Comment, type Version,
} from '@/lib/articles/api'
import { diffParagraphs, diffSummary } from '@/lib/articles/diff'
import { CLAIM_STATUSES, claimLabel, publishChecklist, statusLabel, type ClaimStatus, type ReviewRow } from '@/lib/articles/workflow'
import { refKindLabel, type Ref } from '@/lib/notes/doc'
import { checkClaims, suggestClaims, type ClaimVerdict } from '@/lib/research/ai'
import { fmtDateTime } from '@/lib/research/types'
import { teamMembers } from '@/lib/team/members'
import { useSettings } from '@/lib/team/settings'
import { isEditor, type TeamRole } from '@/lib/team/roles'
import { useAsync } from '@/lib/use-async'
import { cn } from '@/lib/utils'

type Review = ReviewRow & { body: string | null }

/* ------------------------------------------------------------------ claims and evidence ------------------------------------------------------------------ */

const VERDICT_TEXT: Record<ClaimVerdict['verdict'], string> = { supported: 'Claude found support in the sources', partly: 'Claude found partial support', not_found: 'Claude found nothing about this in the sources', contradicted: 'Claude found a source that says the opposite' }
const VERDICT_TO_STATUS: Record<ClaimVerdict['verdict'], ClaimStatus> = { supported: 'supported', partly: 'partly', not_found: 'unsupported', contradicted: 'disputed' }

export function ClaimsPanel({ article, claims, articleText, sourceIds, getSelection, onChanged }: { article: Article; claims: Claim[]; articleText: string; sourceIds: string[]; getSelection: () => string; onChanged: () => void }) {
  const act = useAction()
  const confirm = useConfirm()
  const [draft, setDraft] = useState('')
  const [picking, setPicking] = useState<string | null>(null)
  const [verdicts, setVerdicts] = useState<Record<string, ClaimVerdict>>({})
  const [busy, setBusy] = useState<null | 'check' | 'suggest'>(null)
  const [aiErr, setAiErr] = useState<string | null>(null)

  const evidenceSources = [...new Set([...sourceIds, ...claims.flatMap(c => c.refs.filter(r => r.kind === 'source').map(r => r.id))])]
  const summary = CLAIM_STATUSES.map(s => ({ ...s, n: claims.filter(c => c.status === s.value).length })).filter(s => s.n)

  const check = async () => {
    setBusy('check'); setAiErr(null)
    try {
      const r = await checkClaims(claims.map(c => ({ id: c.id, text: c.text })), { investigationId: article.investigation_id ?? undefined, sourceIds: evidenceSources.length ? evidenceSources : undefined })
      setVerdicts(Object.fromEntries(r.items.map(i => [i.id, i])))
    } catch (e) { setAiErr(e instanceof Error ? e.message : 'Claude could not be reached.') } finally { setBusy(null) }
  }
  const suggest = async () => {
    setBusy('suggest'); setAiErr(null)
    try {
      const r = await suggestClaims(articleText.slice(0, 40000), {})
      const have = new Set(claims.map(c => c.text.trim().toLowerCase()))
      for (const i of r.items.filter(i => !have.has(i.text.trim().toLowerCase()))) await addClaim(article.id, i.text, 'ai_suggested')
      onChanged()
    } catch (e) { setAiErr(e instanceof Error ? e.message : 'Claude could not be reached.') } finally { setBusy(null) }
  }

  return (
    <div className='space-y-4'>
      <p className='text-muted-foreground text-xs'>List the factual claims the article makes and what supports each. Claude can suggest claims and say what the sources say, but only you decide a claim’s status.</p>
      {summary.length > 0 && <p className='flex flex-wrap gap-1.5'>{summary.map(s => <Chip key={s.value} tone={s.value === 'supported' ? 'dark' : s.value === 'unchecked' ? 'soft' : s.value === 'partly' ? 'amber' : 'red'}>{s.n} {s.label.toLowerCase()}</Chip>)}</p>}
      {act.error && <Notice>{act.error}</Notice>}
      {aiErr && <Notice>{aiErr}</Notice>}

      <ul className='space-y-3'>
        {claims.map(c => {
          const v = verdicts[c.id]
          return (
            <li key={c.id} className='space-y-2 rounded-lg border bg-white p-3'>
              <div className='flex items-start justify-between gap-2'>
                <p className='text-sm'>{c.text}</p>
                <button type='button' aria-label='Delete claim' className='hover:bg-muted grid size-6 shrink-0 place-items-center rounded' onClick={async () => { if (await confirm({ title: 'Delete this claim?', confirmLabel: 'Delete' })) await act.run(async () => { await deleteClaim(c.id); onChanged() }) }}><X className='size-3.5' /></button>
              </div>
              {c.origin === 'ai_suggested' && !c.reviewed && <div className='flex items-center gap-2'><AiBadge /><button type='button' className={btnSm} onClick={() => act.run(async () => { await updateClaim(c.id, { reviewed: true }); onChanged() })}>Keep this claim</button></div>}
              <Select aria-label='Status of this claim' value={c.status} onChange={v2 => v2 && act.run(async () => { await updateClaim(c.id, { status: v2 }); onChanged() })} options={CLAIM_STATUSES.map(s => ({ value: s.value, label: s.label }))} />
              <div className='space-y-1'>
                {c.refs.map(r => (
                  <p key={`${r.kind}:${r.id}`} className='flex items-center justify-between gap-2 text-xs'>
                    <span><Chip tone='soft'>{refKindLabel(r.kind)}</Chip> {r.label}</span>
                    <button type='button' aria-label={`Remove ${r.label}`} className='hover:bg-muted grid size-5 place-items-center rounded' onClick={() => act.run(async () => { await updateClaim(c.id, { refs: c.refs.filter(x => !(x.kind === r.kind && x.id === r.id)) }); onChanged() })}><X className='size-3' /></button>
                  </p>
                ))}
                <button type='button' className={btnSm} onClick={() => setPicking(c.id)}>Add evidence</button>
              </div>
              {c.status === 'supported' && c.refs.length === 0 && <p className='text-xs text-blue-800'>Marked supported, but no evidence is listed.</p>}
              {v && (
                <div className='bg-secondary/40 space-y-1 rounded-md p-2 text-xs'>
                  <p className='flex items-center gap-2'><AiBadge /> <span className='font-medium'>{VERDICT_TEXT[v.verdict]}</span></p>
                  <p>{v.explanation}</p>
                  {v.sources.length > 0 && <p className='text-muted-foreground'>Sources: {v.sources.map(s => s.label).join('; ')}</p>}
                  {v.quote && <p className={v.quoteFound === false ? 'text-destructive' : 'text-muted-foreground'}>“{v.quote}”{v.quoteFound === false ? ' (this wording was not found in the source: do not rely on it)' : ''}</p>}
                  <div className='flex flex-wrap gap-1.5 pt-1'>
                    <button type='button' className={btnSm} onClick={() => act.run(async () => { await updateClaim(c.id, { status: VERDICT_TO_STATUS[v.verdict], refs: [...c.refs, ...v.sources.filter(s => !c.refs.some(r => r.id === s.id)).map(s => ({ kind: 'source' as const, id: s.id, label: s.label }))] }); setVerdicts(({ [c.id]: _, ...rest }) => rest); onChanged() })}>Accept: {claimLabel(VERDICT_TO_STATUS[v.verdict]).toLowerCase()}, add these sources</button>
                    <button type='button' className={btnSm} onClick={() => setVerdicts(({ [c.id]: _, ...rest }) => rest)}>Dismiss</button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {claims.length === 0 && <p className='text-muted-foreground text-sm'>No claims listed yet.</p>}

      <form className='space-y-2' onSubmit={async e => { e.preventDefault(); const ok = await act.run(async () => { await addClaim(article.id, draft); return true }); if (ok) { setDraft(''); onChanged() } }}>
        <textarea aria-label='New claim' rows={2} className={textarea} placeholder='A factual statement the article makes' value={draft} onChange={e => setDraft(e.target.value)} />
        <div className='flex flex-wrap gap-2'>
          <button type='submit' className={btn} disabled={!draft.trim() || act.pending}>Add claim</button>
          <button type='button' className={btnGhost} onClick={() => { const s = getSelection(); if (s.trim()) setDraft(s.trim()); else setAiErr('Select some text in the article first.') }}>Use the selected text</button>
        </div>
      </form>
      <div className='flex flex-wrap gap-2 border-t pt-3'>
        <button type='button' className={btnSm} disabled={!!busy || !articleText.trim()} onClick={suggest}><Sparkles className='size-3.5' aria-hidden='true' /> {busy === 'suggest' ? 'Reading…' : 'Suggest claims from the text'}</button>
        <button type='button' className={btnSm} disabled={!!busy || claims.length === 0} onClick={check}><Sparkles className='size-3.5' aria-hidden='true' /> {busy === 'check' ? 'Checking…' : 'Check against the linked sources'}</button>
      </div>
      <ReferencePicker open={!!picking} onClose={() => setPicking(null)} investigationId={article.investigation_id} kinds={['source', 'dataset', 'analysis', 'finding', 'note']} onPick={async (r: Ref) => {
        const c = claims.find(x => x.id === picking)
        if (c && !c.refs.some(x => x.kind === r.kind && x.id === r.id)) await act.run(async () => { await updateClaim(c.id, { refs: [...c.refs, r] }); onChanged() })
      }} />
    </div>
  )
}

/* ------------------------------------------------------------------ comments ------------------------------------------------------------------ */

export function CommentsPanel({ article, comments, getSelection, onChanged, userId }: { article: Article; comments: Comment[]; getSelection: () => string; onChanged: () => void; userId: string }) {
  const { name } = useTeam()
  const act = useAction()
  const [draft, setDraft] = useState('')
  const [quote, setQuote] = useState('')
  const [reply, setReply] = useState<{ id: string; text: string } | null>(null)
  const [showResolved, setShowResolved] = useState(false)
  const top = comments.filter(c => !c.parent_id && (showResolved || !c.resolved))
  const hidden = comments.filter(c => !c.parent_id && c.resolved).length

  return (
    <div className='space-y-4'>
      {act.error && <Notice>{act.error}</Notice>}
      <ul className='space-y-3'>
        {top.map(c => (
          <li key={c.id} className={cn('space-y-1.5 rounded-lg border bg-white p-3 text-sm', c.resolved && 'opacity-60')}>
            {c.quote && <p className='border-l-2 pl-2 text-xs italic'>{c.quote}</p>}
            <p className='whitespace-pre-line'>{c.body}</p>
            <p className='text-muted-foreground flex items-center gap-1.5 text-[11px]'><Avatar name={name(c.created_by)} id={c.created_by} size={18} />{name(c.created_by)} · {fmtDateTime(c.created_at)}{c.resolved ? ` · resolved by ${name(c.resolved_by)}` : ''}</p>
            {comments.filter(r => r.parent_id === c.id).map(r => (
              <div key={r.id} className='bg-secondary/40 ml-3 rounded-md p-2'>
                <p className='whitespace-pre-line text-xs'>{r.body}</p>
                <p className='text-muted-foreground text-[11px]'>{name(r.created_by)} · {fmtDateTime(r.created_at)}</p>
              </div>
            ))}
            {reply?.id === c.id ? (
              <form className='space-y-1.5' onSubmit={async e => { e.preventDefault(); const ok = await act.run(async () => { await addComment(article.id, { body: reply.text, parent_id: c.id }); return true }); if (ok) { setReply(null); onChanged() } }}>
                <textarea aria-label='Reply' autoFocus rows={2} className={textarea} value={reply.text} onChange={e => setReply({ id: c.id, text: e.target.value })} />
                <div className='flex gap-2'><button type='submit' className={btnSm} disabled={!reply.text.trim()}>Reply</button><button type='button' className={btnSm} onClick={() => setReply(null)}>Cancel</button></div>
              </form>
            ) : (
              <div className='flex flex-wrap gap-2'>
                <button type='button' className={btnSm} onClick={() => setReply({ id: c.id, text: '' })}>Reply</button>
                <button type='button' className={btnSm} onClick={() => act.run(async () => { await resolveComment(c.id, !c.resolved, userId); onChanged() })}><Check className='size-3.5' aria-hidden='true' /> {c.resolved ? 'Reopen' : 'Resolve'}</button>
                {c.created_by === userId && <button type='button' className='text-destructive text-xs underline underline-offset-4' onClick={() => act.run(async () => { await deleteComment(c.id); onChanged() })}>Delete</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
      {top.length === 0 && <p className='text-muted-foreground text-sm'>{hidden ? 'No open comments.' : 'No comments yet.'}</p>}
      {hidden > 0 && <label className='text-muted-foreground flex items-center gap-2 text-xs'><input type='checkbox' className='accent-[#2a2926]' checked={showResolved} onChange={e => setShowResolved(e.target.checked)} /> Show {hidden} resolved</label>}

      <form className='space-y-2 border-t pt-3' onSubmit={async e => { e.preventDefault(); const ok = await act.run(async () => { await addComment(article.id, { body: draft, quote }); return true }); if (ok) { setDraft(''); setQuote(''); onChanged() } }}>
        {quote && <p className='flex items-start justify-between gap-2 border-l-2 pl-2 text-xs italic'><span>{quote}</span><button type='button' aria-label='Remove the quoted passage' onClick={() => setQuote('')}><X className='size-3' /></button></p>}
        <textarea aria-label='New comment' rows={3} className={textarea} placeholder='Add an editorial comment' value={draft} onChange={e => setDraft(e.target.value)} />
        <div className='flex flex-wrap gap-2'>
          <button type='submit' className={btn} disabled={!draft.trim() || act.pending}>Comment</button>
          <button type='button' className={btnGhost} onClick={() => { const s = getSelection(); if (s.trim()) setQuote(s.trim().slice(0, 500)) }}>Quote the selected text</button>
        </div>
      </form>
    </div>
  )
}

/* ------------------------------------------------------------------ review and publish ------------------------------------------------------------------ */

export function ReviewPanel({ article, claims, comments, reviews, versions, userId, role, onChanged, onArticle }: { article: Article; claims: Claim[]; comments: Comment[]; reviews: Review[]; versions: Version[]; userId: string; role: TeamRole; onChanged: () => void; onArticle: (a: Article) => void }) {
  const { name } = useTeam()
  const members = useAsync(teamMembers, [])
  const reviewers = (members.data ?? []).filter(m => m.active && m.id !== article.created_by && (m.team_role === 'editor' || m.team_role === 'admin'))
  const confirm = useConfirm()
  const act = useAction()
  const [reviewer, setReviewer] = useState('')
  const [note, setNote] = useState('')
  const [answer, setAnswer] = useState('')
  const isAuthor = article.created_by === userId
  const request = reviews.find(r => r.decision === 'requested')
  const open = comments.filter(c => !c.parent_id && !c.resolved).length
  const { workspace } = useSettings()
  const checklist = publishChecklist(article, claims, open, reviews, versions)
  const strict = workspace.strict_publish && checklist.warnings.length > 0
  const canAnswer = article.status === 'review' && !isAuthor && isEditor(role) && (!request?.reviewer || request.reviewer === userId)

  const run = (fn: () => Promise<Article>) => act.run(async () => { const a = await fn(); onArticle(a); onChanged() })

  return (
    <div className='space-y-4'>
      <p className='text-sm'>Status: <span className='font-medium'>{statusLabel(article.status)}</span></p>
      {act.error && <Notice>{act.error}</Notice>}

      {(article.status === 'drafting' || article.status === 'revision') && (
        <div className='space-y-2'>
          <p className='text-muted-foreground text-xs'>Sending for review freezes the current text. The reviewer’s answer applies to exactly that text.</p>
          <Field label='Reviewer'><Select aria-label='Reviewer' value={reviewer} onChange={setReviewer} placeholder='Choose a person' options={reviewers.map(p => ({ value: p.id, label: p.display_name || p.username || 'Team member' }))} /></Field>
          {members.data && reviewers.length === 0 && <p className='text-sm text-blue-800'>There is no editor or administrator other than the author to review this.</p>}
          <textarea aria-label='Note to the reviewer' rows={2} className={textarea} placeholder='What should they look at?' value={note} onChange={e => setNote(e.target.value)} />
          <button type='button' className={btn} disabled={!reviewer || act.pending} onClick={() => run(() => requestReview(article, reviewer, note))}>Send for review</button>
        </div>
      )}

      {article.status === 'review' && (
        <div className='space-y-2'>
          <p className='text-sm'>Waiting for {request?.reviewer ? name(request.reviewer) : 'a reviewer'}.{request?.body ? ` Note: “${request.body}”` : ''}</p>
          {canAnswer ? (
            <>
              <textarea aria-label='Your review' rows={3} className={textarea} placeholder='Your comments (required if you ask for changes)' value={answer} onChange={e => setAnswer(e.target.value)} />
              <div className='flex flex-wrap gap-2'>
                <button type='button' className={btn} disabled={act.pending} onClick={() => run(() => respondToReview(article, userId, 'approved', answer))}>Approve this text</button>
                <button type='button' className={btnGhost} disabled={act.pending} onClick={() => run(() => respondToReview(article, userId, 'changes_requested', answer))}>Ask for changes</button>
              </div>
            </>
          ) : <p className='text-muted-foreground text-xs'>{isAuthor ? 'You wrote this, so someone else must review it.' : !isEditor(role) ? 'Only an editor or administrator can review an article.' : 'This review was asked of someone else.'}</p>}
        </div>
      )}

      {(article.status === 'approved' || article.status === 'published') && (
        <div className='space-y-2'>
          {article.status === 'published' ? <p className='text-sm'>Published {article.published_at ? fmtDateTime(article.published_at) : ''}.</p> : (
            <>
              <h3 className='text-sm font-semibold'>Before publishing</h3>
              {checklist.blockers.map((b, i) => <p key={i} className='text-destructive text-sm'>✕ {b}</p>)}
              {checklist.warnings.map((w, i) => <p key={i} className='text-sm text-blue-800'>⚠ {w}</p>)}
              {checklist.ok && checklist.warnings.length === 0 && <p className='text-sm'>✓ Nothing is outstanding.</p>}
              {strict && <p className='text-destructive text-sm'>An administrator has set this workspace to publish only when no warnings are open. Resolve the warnings above first.</p>}
              <button type='button' className={btn} disabled={!checklist.ok || strict || act.pending} onClick={async () => {
                if (checklist.warnings.length && !(await confirm({ title: 'Publish with open warnings?', body: <ul className='list-disc space-y-1 pl-5'>{checklist.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>, confirmLabel: 'Publish anyway' }))) return
                await run(() => publishArticle(article))
              }}>Publish</button>
            </>
          )}
          <button type='button' className={btnSm} disabled={act.pending} onClick={() => run(async () => { const { moveStatus } = await import('@/lib/articles/api'); return moveStatus(article, 'revision') })}>Reopen for changes</button>
        </div>
      )}

      {reviews.length > 0 && (
        <div className='border-t pt-3'>
          <h3 className='text-sm font-semibold'>History</h3>
          <ul className='mt-2 space-y-2 text-sm'>
            {reviews.map(r => (
              <li key={r.id}>
                <span className='font-medium'>{r.decision === 'requested' ? `Review requested from ${r.reviewer ? name(r.reviewer) : 'anyone'}` : r.decision === 'approved' ? `Approved by ${name(r.reviewer)}` : `Changes requested by ${name(r.reviewer)}`}</span>
                <span className='text-muted-foreground text-xs'> · {fmtDateTime(r.created_at)}</span>
                {r.body && <p className='text-muted-foreground whitespace-pre-line text-xs'>{r.body}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ versions ------------------------------------------------------------------ */

const REASON: Record<Version['reason'], string> = { manual: 'Saved by hand', status: 'Status change', before_claude: 'Before adding Claude’s text', before_restore: 'Before a restore', review: 'Sent for review' }

export function VersionsPanel({ article, versions, onChanged, onRestored }: { article: Article; versions: Version[]; onChanged: () => void; onRestored: (a: Article) => void }) {
  const { name } = useTeam()
  const confirm = useConfirm()
  const act = useAction()
  const [label, setLabel] = useState('')
  const [open, setOpen] = useState<Version | null>(null)
  const diff = open ? diffParagraphs(open.body, article.body) : []
  const sum = diffSummary(diff)

  return (
    <div className='space-y-3'>
      <p className='text-muted-foreground text-xs'>A version is a frozen copy. Taking one never changes the article, and restoring one first saves the current text, so nothing is lost.</p>
      {act.error && <Notice>{act.error}</Notice>}
      <form className='flex gap-2' onSubmit={async e => { e.preventDefault(); const ok = await act.run(async () => { await snapshot(article.id, 'manual', label); return true }); if (ok) { setLabel(''); onChanged() } }}>
        <input aria-label='Name for this version' className={input} placeholder='Name (optional)' value={label} onChange={e => setLabel(e.target.value)} />
        <button type='submit' className={btn} disabled={act.pending}>Save version</button>
      </form>
      {versions.length === 0 ? <p className='text-muted-foreground text-sm'>No versions yet.</p> : (
        <ul className='divide-y rounded-lg border bg-white'>
          {versions.map(v => (
            <li key={v.id} className='space-y-1 px-3 py-2 text-sm'>
              <p className='font-medium'>{v.label || REASON[v.reason]}</p>
              <p className='text-muted-foreground text-xs'>{fmtDateTime(v.created_at)} · {name(v.created_by)} · {v.words.toLocaleString('en-ZA')} words{v.status ? ` · ${statusLabel(v.status)}` : ''}</p>
              <div className='flex gap-2 pt-1'>
                <button type='button' className={btnSm} onClick={() => setOpen(v)}>Compare with now</button>
                <button type='button' className={btnSm} disabled={act.pending} onClick={async () => {
                  if (!(await confirm({ title: 'Restore this version?', body: 'The current text is saved as a version first, then replaced by this one.', confirmLabel: 'Restore' }))) return
                  await act.run(async () => { const a = await restoreVersion(article.id, v); onRestored(a); onChanged() })
                }}>Restore</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!open} onClose={() => setOpen(null)} title={open ? `${open.label || REASON[open.reason]} compared with now` : ''} size='xl' footer={<button type='button' className={btnGhost} onClick={() => setOpen(null)}>Close</button>}>
        <p className='text-muted-foreground mb-3 text-xs'>{sum.added} paragraph{sum.added === 1 ? '' : 's'} added since, {sum.removed} removed. Paragraphs only; formatting changes are not shown.</p>
        <div className='space-y-2 text-sm'>
          {diff.map((d, i) => (
            <p key={i} className={cn('whitespace-pre-line rounded px-2 py-1', d.kind === 'added' && 'bg-emerald-50 text-emerald-900', d.kind === 'removed' && 'bg-red-50 text-red-900 line-through', d.kind === 'same' && 'text-muted-foreground')}>
              {d.kind === 'added' ? '+ ' : d.kind === 'removed' ? '− ' : ''}{d.text}
            </p>
          ))}
          {diff.length === 0 && <p className='text-muted-foreground'>Both are empty.</p>}
        </div>
      </Dialog>
    </div>
  )
}
