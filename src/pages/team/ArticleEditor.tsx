import { useCallback, useEffect, useRef, useState } from 'react'

import type { Editor } from '@tiptap/core'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Archive, Download, Printer } from 'lucide-react'

import { ClaimsPanel, CommentsPanel, ReviewPanel, VersionsPanel } from '@/components/articles/panels'
import { NoteAssistant, type Task } from '@/components/notes/note-assistant'
import { ReferencePicker } from '@/components/notes/reference-picker'
import { appendFromClaude, insertReference, RichEditor } from '@/components/notes/rich-editor'
import { btn, btnGhost, btnSm, Chip, ErrorState, Field, input, Notice, Select, TagInput, textarea, useConfirm, useTeam } from '@/components/research/ui'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import { ArticleConflict, archiveArticle, createArticle, deleteArticle, getArticle, listClaims, listComments, listReviews, listVersions, moveStatus, saveArticle, snapshot, type Article, type ArticleDraft } from '@/lib/articles/api'
import { fileSafe, toHtml, toMarkdown } from '@/lib/articles/export'
import { canMove, NEXT, statusLabel, type ArticleStatus } from '@/lib/articles/workflow'
import { StoryEditor, type StoryApi } from '@/components/story/story-editor'
import { storyToHtml } from '@/components/story/export'
import { defaultDesign, defaultPages, SIZES, storyToText, type SizeKey } from '@/lib/story/model'
import { getAnalysis, listAnalyses } from '@/lib/data/api'
import { docRefs, docToText, emptyDoc, REF_KINDS, textToDoc, wordCount, type DocNode, type Ref } from '@/lib/notes/doc'
import { listInvestigations } from '@/lib/research/investigations'
import { getSourcesByIds } from '@/lib/research/sources'
import { fmtDateTime } from '@/lib/research/types'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { resultToText } from '../../../supabase/functions/_shared/data-engine'

type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict'
type Tab = 'details' | 'evidence' | 'comments' | 'review' | 'versions' | 'claude' | 'export'

const ARTICLE_TASKS: Task[] = [
  { id: 'critique', label: 'Critique the argument', prompt: 'Read this article critically. Where does the argument go beyond the evidence in the linked sources and analyses? Where is a claim stated more strongly than the evidence allows, or a gap left unexplained? Quote the article’s wording and say what would support each point.' },
  { id: 'outline', label: 'Suggest an outline', prompt: 'Using only the linked sources and analyses, suggest an outline for this article: headings and, under each, the points the evidence supports. Mark any point the evidence does not support.' },
  { id: 'clarity', label: 'Flag unclear writing', prompt: 'Point out sentences that are hard to follow, jargon a general reader would not know, and passages that are too long. Quote each, and suggest a plainer wording. Do not change what is claimed.' },
  { id: 'neutral', label: 'Check tone and fairness', prompt: 'Check the article’s tone. Where does it read as opinion presented as fact, use loaded words, or leave out a side that the sources give? Quote the passage and say why.' },
  { id: 'headlines', label: 'Suggest headlines', prompt: 'Suggest five headlines that accurately reflect what the sources and the article support. Avoid anything that overstates the evidence.' },
  { id: 'summary', label: 'Draft a summary', prompt: 'Write a neutral summary of this article in three or four sentences, using only what the article says.' },
]

const refPath = (r: Ref, inv: string | null) =>
  r.kind === 'finding' ? (inv ? `/team/investigations/${inv}/evidence` : '/team/investigations')
  : r.kind === 'question' ? (inv ? `/team/investigations/${inv}/questions` : '/team/investigations')
  : (REF_KINDS.find(k => k.kind === r.kind)?.path(r.id) ?? '/team')

const download = (name: string, text: string, type: string) => {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** One article: write it, back each claim with evidence, get it reviewed, and publish it. Saves as you go. */
export default function ArticleEditor() {
  const { id: param = 'new' } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const me = useMe()
  const team = useTeam()
  const confirm = useConfirm()

  const idRef = useRef<string | null>(param === 'new' ? null : param)
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const loaded = useAsync(() => (param === 'new' ? Promise.resolve(null) : idRef.current === loadedId && loadedId ? Promise.resolve(null) : getArticle(param)), [param])
  const [row, setRow] = useState<Article | null>(null)
  const [draft, setDraft] = useState<ArticleDraft | null>(null)
  const [state, setState] = useState<SaveState>('idle')
  const [err, setErr] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('details')
  const [picking, setPicking] = useState(false)
  const [text, setText] = useState('')
  const [editorKey, setEditorKey] = useState(0)
  const editor = useRef<Editor | null>(null)
  const known = useRef<string | undefined>(undefined)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const latest = useRef<ArticleDraft | null>(null)
  const busy = useRef(false)

  useTitle(`${draft?.title || 'Article'} — SAIRE Team`)

  const toDraft = (a: Article): ArticleDraft => ({ title: a.title, subtitle: a.subtitle ?? '', summary: a.summary ?? '', audience: a.audience ?? '', content: a.content ?? textToDoc(a.body), tags: a.tags ?? [], investigation_id: a.investigation_id, word_target: a.word_target, format: a.format ?? 'document', pages: a.pages ?? null, design: a.design ?? null })

  useEffect(() => {
    if (param === 'new') {
      const story = params.get('format') === 'story'
      const dsg = defaultDesign()
      const d: ArticleDraft = { title: '', subtitle: '', summary: '', audience: '', content: emptyDoc(), tags: [], investigation_id: params.get('investigation'), word_target: null, format: story ? 'story' : 'document', pages: story ? defaultPages(dsg) : null, design: story ? dsg : null }
      setDraft(d); latest.current = d; setText(story ? storyToText(d.pages) : '')
      return
    }
    if (loaded.data && loaded.data.id !== loadedId) {
      const a = loaded.data
      const d = toDraft(a)
      setRow(a); setDraft(d); latest.current = d; setText(a.body); known.current = a.updated_at; setLoadedId(a.id); idRef.current = a.id
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [param, loaded.data])

  const aid = loadedId
  const claims = useAsync(() => (aid ? listClaims(aid) : Promise.resolve([])), [aid])
  const comments = useAsync(() => (aid ? listComments(aid) : Promise.resolve([])), [aid])
  const reviews = useAsync(() => (aid ? listReviews(aid) : Promise.resolve([])), [aid])
  const versions = useAsync(() => (aid ? listVersions(aid) : Promise.resolve([])), [aid])
  const invs = useAsync(() => listInvestigations({ sort: 'title' }), [])

  /* ---------- saving ---------- */
  const flush = useCallback(async (force = false) => {
    const d = latest.current
    if (!d || busy.current) return
    if (!idRef.current && !d.title.trim() && !docToText(d.content).trim()) return
    busy.current = true
    setState('saving'); setErr(null)
    try {
      let saved: Article
      if (!idRef.current) {
        saved = await createArticle(d)
        idRef.current = saved.id
        setLoadedId(saved.id)
        navigate(`/team/studio/${saved.id}`, { replace: true })
      } else saved = await saveArticle(idRef.current, d, force ? undefined : known.current)
      known.current = saved.updated_at
      setRow(saved)
      setState(latest.current === d ? 'saved' : 'dirty')
    } catch (e) {
      if (e instanceof ArticleConflict) setState('conflict')
      else { setState('error'); setErr(e instanceof Error ? e.message : 'It could not be saved.') }
    } finally {
      busy.current = false
    }
    if (latest.current && latest.current !== d) schedule()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const schedule = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(() => void flush(), 900) }, [flush])

  const change = (patch: Partial<ArticleDraft>) => {
    if (!latest.current) return
    latest.current = { ...latest.current, ...patch }
    setDraft(latest.current)
    setState(s => (s === 'conflict' ? s : 'dirty'))
    schedule()
  }
  useEffect(() => () => { clearTimeout(timer.current); if (latest.current && (idRef.current || docToText(latest.current.content).trim() || latest.current.title.trim())) void flush() }, [flush])
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (state === 'dirty' || state === 'saving') e.preventDefault() }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [state])

  const storyApi = useRef<StoryApi | null>(null)
  const analyses = useAsync(() => (draft?.format === 'story' ? listAnalyses() : Promise.resolve([])), [draft?.format])
  const ensureSaved = async () => { await flush(); return idRef.current }
  const getSelection = () => { if (latest.current?.format === 'story') return storyApi.current?.selectedText() ?? ''; const e = editor.current; if (!e) return ''; const { from, to } = e.state.selection; return from === to ? '' : e.state.doc.textBetween(from, to, ' ') }
  const refreshAll = () => { claims.reload(); comments.reload(); reviews.reload(); versions.reload() }
  const adopt = (a: Article) => { setRow(a); known.current = a.updated_at; const d = toDraft(a); latest.current = d; setDraft(d); setText(a.body); setEditorKey(k => k + 1); setState('saved') }

  /* ---------- claude ---------- */
  const cites = draft ? docRefs(draft.content) : []
  const sourceIds = [...new Set([...cites.filter(r => r.kind === 'source').map(r => r.id), ...(claims.data ?? []).flatMap(c => c.refs.filter(r => r.kind === 'source').map(r => r.id))])]
  const context = useAsync(async () => {
    const parts: string[] = []
    for (const r of [...cites, ...(claims.data ?? []).flatMap(c => c.refs)].filter((r, i, all) => r.kind === 'analysis' && all.findIndex(x => x.id === r.id) === i).slice(0, 6)) {
      const a = await getAnalysis(r.id)
      if (a) parts.push(`ANALYSIS “${a.title}”${a.interpretation ? `\nResearcher's reading: ${a.interpretation}` : ''}${a.snapshot ? `\n${resultToText({ columns: a.snapshot.columns, rows: a.snapshot.rows as never, notes: [], warnings: [] }, 25)}` : ''}`)
    }
    return parts.join('\n\n')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aid, claims.data, JSON.stringify(cites.map(c => c.id))])

  /* ---------- render ---------- */
  if (param !== 'new' && loaded.loading && !draft) return <div data-wide><Loading rows={5} /></div>
  if (loaded.error) return <div data-wide><ErrorState message='This article could not be loaded.' onRetry={loaded.reload} /></div>
  if (param !== 'new' && !loaded.loading && !loaded.data && !draft) return <div data-wide><h1 className='text-2xl font-bold'>Article not found</h1><p className='text-muted-foreground mt-2'>It may have been deleted. <Link to='/team/studio' className='underline underline-offset-4'>Back to Article Studio</Link></p></div>
  if (!draft) return <div data-wide><Loading rows={5} /></div>

  const status = ({ idle: '', dirty: 'Unsaved changes…', saving: 'Saving…', saved: `Saved${row ? ` ${fmtDateTime(row.updated_at)}` : ''}`, error: 'Not saved', conflict: 'Not saved' } as const)[state]
  const st = (row?.status ?? 'idea') as ArticleStatus
  const frozen = st === 'review' || st === 'approved' || st === 'published'
  const isAuthor = !row || row.created_by === me.id
  const words = wordCount(text)
  const openComments = (comments.data ?? []).filter(c => !c.parent_id && !c.resolved).length

  const describe = async () => {
    const srcs = await getSourcesByIds(cites.filter(r => r.kind === 'source').map(r => r.id)).catch(() => [])
    return (r: Ref) => {
      const s = srcs.find(x => x.id === r.id)
      return s ? [s.title, [s.publisher, s.published_at].filter(Boolean).join(', '), s.url].filter(Boolean).join('. ') : `${r.label} (${r.kind})`
    }
  }
  const out = async (kind: 'md' | 'html' | 'print' | 'copy') => {
    await flush()
    const d = await describe()
    const story = draft.format === 'story' && draft.pages && draft.design
    if (story && (kind === 'html' || kind === 'print')) {
      const html = await storyToHtml(draft.title, draft.pages!, draft.design!, new Map((analyses.data ?? []).map(a => [a.id, a])))
      if (kind === 'html') download(`${fileSafe(draft.title)}.html`, html, 'text/html')
      else { const w = window.open('', '_blank'); if (w) { w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 600) } }
      return
    }
    const input = { title: draft.title, subtitle: draft.subtitle, summary: draft.summary, doc: story ? textToDoc(storyToText(draft.pages)) : draft.content, describe: d }
    if (kind === 'md') download(`${fileSafe(draft.title)}.md`, toMarkdown(input), 'text/markdown')
    else if (kind === 'html') download(`${fileSafe(draft.title)}.html`, toHtml(input), 'text/html')
    else if (kind === 'copy') await navigator.clipboard.writeText(toMarkdown(input))
    else { const w = window.open('', '_blank'); if (w) { w.document.write(toHtml(input)); w.document.close(); w.focus(); setTimeout(() => w.print(), 300) } }
  }

  return (
    <div data-wide>
      <p className='text-muted-foreground text-sm'><Link to='/team/studio' className='hover:text-foreground underline-offset-4 hover:underline'>Article Studio</Link> /</p>
      <div className='mt-1 flex flex-wrap items-start justify-between gap-3'>
        <input aria-label='Title' className='placeholder:text-muted-foreground/50 min-w-0 flex-1 bg-transparent text-3xl font-bold tracking-tight outline-none sm:text-4xl' placeholder='Untitled article' value={draft.title} onChange={e => change({ title: e.target.value })} readOnly={frozen} />
        <span className='flex items-center gap-3 pt-3'>
          <Chip tone={st === 'published' ? 'dark' : st === 'approved' ? 'dark' : 'soft'}>{statusLabel(st)}</Chip>
          <span className='text-muted-foreground text-xs' role='status' aria-live='polite'>{status}</span>
        </span>
      </div>
      <input aria-label='Subtitle' className='placeholder:text-muted-foreground/50 text-muted-foreground mt-1 w-full bg-transparent text-lg outline-none' placeholder='Subtitle (optional)' value={draft.subtitle} onChange={e => change({ subtitle: e.target.value })} readOnly={frozen} />

      {state === 'conflict' && (
        <div className='mt-4 max-w-3xl space-y-2'>
          <Notice>Someone else changed this article while you were editing. Your changes are not saved yet.</Notice>
          <div className='flex flex-wrap gap-2'>
            <button type='button' className={btn} onClick={() => void flush(true)}>Keep my version (replace theirs)</button>
            <button type='button' className={btnGhost} onClick={async () => { const a = await getArticle(idRef.current!); if (a) adopt(a) }}>Load their version (discard mine)</button>
          </div>
        </div>
      )}
      {state === 'error' && err && <div className='mt-4 max-w-3xl'><Notice>{err} Your text is still here. <button type='button' className='underline underline-offset-4' onClick={() => void flush()}>Try again</button></Notice></div>}
      {frozen && <div className='mt-4 max-w-3xl'><Notice tone='info'>{st === 'review' ? 'This article is in review, so its text is locked. If the author changes it, the review no longer applies.' : st === 'approved' ? 'This article is approved. Reopen it for changes in the Review tab to edit it.' : 'This article is published. Reopen it for changes in the Review tab to edit it.'}</Notice></div>}

      {!row && !idRef.current && draft.format !== undefined && (
        <div className='mt-6 flex flex-wrap items-center gap-3' role='group' aria-label='What are you making?'>
          <span className='text-muted-foreground text-sm'>Making a</span>
          {(['document', 'story'] as const).map(f => (
            <button key={f} type='button' aria-pressed={draft.format === f} onClick={() => { if (draft.format === f) return; const dsg = defaultDesign(); const d = { ...latest.current!, format: f, pages: f === 'story' ? defaultPages(dsg) : null, design: f === 'story' ? dsg : null }; latest.current = d; setDraft(d); setText(f === 'story' ? storyToText(d.pages) : ''); setEditorKey(k => k + 1) }} className={`rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${draft.format === f ? 'bg-primary text-primary-foreground border-transparent' : 'bg-white hover:bg-muted'}`}>
              {f === 'document' ? 'Document: flowing text' : 'Story: designed pages'}
            </button>
          ))}
          {draft.format === 'story' && draft.design && (
            <span className='flex items-center gap-2'>
              <span className='text-muted-foreground text-sm'>on a</span>
              <span className='w-48'><Select aria-label='Page size' value={draft.design.size} onChange={v => { if (!v) return; const dsg = { ...draft.design!, size: v as SizeKey }; const d = { ...latest.current!, design: dsg, pages: defaultPages(dsg) }; latest.current = d; setDraft(d); setText(storyToText(d.pages)); setEditorKey(k => k + 1) }} options={(Object.keys(SIZES) as SizeKey[]).map(k => ({ value: k, label: SIZES[k].label }))} /></span>
            </span>
          )}
        </div>
      )}

      <div className={`mt-6 grid gap-8 ${draft.format === 'story' ? '' : 'lg:grid-cols-[1fr_23rem]'}`}>
        <div className='min-w-0 space-y-2'>
          {draft.format === 'story' && draft.pages && draft.design ? (
            <StoryEditor
              key={editorKey}
              articleId={row?.id ?? null}
              pages={draft.pages}
              design={draft.design}
              readOnly={frozen}
              analyses={analyses.data ?? []}
              ensureSaved={ensureSaved}
              onApi={a => { storyApi.current = a }}
              onChange={(pages, design) => { setText(storyToText(pages)); change({ pages, design }) }}
            />
          ) : (
            <RichEditor
              key={editorKey}
              value={draft.content}
              readOnly={frozen}
              minHeight='28rem'
              placeholder='Write the article. Use the paperclip to cite a source, dataset, analysis or finding.'
              onChange={(doc: DocNode, t: string) => { setText(t); change({ content: doc }) }}
              onPickReference={() => setPicking(true)}
              onOpenReference={r => navigate(refPath(r, draft.investigation_id))}
              onEditor={e => { editor.current = e }}
            />
          )}
          <p className='text-muted-foreground text-xs'>{words.toLocaleString('en-ZA')} words{draft.word_target ? ` of about ${draft.word_target.toLocaleString('en-ZA')}` : ''} · {draft.format === 'story' ? `${draft.pages?.length ?? 0} page${draft.pages?.length === 1 ? '' : 's'}` : `${cites.length} reference${cites.length === 1 ? '' : 's'} cited`}</p>
        </div>

        <aside aria-label='About this article' className='min-w-0 space-y-4'>
          <div className='flex flex-wrap gap-x-1 border-b' role='tablist'>
            {([['details', 'Details'], ['evidence', `Evidence${(claims.data ?? []).length ? ` (${claims.data!.length})` : ''}`], ['comments', `Comments${openComments ? ` (${openComments})` : ''}`], ['review', 'Review'], ['versions', 'Versions'], ['claude', 'Claude'], ['export', 'Export']] as [Tab, string][]).map(([t, label]) => (
              <button key={t} type='button' role='tab' aria-selected={tab === t} onClick={() => setTab(t)} className={`-mb-px border-b-2 px-2.5 py-1.5 text-sm font-medium ${tab === t ? 'border-foreground' : 'text-muted-foreground hover:text-foreground border-transparent'}`}>{label}</button>
            ))}
          </div>

          {tab === 'details' && (
            <div className='space-y-4'>
              <Field label='Summary' hint='Two or three sentences for a reader deciding whether to read on.' htmlFor='a-sum'><textarea id='a-sum' rows={3} className={textarea} value={draft.summary} onChange={e => change({ summary: e.target.value })} readOnly={frozen} /></Field>
              <Field label='Who it is for' htmlFor='a-aud'><input id='a-aud' className={input} placeholder='For example: general readers, policymakers' value={draft.audience} onChange={e => change({ audience: e.target.value })} readOnly={frozen} /></Field>
              <Field label='Investigation' htmlFor='a-inv'><Select id='a-inv' value={draft.investigation_id ?? ''} onChange={v => change({ investigation_id: v || null })} placeholder='None' options={(invs.data ?? []).map(i => ({ value: i.id, label: i.title.slice(0, 60) }))} disabled={frozen} /></Field>
              <Field label='Tags'><TagInput value={draft.tags} onChange={t => change({ tags: t })} /></Field>
              <Field label='Length aimed for (words)' htmlFor='a-wt'><input id='a-wt' type='number' min={50} className={input} value={draft.word_target ?? ''} onChange={e => change({ word_target: e.target.value ? Number(e.target.value) : null })} /></Field>
              {row && (
                <div className='space-y-2 border-t pt-4 text-sm'>
                  <Field label='Move to'>
                    <Select aria-label='Move the article to' value='' onChange={async v => { if (!v || !row) return; if (frozen) return; await flush(); try { const a = await moveStatus(row, v); setRow(a); known.current = a.updated_at; versions.reload() } catch (e) { setErr(e instanceof Error ? e.message : 'Could not change the status.'); setState('error') } }}
                      placeholder={NEXT[st].filter(s => canMove(st, s)).length ? 'Choose a status…' : 'Use the Review tab'} options={NEXT[st].map(s => ({ value: s, label: statusLabel(s) }))} disabled={frozen} />
                  </Field>
                  <p className='text-muted-foreground text-xs'>By {team.name(row.created_by)}. Started {fmtDateTime(row.created_at)}.</p>
                  <div className='flex flex-wrap items-center gap-3'>
                    <button type='button' className={btnSm} onClick={async () => { await archiveArticle(row.id, !row.archived); const fresh = await getArticle(row.id); if (fresh) { known.current = fresh.updated_at; setRow(fresh) } }}><Archive className='size-3.5' aria-hidden='true' /> {row.archived ? 'Restore from archive' : 'Archive'}</button>
                    {isAuthor && <button type='button' className='text-destructive text-xs underline underline-offset-4' onClick={async () => { if (!(await confirm({ title: 'Delete this article?', body: 'Its versions, comments and claims are deleted with it, for everyone. Archiving keeps them.', confirmLabel: 'Delete article' }))) return; clearTimeout(timer.current); latest.current = null; await deleteArticle(row.id); navigate('/team/studio') }}>Delete…</button>}
                  </div>
                </div>
              )}
              {!row && <p className='text-muted-foreground text-xs'>Start writing and the article is saved. Comments, evidence, versions and review appear once it is.</p>}
            </div>
          )}

          {tab !== 'details' && !row && <p className='text-muted-foreground text-sm'>Start writing first. The article is saved as you go, and then this becomes available.</p>}

          {row && tab === 'evidence' && <ClaimsPanel article={row} claims={claims.data ?? []} articleText={text} sourceIds={sourceIds} getSelection={getSelection} onChanged={claims.reload} />}
          {row && tab === 'comments' && <CommentsPanel article={row} comments={comments.data ?? []} getSelection={getSelection} onChanged={comments.reload} userId={me.id} />}
          {row && tab === 'review' && <ReviewPanel article={row} claims={claims.data ?? []} comments={comments.data ?? []} reviews={reviews.data ?? []} versions={versions.data ?? []} userId={me.id} role={me.role} onChanged={refreshAll} onArticle={a => { adopt(a) }} />}
          {row && tab === 'versions' && <VersionsPanel article={row} versions={versions.data ?? []} onChanged={versions.reload} onRestored={adopt} />}
          {tab === 'claude' && (
            <NoteAssistant subject='article' tasks={ARTICLE_TASKS} noteText={text} investigationId={draft.investigation_id} sourceIds={sourceIds} context={context.data ?? ''}
              onInsert={async t => { if (frozen) return; if (latest.current?.format === 'story') { if (idRef.current) { await flush(); await snapshot(idRef.current, 'before_claude', 'Before adding Claude’s text').catch(() => null); versions.reload() } storyApi.current?.addTextPage('From Claude (not yet reviewed)', t); return } if (!editor.current) return; if (idRef.current) { await flush(); await snapshot(idRef.current, 'before_claude', 'Before adding Claude’s text').catch(() => null); versions.reload() } appendFromClaude(editor.current, t) }} />
          )}
          {tab === 'export' && (
            <div className='space-y-3'>
              <p className='text-muted-foreground text-xs'>References you cited become numbered citations and a References list. Word (.docx) export is not available; use Print and choose “Save as PDF”.</p>
              <div className='flex flex-wrap gap-2'>
                <button type='button' className={btnSm} onClick={() => void out('md')}><Download className='size-3.5' aria-hidden='true' /> Markdown</button>
                <button type='button' className={btnSm} onClick={() => void out('html')}><Download className='size-3.5' aria-hidden='true' /> HTML</button>
                <button type='button' className={btnSm} onClick={() => void out('copy')}>Copy Markdown</button>
                <button type='button' className={btnSm} onClick={() => void out('print')}><Printer className='size-3.5' aria-hidden='true' /> Print or save as PDF</button>
              </div>
            </div>
          )}
        </aside>
      </div>

      <ReferencePicker open={picking} onClose={() => setPicking(false)} investigationId={draft.investigation_id} onPick={r => { if (editor.current && !frozen) insertReference(editor.current, r) }} />
    </div>
  )
}
