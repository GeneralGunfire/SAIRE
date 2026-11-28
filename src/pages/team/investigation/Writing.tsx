import { useCallback, useEffect, useRef, useState } from 'react'

import { FileText, Plus, Sparkles, Trash2 } from 'lucide-react'

import { InvestigationArticles } from '@/components/articles/investigation-articles'
import { LinkSourcesDialog, sourceMeta } from '@/components/research/source-bits'
import { btn, btnGhost, btnSm, EmptyState, ErrorState, input, Notice, textarea, useAction, useConfirm } from '@/components/research/ui'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import { AssistantError, chat } from '@/lib/research/ai'
import { errorMessage } from '@/lib/research/db'
import { listInvestigationSources } from '@/lib/research/sources'
import type { Doc } from '@/lib/research/types'
import { createDoc, deleteDoc, docLinks, listDocs, listFindings, saveDoc, setDocLinks } from '@/lib/research/work'
import { relativeTime } from '@/lib/team/dashboard'
import { useAsync } from '@/lib/use-async'
import { cn } from '@/lib/utils'

import { useInv } from '../Investigation'

const AI_ACTIONS = [
  ['Outline', 'Create a clear outline for an article or report from our research. Cite the sources each section would rely on.'],
  ['Suggest a structure', 'Suggest a structure for an article or report, and say what evidence is still needed for each part.'],
  ['Summarise', 'Summarise the research so far in plain language, as a researcher would for a colleague.'],
  ['Improve selection', 'Improve the selected text: make it clearer and tighter without adding any claim that is not in the research.'],
  ['Check against evidence', 'Review the draft against our research. List every claim that lacks support in the material, and every place the draft goes beyond what the sources say.'],
] as const

/** A working area for text that comes out of the research. Research material and written output are kept apart. */
export default function Writing() {
  const { inv, reloadCounts } = useInv()
  const confirm = useConfirm()
  const [activeId, setActiveId] = useState<string | null>(null)
  const create = useAction()
  const list = useAsync(() => listDocs(inv.id), [inv.id])
  const refresh = () => {
    list.reload()
    reloadCounts()
  }
  const docs = list.data ?? []
  const active = docs.find(d => d.id === activeId) ?? null

  useEffect(() => {
    if (!activeId && docs.length) setActiveId(docs[0].id)
  }, [docs, activeId])

  return (
    <div>
    <InvestigationArticles investigationId={inv.id} />
    <div className='grid gap-8 lg:grid-cols-[15rem_1fr]'>
      <aside aria-label='Drafts' className='space-y-2'>
        <button
          type='button'
          className={cn(btn, 'w-full')}
          disabled={create.pending}
          onClick={async () => {
            const id = await create.run(() => createDoc(inv.id, 'Untitled draft'))
            if (id) {
              setActiveId(id)
              refresh()
            }
          }}
        >
          <Plus className='size-4' aria-hidden='true' /> New draft
        </button>
        {create.error && <Notice>{create.error}</Notice>}
        {list.loading && !list.data ? (
          <Loading rows={3} />
        ) : list.error ? (
          <ErrorState message='Drafts could not be loaded.' onRetry={list.reload} />
        ) : docs.length === 0 ? (
          <p className='text-muted-foreground px-1 py-2 text-xs'>No drafts yet. A draft stays linked to this investigation and to the sources and findings you attach.</p>
        ) : (
          <ul className='space-y-0.5'>
            {docs.map(d => (
              <li key={d.id}>
                <button type='button' onClick={() => setActiveId(d.id)} className={cn('hover:bg-muted w-full rounded-lg px-3 py-2 text-left text-sm transition-colors', activeId === d.id && 'bg-muted font-medium')}>
                  <span className='flex items-center gap-2'>
                    <FileText className='text-muted-foreground size-3.5 shrink-0' aria-hidden='true' />
                    <span className='truncate'>{d.title}</span>
                  </span>
                  <span className='text-muted-foreground block pl-5 text-[11px] font-normal'>{relativeTime(d.updated_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className='text-muted-foreground px-1 pt-2 text-[11px] leading-relaxed'>This is the foundation for the Article Studio. Drafts here are working text, separate from your research material.</p>
      </aside>

      <div className='min-w-0'>
        {active ? (
          <Editor
            key={active.id}
            doc={active}
            invId={inv.id}
            onSaved={list.reload}
            onDeleted={async () => {
              if (!(await confirm({ title: 'Delete this draft?', body: 'The text is deleted. The sources and findings it referred to are not.' }))) return
              await deleteDoc(active.id).then(() => {
                setActiveId(null)
                refresh()
              }, () => null)
            }}
          />
        ) : !list.loading && docs.length === 0 ? (
          <EmptyState title='Start writing.'>Create a draft to write up what the research shows. You can attach sources and findings to it and ask Claude to outline, summarise or tighten the text.</EmptyState>
        ) : null}
      </div>
    </div>
    </div>
  )
}

function Editor({ doc, invId, onSaved, onDeleted }: { doc: Doc; invId: string; onSaved: () => void; onDeleted: () => void }) {
  const me = useMe()
  const [title, setTitle] = useState(doc.title)
  const [body, setBody] = useState(doc.body)
  const [state, setState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved')
  const [err, setErr] = useState<string | null>(null)
  const [linking, setLinking] = useState<'sources' | 'findings' | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef({ title, body })
  latest.current = { title, body }

  const links = useAsync(async () => {
    const [l, srcs, fs] = await Promise.all([docLinks(doc.id), listInvestigationSources(invId), listFindings(invId)])
    return { ...l, sources: l.sources, all: srcs.map(s => s.source), findings: l.findings, allFindings: fs }
  }, [doc.id, invId])

  const flush = useCallback(async () => {
    setState('saving')
    try {
      await saveDoc(doc.id, me.id, { title: latest.current.title.trim() || 'Untitled draft', body: latest.current.body })
      setState('saved')
      setErr(null)
      onSaved()
    } catch (e) {
      setState('error')
      setErr(errorMessage(e))
    }
  }, [doc.id, me.id, onSaved])

  const touch = () => {
    setState('dirty')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 1200)
  }
  // save what is pending if the writer leaves the draft
  useEffect(() => () => {
    window.clearTimeout(timer.current)
  }, [])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => state !== 'saved' && e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [state])

  const insert = (text: string, replaceSelection = false) => {
    const el = area.current
    const start = el?.selectionStart ?? body.length
    const end = replaceSelection ? (el?.selectionEnd ?? start) : start
    const next = body.slice(0, start) + text + body.slice(end)
    setBody(next)
    touch()
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(start + text.length, start + text.length)
    })
  }

  const words = body.trim() ? body.trim().split(/\s+/).length : 0
  const attached = (links.data?.all ?? []).filter(s => links.data?.sources.includes(s.id))
  const attachedFindings = (links.data?.allFindings ?? []).filter(f => links.data?.findings.includes(f.id))

  return (
    <div>
      <div className='flex flex-wrap items-center gap-3'>
        <input aria-label='Draft title' className={cn(input, 'h-11 min-w-0 flex-1 text-base font-semibold')} value={title} maxLength={300} onChange={e => { setTitle(e.target.value); touch() }} />
        <span className='text-muted-foreground w-24 text-right text-xs' role='status'>
          {state === 'saved' ? 'Saved' : state === 'saving' ? 'Saving…' : state === 'dirty' ? 'Unsaved' : 'Not saved'}
        </span>
        <button type='button' className={btnSm} onClick={() => void flush()} disabled={state === 'saving' || state === 'saved'}>
          Save now
        </button>
        <button type='button' aria-label='Delete draft' className='text-muted-foreground hover:text-destructive grid size-8 place-items-center rounded-md' onClick={onDeleted}>
          <Trash2 className='size-4' />
        </button>
      </div>
      {err && <div className='mt-2'><Notice>{err}</Notice></div>}

      <textarea ref={area} aria-label='Draft text' className={cn(textarea, 'mt-3 min-h-[24rem] font-serif text-[15px] leading-7')} value={body} onChange={e => { setBody(e.target.value); touch() }} placeholder='Write here. Use “Insert reference” to point to a source or finding.' />
      <p className='text-muted-foreground mt-1 text-[11px]'>{words.toLocaleString('en-ZA')} word{words === 1 ? '' : 's'} · last saved {relativeTime(doc.updated_at)}</p>

      <div className='mt-6 grid gap-6 md:grid-cols-2'>
        <div>
          <div className='flex items-center justify-between'>
            <h3 className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>Sources used</h3>
            <button type='button' className={btnSm} onClick={() => setLinking('sources')}>Attach</button>
          </div>
          {attached.length === 0 ? <p className='text-muted-foreground mt-2 text-sm'>None attached.</p> : (
            <ul className='mt-2 space-y-1'>
              {attached.map(s => (
                <li key={s.id} className='flex items-center justify-between gap-2 text-sm'>
                  <span className='truncate'>{s.title}</span>
                  <button type='button' className='text-muted-foreground hover:text-foreground text-xs underline underline-offset-4' onClick={() => insert(`[Source: ${s.title}${s.published_at ? `, ${s.published_at.slice(0, 4)}` : ''}]`)}>Insert reference</button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <div className='flex items-center justify-between'>
            <h3 className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>Findings used</h3>
            <button type='button' className={btnSm} onClick={() => setLinking('findings')}>Attach</button>
          </div>
          {attachedFindings.length === 0 ? <p className='text-muted-foreground mt-2 text-sm'>None attached.</p> : (
            <ul className='mt-2 space-y-1'>
              {attachedFindings.map(f => (
                <li key={f.id} className='flex items-center justify-between gap-2 text-sm'>
                  <span className='truncate'>{f.title}</span>
                  <button type='button' className='text-muted-foreground hover:text-foreground text-xs underline underline-offset-4' onClick={() => insert(`[Finding: ${f.title}]`)}>Insert reference</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <WritingAssistant invId={invId} doc={{ id: doc.id, title, body }} sourceIds={attached.map(s => s.id)} area={area} onInsert={insert} />

      <LinkSourcesDialog
        open={linking === 'sources'}
        onClose={() => setLinking(null)}
        title='Sources this draft relies on'
        items={(links.data?.all ?? []).map(s => ({ id: s.id, title: s.title, sub: sourceMeta(s) }))}
        selected={links.data?.sources ?? []}
        onSave={async ids => { await setDocLinks(doc.id, ids, links.data?.findings ?? []); links.reload() }}
      />
      <LinkSourcesDialog
        open={linking === 'findings'}
        onClose={() => setLinking(null)}
        title='Findings this draft relies on'
        items={(links.data?.allFindings ?? []).map(f => ({ id: f.id, title: f.title, sub: f.kind.replace('_', ' ') }))}
        selected={links.data?.findings ?? []}
        empty='This investigation has no findings yet.'
        onSave={async ids => { await setDocLinks(doc.id, links.data?.sources ?? [], ids); links.reload() }}
      />
    </div>
  )
}

function WritingAssistant({ invId, doc, sourceIds, area, onInsert }: { invId: string; doc: { id: string; title: string; body: string }; sourceIds: string[]; area: React.RefObject<HTMLTextAreaElement | null>; onInsert: (t: string, replace?: boolean) => void }) {
  const [text, setText] = useState('')
  const [reply, setReply] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function ask(q: string) {
    if (!q.trim()) return
    const el = area.current
    const selection = el && el.selectionEnd > el.selectionStart ? el.value.slice(el.selectionStart, el.selectionEnd) : undefined
    setPending(true)
    setError(null)
    setReply(null)
    try {
      const r = await chat([{ role: 'user', content: q }], { investigationId: invId, documentId: doc.id, selection, sourceIds: sourceIds.length ? sourceIds : undefined })
      setReply(r.content)
    } catch (e) {
      setError(e instanceof AssistantError ? e.message : errorMessage(e))
    } finally {
      setPending(false)
    }
  }

  return (
    <section className='border-border mt-8 border-t pt-4' aria-labelledby='write-ai'>
      <h3 id='write-ai' className='flex items-center gap-2 text-sm font-semibold'>
        <Sparkles className='size-4' aria-hidden='true' /> Ask Claude about this draft
      </h3>
      <p className='text-muted-foreground mt-1 text-xs'>Claude sees this draft and the investigation’s research{sourceIds.length ? ` (limited to the ${sourceIds.length} attached source${sourceIds.length === 1 ? '' : 's'})` : ''}. Select text first to work on just that passage. Nothing changes until you insert it.</p>
      <div className='mt-3 flex flex-wrap gap-2'>
        {AI_ACTIONS.map(([label, prompt]) => (
          <button key={label} type='button' className={btnSm} disabled={pending} onClick={() => void ask(prompt)}>
            {label}
          </button>
        ))}
      </div>
      <form className='mt-3 flex gap-2' onSubmit={e => { e.preventDefault(); void ask(text) }}>
        <input aria-label='Ask Claude' className={input} value={text} onChange={e => setText(e.target.value)} placeholder='Or ask for something specific' />
        <button type='submit' className={btnGhost} disabled={pending || !text.trim()}>Ask</button>
      </form>
      {pending && <p className='text-muted-foreground mt-3 text-sm' role='status'>Claude is reading the draft and the research…</p>}
      {error && <div className='mt-3'><Notice>{error}</Notice></div>}
      {reply && (
        <div className='mt-3 rounded-xl border bg-white p-4'>
          <p className='text-muted-foreground mb-2 text-[11px] font-medium'>Claude’s suggestion (AI-assisted, for you to check)</p>
          <div className='text-sm leading-relaxed whitespace-pre-wrap'>{reply}</div>
          <div className='mt-3 flex flex-wrap gap-2'>
            <button type='button' className={btnSm} onClick={() => onInsert(`\n\n${reply}\n`)}>Insert at cursor</button>
            <button type='button' className={btnSm} onClick={() => onInsert(reply, true)}>Replace selection</button>
            <button type='button' className={btnSm} onClick={() => void navigator.clipboard?.writeText(reply)}>Copy</button>
            <button type='button' className={btnSm} onClick={() => setReply(null)}>Dismiss</button>
          </div>
        </div>
      )}
    </section>
  )
}
