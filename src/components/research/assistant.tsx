import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { Link } from 'react-router-dom'
import { AlertTriangle, BookmarkPlus, Check, MessageSquarePlus, Send, Sparkles, Trash2 } from 'lucide-react'

import { useMe } from '@/lib/auth/auth'
import {
  AssistantError, capabilities, chat, createConversation, deleteConversation, extractSuggestions, listConversations, listMessages, saveMessage, SUGGESTED_PROMPTS, SOURCE_PROMPTS, titleFrom,
  type Capabilities, type SuggestedFinding, type SuggestedLead, type SuggestedQuestion,
} from '@/lib/research/ai'
import { errorMessage } from '@/lib/research/db'
import { createFinding, createNote, createQuestion } from '@/lib/research/work'
import { sourceTypeLabel, type Citation, type Conversation, type Message, type SourceRow } from '@/lib/research/types'
import { cn } from '@/lib/utils'

import { AddSourceDialog } from './source-add'
import { AiBadge, btn, btnGhost, btnSm, Chip, ErrorState, Notice, textarea, useConfirm } from './ui'

/* ---------- rendering an answer: bold, lists, headings and clickable citations ---------- */

const MARKER = /\[((?:[SFNQ]\d+)(?:\s*[,;]\s*[SFNQ]\d+)*)\]/g

/** Replaces markers like [S2] with the title they stand for, so a saved note still makes sense without the chat. */
export function expandMarkers(text: string, citations: Citation[]): string {
  return text.replace(MARKER, (_, group: string) =>
    group
      .split(/[,;]/)
      .map(m => citations.find(c => c.marker === m.trim()))
      .map(c => (c ? `[${c.label}]` : '[unknown reference]'))
      .join(''),
  )
}

function Cite({ c, investigationId }: { c: Citation; investigationId?: string }) {
  const base = 'mx-0.5 inline-flex h-[18px] items-center rounded px-1.5 align-baseline font-mono text-[10px] font-medium no-underline'
  if (!c.id) return <span title='Claude cited something that was not in the material it was given' className={cn(base, 'border-destructive/50 bg-destructive/10 text-destructive border')}>{c.marker}?</span>
  const to = c.kind === 'source' ? `/team/repository/${c.id}` : investigationId ? `/team/investigations/${investigationId}/${c.kind === 'finding' ? 'evidence' : c.kind === 'note' ? 'notes' : 'questions'}` : null
  const cls = cn(base, 'bg-secondary hover:bg-primary hover:text-primary-foreground transition-colors')
  return to ? (
    <Link to={to} title={c.label} className={cls}>
      {c.marker}
    </Link>
  ) : (
    <span title={c.label} className={cls}>
      {c.marker}
    </span>
  )
}

function Inline({ text, citations, investigationId }: { text: string; citations: Citation[]; investigationId?: string }) {
  const out: ReactNode[] = []
  let last = 0
  const re = new RegExp(`${MARKER.source}|\\*\\*(.+?)\\*\\*`, 'g')
  for (const m of text.matchAll(re)) {
    out.push(text.slice(last, m.index))
    if (m[1]) {
      for (const mk of m[1].split(/[,;]/)) {
        const c = citations.find(x => x.marker === mk.trim()) ?? { marker: mk.trim(), kind: 'source' as const, id: null, label: '' }
        out.push(<Cite key={`${m.index}-${mk}`} c={c} investigationId={investigationId} />)
      }
    } else out.push(<strong key={m.index}>{m[2]}</strong>)
    last = (m.index ?? 0) + m[0].length
  }
  out.push(text.slice(last))
  return <>{out.map((n, i) => <Fragment key={i}>{n}</Fragment>)}</>
}

export function RichText({ text, citations, investigationId }: { text: string; citations: Citation[]; investigationId?: string }) {
  const blocks = text.split(/\n{2,}/)
  return (
    <div className='space-y-3 text-sm leading-relaxed'>
      {blocks.map((b, i) => {
        const lines = b.split('\n')
        if (lines.every(l => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
          const ordered = /^\s*\d+[.)]/.test(lines[0])
          const Tag = ordered ? 'ol' : 'ul'
          return (
            <Tag key={i} className={cn('space-y-1 pl-5', ordered ? 'list-decimal' : 'list-disc')}>
              {lines.map((l, j) => (
                <li key={j}>
                  <Inline text={l.replace(/^\s*([-*•]|\d+[.)])\s+/, '')} citations={citations} investigationId={investigationId} />
                </li>
              ))}
            </Tag>
          )
        }
        if (/^#{1,4}\s/.test(b)) return <p key={i} className='pt-1 font-semibold'><Inline text={b.replace(/^#{1,4}\s+/, '')} citations={citations} investigationId={investigationId} /></p>
        return (
          <p key={i} className='whitespace-pre-wrap'>
            <Inline text={b} citations={citations} investigationId={investigationId} />
          </p>
        )
      })}
    </div>
  )
}

/* ---------- the assistant ---------- */

type Suggestions =
  | { kind: 'questions'; items: SuggestedQuestion[]; picked: number[] }
  | { kind: 'findings'; items: SuggestedFinding[]; picked: number[] }
  | { kind: 'leads'; items: SuggestedLead[]; picked: number[] }

export function Assistant({
  investigationId,
  sourceId,
  sources,
  initialPrompt,
  initialSourceIds,
  onChanged,
  prompts,
  heading = 'Claude',
  fixedSelection = false,
}: {
  investigationId?: string
  sourceId?: string
  /** The material Claude can be pointed at. For an investigation: its linked sources. For the repository: the sources the researcher selected. */
  sources: SourceRow[]
  initialPrompt?: string
  initialSourceIds?: string[]
  /** Called after the researcher saves something from Claude into the investigation, so the page can refresh. */
  onChanged?: () => void
  prompts?: string[]
  heading?: string
  /** true in the repository: the selection IS the scope, so the all/selected switch is hidden. */
  fixedSelection?: boolean
}) {
  const me = useMe()
  const confirm = useConfirm()
  const [caps, setCaps] = useState<Capabilities | null>(null)
  const [capsError, setCapsError] = useState<AssistantError | null>(null)
  const [convs, setConvs] = useState<Conversation[]>([])
  const [active, setActive] = useState<Conversation | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState(initialPrompt ?? '')
  const [mode, setMode] = useState<'all' | 'selected'>(fixedSelection || initialSourceIds?.length ? 'selected' : 'all')
  const [selected, setSelected] = useState<string[]>(initialSourceIds ?? [])
  const [external, setExternal] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState<string | null>(null)
  const [suggest, setSuggest] = useState<Record<string, Suggestions | 'loading'>>({})
  const [saved, setSaved] = useState<Record<string, string>>({})
  const [addUrl, setAddUrl] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const scope = useMemo(() => ({ investigationId, sourceId }), [investigationId, sourceId])
  const withText = sources.filter(s => s.extraction_status === 'ok').length

  useEffect(() => {
    capabilities().then(setCaps, e => setCapsError(e instanceof AssistantError ? e : new AssistantError(errorMessage(e))))
    listConversations(scope).then(setConvs, () => setConvs([]))
  }, [scope])
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [messages.length, sending])

  const open = useCallback(async (c: Conversation | null) => {
    setActive(c)
    setSuggest({})
    setError(null)
    setRetry(null)
    if (c?.context.sourceIds?.length) {
      setSelected(c.context.sourceIds)
      setMode('selected')
    }
    setMessages(c ? await listMessages(c.id).catch(() => []) : [])
  }, [])

  const ids = fixedSelection ? sources.map(s => s.id) : mode === 'selected' ? selected : undefined
  const noContext = fixedSelection && sources.length === 0
  const ready = caps?.configured && !noContext

  async function send(question: string, already?: Message[], conv?: Conversation) {
    const q = question.trim()
    if (!q || sending) return
    setSending(true)
    setError(null)
    setRetry(null)
    let c = conv ?? active
    let history = already ?? messages
    try {
      if (!c) {
        c = await createConversation(scope, titleFrom(q), ids)
        setActive(c)
        setConvs(l => [c!, ...l])
      }
      if (!already) {
        const um = await saveMessage(c.id, { role: 'user', content: q })
        history = [...history, um]
        setMessages(history)
        setText('')
      }
      const reply = await chat(history.map(m => ({ role: m.role, content: m.content })), { investigationId, sourceIds: ids, allowExternal: external })
      const am = await saveMessage(c.id, { role: 'assistant', content: reply.content, citations: reply.citations, quoteChecks: reply.quoteChecks, discovered: reply.discovered, contextUsed: reply.contextUsed })
      setMessages(m => [...m, am])
    } catch (e) {
      setError(errorMessage(e))
      setRetry(q)
      if (e instanceof AssistantError && e.kind !== 'busy' && e.kind !== 'failed') setCapsError(e)
    } finally {
      setSending(false)
    }
  }

  async function extract(msg: Message, kind: 'questions' | 'findings' | 'leads') {
    setSuggest(s => ({ ...s, [msg.id]: 'loading' }))
    try {
      const r = await extractSuggestions(kind, msg.content, { investigationId, sourceIds: ids })
      setSuggest(s => ({ ...s, [msg.id]: { kind, items: r.items, picked: r.items.map((_, i) => i) } as Suggestions }))
    } catch (e) {
      setSuggest(s => {
        const { [msg.id]: _drop, ...rest } = s
        return rest
      })
      setError(errorMessage(e))
    }
  }

  async function adopt(msg: Message) {
    const s = suggest[msg.id]
    if (!s || s === 'loading' || !investigationId) return
    try {
      for (const i of s.picked) {
        if (s.kind === 'questions') await createQuestion(investigationId, (s.items[i] as SuggestedQuestion).question, 'ai_suggested')
        else if (s.kind === 'leads') await createNote(investigationId, { kind: 'lead', title: (s.items[i] as SuggestedLead).title, body: (s.items[i] as SuggestedLead).body }, 'ai_suggested')
        else {
          const f = s.items[i] as SuggestedFinding
          await createFinding(investigationId, { title: f.title, description: f.description, kind: f.kind as never, support: null }, f.sources.map(x => ({ source_id: x.id, excerpt: f.excerpt || null })), 'ai_suggested')
        }
      }
      setSaved(x => ({ ...x, [msg.id]: `Added ${s.picked.length} ${s.kind === 'leads' ? 'lead' : s.kind.slice(0, -1)}${s.picked.length === 1 ? '' : 's'} for review.` }))
      setSuggest(x => {
        const { [msg.id]: _drop, ...rest } = x
        return rest
      })
      onChanged?.()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function saveAsNote(msg: Message) {
    if (!investigationId) return
    try {
      await createNote(investigationId, { kind: 'analysis', title: `Claude: ${titleFrom(active?.title ?? 'answer')}`, body: expandMarkers(msg.content, msg.citations) }, 'ai_suggested')
      setSaved(x => ({ ...x, [msg.id]: 'Saved as a note, marked AI-suggested until you review it.' }))
      onChanged?.()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function remove(c: Conversation) {
    if (!(await confirm({ title: 'Delete this conversation?', body: 'The conversation and its messages are removed. Anything you saved from it into the investigation stays.' }))) return
    await deleteConversation(c.id).catch(e => setError(errorMessage(e)))
    setConvs(l => l.filter(x => x.id !== c.id))
    if (active?.id === c.id) void open(null)
  }

  const list = prompts ?? (investigationId ? SUGGESTED_PROMPTS : SOURCE_PROMPTS)

  return (
    <div className='grid gap-6 lg:grid-cols-[14rem_1fr]'>
      <aside aria-label='Conversations' className='space-y-2'>
        <button type='button' className={cn(btnGhost, 'w-full')} onClick={() => void open(null)}>
          <MessageSquarePlus className='size-4' aria-hidden='true' /> New conversation
        </button>
        {convs.length === 0 ? (
          <p className='text-muted-foreground px-1 py-2 text-xs'>No conversations yet.</p>
        ) : (
          <ul className='max-h-[28rem] space-y-0.5 overflow-y-auto'>
            {convs.map(c => (
              <li key={c.id} className='group relative'>
                <button type='button' onClick={() => void open(c)} className={cn('hover:bg-muted w-full rounded-lg px-3 py-2 pr-8 text-left text-sm transition-colors', active?.id === c.id && 'bg-muted font-medium')}>
                  <span className='line-clamp-2'>{c.title}</span>
                  <span className='text-muted-foreground block text-[11px] font-normal'>{new Date(c.updated_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}</span>
                </button>
                {c.created_by === me.id && (
                  <button type='button' aria-label={`Delete conversation ${c.title}`} onClick={() => void remove(c)} className='text-muted-foreground hover:text-destructive absolute top-2 right-1.5 hidden size-6 place-items-center rounded group-hover:grid focus:grid'>
                    <Trash2 className='size-3.5' />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </aside>

      <div className='min-w-0'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <h2 className='flex items-center gap-2 text-sm font-semibold'>
            <Sparkles className='size-4' aria-hidden='true' />
            {heading}
            {caps?.model && <span className='text-muted-foreground text-[11px] font-normal'>{caps.model}</span>}
          </h2>
          <p className='text-muted-foreground text-xs'>Claude only sees what is in SAIRE. Its answers are suggestions for you to check.</p>
        </div>

        {/* what Claude will use */}
        {!fixedSelection && investigationId && (
          <div className='mt-3 rounded-xl border bg-white p-3 text-sm'>
            <p className='font-medium'>Material Claude will use</p>
            <div className='mt-2 flex flex-wrap gap-x-5 gap-y-1.5'>
              <label className='flex items-center gap-2'>
                <input type='radio' name='ctx' checked={mode === 'all'} onChange={() => setMode('all')} className='accent-[#2a2926]' />
                Everything in this investigation
              </label>
              <label className='flex items-center gap-2'>
                <input type='radio' name='ctx' checked={mode === 'selected'} onChange={() => setMode('selected')} className='accent-[#2a2926]' />
                Only selected sources
              </label>
            </div>
            <p className='text-muted-foreground mt-1.5 text-xs'>
              {mode === 'all' ? 'The question, scope, research questions, saved findings and notes, and all ' : 'The investigation details, plus '}
              {mode === 'all' ? sources.length : selected.length} source{(mode === 'all' ? sources.length : selected.length) === 1 ? '' : 's'}
              {mode === 'all' ? ` (${withText} with readable text)` : ''}.
            </p>
            {mode === 'selected' && (
              <ul className='mt-2 max-h-40 space-y-1 overflow-y-auto'>
                {sources.length === 0 && <li className='text-muted-foreground text-xs'>This investigation has no sources yet.</li>}
                {sources.map(s => (
                  <li key={s.id}>
                    <label className='flex items-start gap-2 text-xs'>
                      <input type='checkbox' className='mt-0.5 accent-[#2a2926]' checked={selected.includes(s.id)} onChange={() => setSelected(x => (x.includes(s.id) ? x.filter(i => i !== s.id) : [...x, s.id]))} />
                      <span className='min-w-0 flex-1'>
                        {s.title} {s.extraction_status !== 'ok' && <Chip tone='soft'>no text</Chip>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {fixedSelection && (
          <div className='mt-3 rounded-xl border bg-white p-3 text-sm'>
            <p className='font-medium'>Material Claude will use</p>
            {sources.length === 0 ? (
              <p className='text-muted-foreground mt-1 text-xs'>Select sources in the list first, then ask about them.</p>
            ) : (
              <ul className='mt-1.5 space-y-0.5 text-xs'>
                {sources.map(s => (
                  <li key={s.id}>
                    {s.title} <span className='text-muted-foreground'>· {sourceTypeLabel(s.source_type)}</span> {s.extraction_status !== 'ok' && <Chip tone='soft'>no text, details only</Chip>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* conversation */}
        <div className='mt-4 space-y-5'>
          {messages.length === 0 && !sending && (
            <div>
              <p className='text-muted-foreground text-sm'>{investigationId ? 'Ask about this investigation. Claude knows its question, scope, sources, findings and notes, so you do not need to paste anything.' : 'Ask about the selected material.'}</p>
              <ul className='mt-3 flex flex-wrap gap-2'>
                {list.map(p => (
                  <li key={p}>
                    <button type='button' disabled={!ready || sending} onClick={() => void send(p)} className='hover:bg-muted rounded-full border bg-white px-3 py-1.5 text-left text-xs transition-colors disabled:opacity-50'>
                      {p}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {messages.map(m => (
            <article key={m.id} className={cn(m.role === 'user' ? 'ml-auto max-w-[85%] rounded-2xl bg-secondary/70 px-4 py-2.5 text-sm whitespace-pre-wrap' : '')} aria-label={m.role === 'user' ? 'You' : 'Claude'}>
              {m.role === 'user' ? (
                m.content
              ) : (
                <div>
                  <div className='mb-1.5 flex flex-wrap items-center gap-2'>
                    <AiBadge />
                    {m.context_used.length > 0 && (
                      <details className='text-muted-foreground text-[11px]'>
                        <summary className='cursor-pointer'>
                          Used {m.context_used.filter(c => c.kind === 'source').length} sources
                          {m.context_used.some(c => c.truncated) ? `, ${m.context_used.filter(c => c.truncated).length} cut short` : ''}
                          {m.context_used.some(c => c.kind === 'source' && !c.hasText) ? `, ${m.context_used.filter(c => c.kind === 'source' && !c.hasText).length} with no text` : ''}
                        </summary>
                        <ul className='mt-1 space-y-0.5'>
                          {m.context_used.map(c => (
                            <li key={c.marker}>
                              <span className='font-mono'>{c.marker}</span> {c.label}
                              {c.truncated && ' (cut short)'}
                              {c.kind === 'source' && !c.hasText && ' (details only)'}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                  <RichText text={m.content} citations={m.citations} investigationId={investigationId} />

                  {m.quote_checks.length > 0 && (
                    <ul className='mt-3 space-y-1'>
                      {m.quote_checks.map((q, i) => (
                        <li key={i} className={cn('flex items-start gap-2 rounded-lg border px-3 py-1.5 text-xs', q.found ? 'bg-white' : 'border-destructive/40 bg-destructive/5 text-destructive')}>
                          {q.found ? <Check className='mt-0.5 size-3.5 shrink-0' aria-hidden='true' /> : <AlertTriangle className='mt-0.5 size-3.5 shrink-0' aria-hidden='true' />}
                          <span>
                            {q.found ? `Quotation matches the text of ${q.marker}: ` : `This quotation was NOT found in ${q.marker}. Do not rely on it: `}“{q.quote.length > 160 ? `${q.quote.slice(0, 160)}…` : q.quote}”
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {m.discovered.length > 0 && (
                    <div className='mt-3 rounded-xl border border-blue-600/30 bg-blue-600/5 p-3'>
                      <p className='text-xs font-medium'>Found online. Not in SAIRE and not reviewed.</p>
                      <ul className='mt-1.5 space-y-1.5'>
                        {m.discovered.map(d => (
                          <li key={d.url} className='flex flex-wrap items-center justify-between gap-2 text-xs'>
                            <a href={d.url} target='_blank' rel='noreferrer noopener' className='min-w-0 flex-1 truncate underline underline-offset-4'>
                              {d.title}
                            </a>
                            <button type='button' className={btnSm} onClick={() => setAddUrl(d.url)}>
                              Review and add
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {investigationId && (
                    <div className='mt-3 flex flex-wrap gap-1.5'>
                      <button type='button' className={btnSm} onClick={() => void saveAsNote(m)}>
                        <BookmarkPlus className='size-3.5' aria-hidden='true' /> Save as note
                      </button>
                      <button type='button' className={btnSm} onClick={() => void extract(m, 'questions')} disabled={suggest[m.id] === 'loading'}>
                        Suggest questions
                      </button>
                      <button type='button' className={btnSm} onClick={() => void extract(m, 'findings')} disabled={suggest[m.id] === 'loading'}>
                        Draft findings
                      </button>
                      <button type='button' className={btnSm} onClick={() => void extract(m, 'leads')} disabled={suggest[m.id] === 'loading'}>
                        Pull out leads
                      </button>
                    </div>
                  )}
                  {saved[m.id] && <p className='text-muted-foreground mt-2 text-xs'>{saved[m.id]}</p>}

                  {suggest[m.id] === 'loading' && <p className='text-muted-foreground mt-3 text-xs'>Asking Claude…</p>}
                  {typeof suggest[m.id] === 'object' && <SuggestionReview s={suggest[m.id] as Suggestions} onChange={s => setSuggest(x => ({ ...x, [m.id]: s }))} onAdopt={() => void adopt(m)} onDismiss={() => setSuggest(x => { const { [m.id]: _d, ...rest } = x; return rest })} />}
                </div>
              )}
            </article>
          ))}

          {sending && <p className='text-muted-foreground flex items-center gap-2 text-sm' role='status'><span className='border-border border-t-primary inline-block size-4 animate-spin rounded-full border-2' aria-hidden='true' />Claude is reading the material…</p>}
          {error && (
            <div className='space-y-2'>
              <ErrorState message={error} />
              {retry && (
                <button type='button' className={btnSm} onClick={() => void send(retry, messages)}>
                  Try that question again
                </button>
              )}
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* input */}
        <div className='mt-4'>
          {capsError ? (
            <Notice tone='info'>
              {capsError.kind === 'not_deployed' || capsError.kind === 'not_configured' ? `${capsError.message} Past conversations can still be read. See docs/research-setup.md to switch the assistant on.` : capsError.message}
            </Notice>
          ) : caps && !caps.configured ? (
            <Notice tone='info'>The assistant function is deployed but has no Anthropic key yet. See docs/research-setup.md.</Notice>
          ) : noContext ? null : (
            <form
              onSubmit={e => {
                e.preventDefault()
                void send(text)
              }}
              className='space-y-2'
            >
              <textarea
                aria-label='Ask Claude'
                className={textarea}
                rows={3}
                value={text}
                onChange={e => setText(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault()
                    void send(text)
                  }
                }}
                placeholder={investigationId ? 'Ask about this investigation…' : 'Ask about the selected material…'}
                disabled={sending || !caps}
              />
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <div className='text-muted-foreground text-xs'>
                  {caps?.externalSearch ? (
                    <label className='flex items-center gap-2'>
                      <input type='checkbox' checked={external} onChange={e => setExternal(e.target.checked)} className='accent-[#2a2926]' />
                      Let Claude search the web. Anything it finds is shown separately for your review.
                    </label>
                  ) : (
                    'Web search is not available here. Claude works only from the material in SAIRE.'
                  )}
                </div>
                <button type='submit' className={btn} disabled={sending || !text.trim() || !caps}>
                  <Send className='size-4' aria-hidden='true' /> Ask
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
      <AddSourceDialog open={!!addUrl} onClose={() => setAddUrl(null)} initialUrl={addUrl ?? undefined} onAdded={() => { setAddUrl(null); onChanged?.() }} />
    </div>
  )
}

/** Claude's proposals, listed for the researcher to tick, edit nothing silently, and then add or dismiss. */
function SuggestionReview({ s, onChange, onAdopt, onDismiss }: { s: Suggestions; onChange: (s: Suggestions) => void; onAdopt: () => void; onDismiss: () => void }) {
  const toggle = (i: number) => onChange({ ...s, picked: s.picked.includes(i) ? s.picked.filter(x => x !== i) : [...s.picked, i] } as Suggestions)
  const label = s.kind === 'questions' ? 'Suggested research questions' : s.kind === 'findings' ? 'Draft findings' : 'Possible leads'
  return (
    <div className='mt-3 rounded-xl border bg-white p-3'>
      <p className='text-sm font-medium'>
        {label} <span className='text-muted-foreground text-xs font-normal'>Nothing is saved until you add it.</span>
      </p>
      {s.items.length === 0 ? (
        <p className='text-muted-foreground mt-2 text-xs'>Claude had nothing to suggest from that.</p>
      ) : (
        <ul className='mt-2 space-y-2'>
          {s.items.map((it, i) => {
            const any = it as Record<string, unknown>
            return (
              <li key={i}>
                <label className='flex items-start gap-2 text-sm'>
                  <input type='checkbox' className='mt-1 accent-[#2a2926]' checked={s.picked.includes(i)} onChange={() => toggle(i)} />
                  <span className='min-w-0 flex-1'>
                    <span className='block font-medium'>{String(any.question ?? any.title)}</span>
                    {typeof (any.description ?? any.body) === 'string' && <span className='text-muted-foreground block text-xs'>{String(any.description ?? any.body)}</span>}
                    {s.kind === 'findings' && (
                      <span className='text-muted-foreground mt-0.5 flex flex-wrap items-center gap-1 text-[11px]'>
                        <Chip tone='soft'>{String(any.kind).replace('_', ' ')}</Chip>
                        {(s.items[i] as SuggestedFinding).sources.map(x => <Chip key={x.id}>{x.label.slice(0, 40)}</Chip>)}
                        {(s.items[i] as SuggestedFinding).excerpt && <span>“{(s.items[i] as SuggestedFinding).excerpt.slice(0, 120)}”</span>}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      )}
      <div className='mt-3 flex gap-2'>
        <button type='button' className={btn} disabled={!s.picked.length} onClick={onAdopt}>
          Add {s.picked.length || ''} to the investigation
        </button>
        <button type='button' className={btnGhost} onClick={onDismiss}>
          Dismiss
        </button>
      </div>
    </div>
  )
}
