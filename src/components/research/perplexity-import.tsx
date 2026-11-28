import { useRef, useState } from 'react'

import { FileUp, Sparkles } from 'lucide-react'

import { btn, btnGhost, Field, input, Notice, textarea, useAction } from '@/components/research/ui'
import { Dialog } from '@/components/ui/dialog'
import { useMe } from '@/lib/auth/auth'
import { hostOf, parsePerplexity, PerplexityError, readPerplexityFile, type PerplexityExport } from '@/lib/research/perplexity'
import { addRelation, createSource, findByUrl, linkSources, updateSource } from '@/lib/research/sources'
import { cn } from '@/lib/utils'

const LIMITS = 'An AI-generated research summary from Perplexity, not a primary source. It can be wrong, can misread the pages it cites, and can leave things out. Open each cited page and check the claim there before relying on it.'

/**
 * Import a research export from Perplexity (Markdown or Word). The answer is kept as one unreviewed source marked as
 * AI-generated, and each page it cites can be added too, ready to be read and checked.
 */
export function PerplexityImport({ open, onClose, onImported, investigationId }: { open: boolean; onClose: () => void; onImported: (id: string) => void; investigationId?: string }) {
  const me = useMe()
  const act = useAction()
  const pick = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [data, setData] = useState<PerplexityExport | null>(null)
  const [paste, setPaste] = useState('')
  const [title, setTitle] = useState('')
  const [chosen, setChosen] = useState<Set<number>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)

  const reset = () => { setFile(null); setData(null); setPaste(''); setTitle(''); setChosen(new Set()); setError(null); act.clear() }
  const close = () => { reset(); onClose() }
  const load = (d: PerplexityExport) => { setData(d); setTitle(d.title); setChosen(new Set(d.citations.map(c => c.n))); setError(null) }

  const choose = async (f: File | undefined) => {
    if (!f) return
    setError(null)
    try { setFile(f); load(await readPerplexityFile(f)) } catch (e) { setFile(null); setData(null); setError(e instanceof PerplexityError ? e.message : 'That file could not be read.') }
  }
  const fromPaste = () => { try { setFile(null); load(parsePerplexity(paste)) } catch (e) { setError(e instanceof PerplexityError ? e.message : 'That text could not be read.') } }

  const run = async () => {
    if (!data) return
    const id = await act.run(async () => {
      const list = data.citations.filter(c => chosen.has(c.n))
      const listText = data.citations.map(c => `[${c.n}] ${c.title ? `${c.title}: ` : ''}${c.url}`).join('\n')
      const sid = await createSource({
        title, source_type: 'document', publisher: 'Perplexity (AI research export)', description: data.question ? `Question put to Perplexity: ${data.question}` : null,
        tags: ['perplexity', 'ai-generated'], notes: listText ? `Pages this export cites:\n${listText}` : null,
        extracted_text: data.body, extraction_status: 'ok', extraction_note: `Imported from ${file?.name ?? 'pasted text'}. ${data.words.toLocaleString('en-ZA')} words.`,
      }, file ?? undefined)
      await updateSource(sid, { limitations: LIMITS, verification_notes: 'Imported unreviewed. The cited pages, not this summary, are what should be verified.' }, 'Marked as an AI-generated summary')
      const ids = [sid]
      for (const c of list) {
        const existing = await findByUrl(c.url)
        const cid = existing?.id ?? (await createSource({ title: c.title ?? hostOf(c.url), source_type: 'web_article', url: c.url, publisher: hostOf(c.url), tags: ['from-perplexity'], notes: `Cited as [${c.n}] in the Perplexity export “${title.slice(0, 120)}”. Not yet read: open it and check it says what the summary claims.` }))
        ids.push(cid)
        await addRelation(me.id, { source_id: sid, related_id: cid, relation: 'cites', note: `Cited as [${c.n}] in the Perplexity export` })
      }
      if (investigationId) await linkSources(investigationId, me.id, ids)
      return sid
    })
    if (id) { reset(); onImported(id) }
  }

  return (
    <Dialog open={open} onClose={close} title='Import a Perplexity export' size='xl' notice={act.error ? <Notice>{act.error}</Notice> : undefined}
      footer={<><button type='button' className={btnGhost} onClick={close}>Cancel</button><button type='button' className={btn} disabled={!data || !title.trim() || act.pending} onClick={run}>{act.pending ? 'Importing…' : `Import${data ? ` with ${chosen.size} cited page${chosen.size === 1 ? '' : 's'}` : ''}`}</button></>}>
      {!data ? (
        <div className='space-y-5'>
          <p className='text-muted-foreground text-sm'>In Perplexity, export the thread as Markdown or Word, then drop it here. The answer is kept as an unreviewed lead, and the pages it cites can be added so you can check them.</p>
          <button type='button' onClick={() => pick.current?.click()} onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); void choose(e.dataTransfer.files[0]) }}
            className={cn('flex w-full flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-12 text-sm transition-colors', drag ? 'bg-muted border-foreground' : 'hover:bg-muted/40')}>
            <FileUp className='size-6' aria-hidden='true' />
            <span className='font-medium'>Choose an export, or drop it here</span>
            <span className='text-muted-foreground text-xs'>Markdown (.md) or Word (.docx), up to 10 MB</span>
          </button>
          <input ref={pick} type='file' className='sr-only' aria-label='Perplexity export file' accept='.md,.markdown,.txt,.docx' onChange={e => { void choose(e.target.files?.[0]); e.target.value = '' }} />
          <div className='space-y-2'>
            <Field label='Or paste the text' htmlFor='px-paste'><textarea id='px-paste' rows={5} className={textarea} value={paste} onChange={e => setPaste(e.target.value)} placeholder='Paste the answer and its list of citations' /></Field>
            <button type='button' className={btnGhost} disabled={paste.trim().length < 40} onClick={fromPaste}>Read the pasted text</button>
          </div>
          {error && <Notice>{error}</Notice>}
        </div>
      ) : (
        <div className='space-y-5'>
          <Notice tone='info'><Sparkles className='mr-1.5 inline size-3.5' aria-hidden='true' />Perplexity writes an AI summary. It will be added as <strong>unreviewed</strong> and marked as AI-generated. The pages it cites are what you should verify.</Notice>
          <Field label='Title' htmlFor='px-title'><input id='px-title' className={input} value={title} onChange={e => setTitle(e.target.value)} /></Field>
          <p className='text-muted-foreground text-sm'>{data.words.toLocaleString('en-ZA')} words{data.question ? `, answering “${data.question}”` : ''}. {data.citations.length} cited page{data.citations.length === 1 ? '' : 's'} found.</p>
          {data.notes.length > 0 && <ul className='space-y-1 text-sm text-blue-800'>{data.notes.map((n, i) => <li key={i}>⚠ {n}</li>)}</ul>}
          {data.citations.length > 0 && (
            <fieldset>
              <legend className='mb-1 text-sm font-medium'>Add the cited pages as sources to read and check</legend>
              <div className='mb-2 flex gap-3 text-xs'>
                <button type='button' className='underline underline-offset-4' onClick={() => setChosen(new Set(data.citations.map(c => c.n)))}>Select all</button>
                <button type='button' className='underline underline-offset-4' onClick={() => setChosen(new Set())}>Select none</button>
              </div>
              <ul className='max-h-56 divide-y overflow-auto rounded-lg border bg-white'>
                {data.citations.map(c => (
                  <li key={c.n}>
                    <label className='flex cursor-pointer items-start gap-3 px-3 py-2 text-sm'>
                      <input type='checkbox' className='mt-0.5' aria-label={`Add citation ${c.n}`} checked={chosen.has(c.n)} onChange={e => setChosen(s => { const n = new Set(s); e.target.checked ? n.add(c.n) : n.delete(c.n); return n })} />
                      <span className='min-w-0'><span className='font-medium'>[{c.n}] {c.title ?? hostOf(c.url)}</span><span className='text-muted-foreground block truncate text-xs'>{c.url}</span></span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
          <details className='text-sm'><summary className='cursor-pointer font-medium'>Preview the text</summary><pre className='bg-secondary/40 mt-2 max-h-48 overflow-auto rounded-lg p-3 text-xs whitespace-pre-wrap'>{data.body.slice(0, 4000)}{data.body.length > 4000 ? '…' : ''}</pre></details>
          <button type='button' className='text-muted-foreground text-xs underline underline-offset-4' onClick={reset}>Choose a different file</button>
        </div>
      )}
    </Dialog>
  )
}
