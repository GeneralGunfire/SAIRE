import { useEffect, useRef, useState } from 'react'
import { DatePicker } from '@/components/ui/date-picker'

import { FileUp, Globe, PenLine, StickyNote } from 'lucide-react'

import { Dialog } from '@/components/ui/dialog'
import { AssistantError, fetchUrl } from '@/lib/research/ai'
import { errorMessage } from '@/lib/research/db'
import { MAX_FILE_BYTES } from '@/lib/research/extract'
import { createSource, findByUrl, listSources, listTags, prepareFile, type SourceInput } from '@/lib/research/sources'
import { SOURCE_TYPES, sourceTypeLabel, type SourceRow, type SourceType } from '@/lib/research/types'
import { cn } from '@/lib/utils'

import { btn, btnGhost, Chip, Field, input, Notice, Select, TagInput, textarea, useAction } from './ui'

type Tab = 'url' | 'file' | 'manual' | 'note'
const TABS: { id: Tab; label: string; icon: typeof Globe }[] = [
  { id: 'url', label: 'Web address', icon: Globe },
  { id: 'file', label: 'Upload a file', icon: FileUp },
  { id: 'manual', label: 'Enter by hand', icon: PenLine },
  { id: 'note', label: 'Research note', icon: StickyNote },
]

const today = () => new Date().toISOString().slice(0, 10)
const empty = (): SourceInput => ({ title: '', source_type: 'web_article', publisher: '', author: '', url: '', published_at: '', retrieved_at: '', description: '', category: '', tags: [], notes: '' })

/**
 * Adds material to the Research Repository. Works from the repository and from inside an investigation.
 * Web addresses are read by the server where possible, files are read in the browser, and either can be filled in
 * by hand. It never pretends a file or page was processed when it was not: the outcome is shown before saving.
 */
export function AddSourceDialog({ open, onClose, onAdded, initialTab = 'url', initialUrl }: { open: boolean; onClose: () => void; onAdded: (id: string) => void; initialTab?: Tab; initialUrl?: string }) {
  const [tab, setTab] = useState<Tab>(initialTab)
  const [form, setForm] = useState<SourceInput>(empty())
  const [file, setFile] = useState<File | null>(null)
  const [text, setText] = useState<{ value: string | null; status: SourceInput['extraction_status']; note: string | null }>({ value: null, status: 'none', note: null })
  const [tags, setTags] = useState<string[]>([])
  const [existing, setExisting] = useState<{ id: string; title: string } | null>(null)
  const [outcome, setOutcome] = useState<{ tone: 'ok' | 'info' | 'error'; message: string } | null>(null)
  const fetchAct = useAction()
  const saveAct = useAction()
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setTab(initialUrl ? 'url' : initialTab)
    setForm({ ...empty(), url: initialUrl ?? '' })
    setFile(null)
    setText({ value: null, status: 'none', note: null })
    setExisting(null)
    setOutcome(null)
    listTags().then(t => setTags(t.map(x => x[0])), () => setTags([]))
  }, [open, initialTab, initialUrl])

  const set = <K extends keyof SourceInput>(k: K, v: SourceInput[K]) => setForm(f => ({ ...f, [k]: v }))
  const switchTab = (t: Tab) => {
    setTab(t)
    setOutcome(null)
    setExisting(null)
    set('source_type', t === 'note' ? 'note' : t === 'url' ? 'web_article' : t === 'manual' ? 'document' : form.source_type)
  }

  async function lookup() {
    const url = (form.url ?? '').trim()
    if (!url) return setOutcome({ tone: 'error', message: 'Paste a web address first.' })
    setOutcome(null)
    setExisting(null)
    await fetchAct.run(async () => {
      const dupe = await findByUrl(url).catch(() => null)
      if (dupe) setExisting(dupe)
      try {
        const d = await fetchUrl(url)
        if (d.kind === 'page') {
          setForm(f => ({
            ...f,
            url: d.finalUrl,
            title: f.title || d.title || '',
            publisher: f.publisher || d.publisher || '',
            author: f.author || d.author || '',
            published_at: f.published_at || d.publishedAt || '',
            description: f.description || d.description || '',
            retrieved_at: today(),
          }))
          setText({ value: d.text, status: d.text.trim() ? 'ok' : 'failed', note: d.truncated ? 'The page was very large; only the start was read.' : d.text.trim() ? null : 'No readable text was found on the page.' })
          setOutcome({ tone: 'ok', message: d.text.trim() ? `Details read from the page, and ${d.text.length.toLocaleString('en-ZA')} characters of text will be saved so it can be searched. Check everything below before saving.` : 'The page was reached but no readable text was found. Check the details below.' })
        } else {
          setForm(f => ({ ...f, title: f.title || (d.kind === 'pdf' ? d.title : ''), source_type: d.kind === 'pdf' ? 'pdf' : f.source_type, retrieved_at: today() }))
          setOutcome({ tone: 'info', message: d.note })
        }
      } catch (e) {
        setForm(f => ({ ...f, retrieved_at: f.retrieved_at || today() }))
        setOutcome({ tone: 'info', message: `${errorMessage(e)} ${e instanceof AssistantError ? 'You can still fill the details in by hand below.' : ''}`.trim() })
      }
    })
  }

  async function pick(f: File | null) {
    setFile(f)
    setOutcome(null)
    if (!f) return
    if (f.size > MAX_FILE_BYTES) {
      setFile(null)
      return setOutcome({ tone: 'error', message: 'That file is larger than 50 MB.' })
    }
    await fetchAct.run(async () => {
      const r = await prepareFile(f)
      setText({ value: r.text, status: r.status, note: r.note })
      setForm(prev => ({ ...prev, title: prev.title || f.name.replace(/\.[^.]+$/, ''), source_type: r.suggestedType, retrieved_at: prev.retrieved_at || today() }))
      setOutcome(
        r.status === 'ok'
          ? { tone: 'ok', message: `Text read from the file (${(r.text ?? '').length.toLocaleString('en-ZA')} characters). It will be searchable and available to Claude.${r.note ? ' ' + r.note : ''}` }
          : { tone: r.status === 'failed' ? 'error' : 'info', message: `${r.status === 'failed' ? 'Text could not be read. ' : ''}${r.note ?? ''} The file will still be stored, but it will not be searchable or readable by Claude.` },
      )
    })
  }

  async function save() {
    const id = await saveAct.run(async () => {
      if (tab === 'file' && !file) throw new Error('Choose a file first.')
      const body: SourceInput = { ...form, tags }
      if (tab === 'note') {
        if (!(form.description ?? '').trim()) throw new Error('Write the note first.')
        body.source_type = 'note'
        body.extracted_text = form.description!.trim()
        body.extraction_status = 'ok'
      } else if (text.status !== 'none') {
        body.extracted_text = text.value
        body.extraction_status = text.status
        body.extraction_note = text.note
      }
      return createSource(body, tab === 'file' ? (file ?? undefined) : undefined)
    })
    if (id) onAdded(id)
  }

  const showForm = tab !== 'file' || file
  const busy = fetchAct.pending || saveAct.pending

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title='Add to the repository'
      size='lg'
      footer={
        <>
          <button type='button' className={btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button type='button' className={btn} disabled={busy || !showForm || !form.title.trim()} onClick={save}>
            {saveAct.pending ? 'Saving…' : 'Add source'}
          </button>
        </>
      }
    >
      <div role='tablist' aria-label='How to add' className='-mt-1 mb-5 flex flex-wrap gap-1'>
        {TABS.map(t => (
          <button
            key={t.id}
            role='tab'
            type='button'
            aria-selected={tab === t.id}
            onClick={() => switchTab(t.id)}
            className={cn('inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm transition-colors', tab === t.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}
          >
            <t.icon className='size-4' aria-hidden='true' />
            {t.label}
          </button>
        ))}
      </div>

      <div className='space-y-4'>
        {tab === 'url' && (
          <Field label='Web address' htmlFor='add-url' hint='The page is read for its title, publisher, author, date and text. If that fails you can fill the details in by hand.'>
            <div className='flex gap-2'>
              <input id='add-url' data-autofocus className={input} value={form.url ?? ''} onChange={e => set('url', e.target.value)} onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), lookup())} placeholder='https://…' inputMode='url' />
              <button type='button' className={btnGhost} disabled={busy} onClick={lookup}>
                {fetchAct.pending ? 'Reading…' : 'Read page'}
              </button>
            </div>
          </Field>
        )}

        {tab === 'file' && (
          <div>
            <button
              type='button'
              onClick={() => fileRef.current?.click()}
              onDragOver={e => e.preventDefault()}
              onDrop={e => {
                e.preventDefault()
                void pick(e.dataTransfer.files?.[0] ?? null)
              }}
              className='hover:bg-muted/60 flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors'
            >
              <FileUp className='text-muted-foreground size-6' aria-hidden='true' />
              <span className='text-sm font-medium'>{file ? file.name : 'Choose a file, or drop one here'}</span>
              <span className='text-muted-foreground text-xs'>{file ? `${(file.size / 1024).toFixed(0)} KB` : 'PDF, text, CSV, JSON, HTML, Word, Excel or images, up to 50 MB. Text is read from PDF, text, CSV, JSON and HTML.'}</span>
            </button>
            <input ref={fileRef} type='file' className='sr-only' tabIndex={-1} aria-label='Choose a file' onChange={e => void pick(e.target.files?.[0] ?? null)} />
          </div>
        )}

        {existing && (
          <Notice tone='info'>
            This address is already in the repository as “{existing.title}”. Reuse it instead of adding it again:{' '}
            <button type='button' className='underline underline-offset-4' onClick={() => onAdded(existing.id)}>
              use the existing source
            </button>
          </Notice>
        )}
        {outcome && <Notice tone={outcome.tone}>{outcome.message}</Notice>}
        {fetchAct.error && <Notice>{fetchAct.error}</Notice>}

        {showForm && tab !== 'note' && (
          <>
            <Field label='Title' htmlFor='add-title'>
              <input id='add-title' className={input} value={form.title} onChange={e => set('title', e.target.value)} maxLength={500} placeholder='What is this called?' />
            </Field>
            <div className='grid gap-4 sm:grid-cols-2'>
              <Field label='Type' htmlFor='add-type'>
                <Select id='add-type' value={form.source_type} onChange={v => set('source_type', (v || 'other') as SourceType)} options={SOURCE_TYPES} />
              </Field>
              <Field label='Publisher or organisation' htmlFor='add-pub'>
                <input id='add-pub' className={input} value={form.publisher ?? ''} onChange={e => set('publisher', e.target.value)} maxLength={300} />
              </Field>
              <Field label='Author' htmlFor='add-author'>
                <input id='add-author' className={input} value={form.author ?? ''} onChange={e => set('author', e.target.value)} maxLength={300} />
              </Field>
              {tab !== 'url' && (
                <Field label='Web address (optional)' htmlFor='add-url2'>
                  <input id='add-url2' className={input} value={form.url ?? ''} onChange={e => set('url', e.target.value)} inputMode='url' />
                </Field>
              )}
              <Field label='Publication date' htmlFor='add-pubdate'>
                <DatePicker id='add-pubdate' clearable value={form.published_at ?? ''} onChange={v => set('published_at', v)} />
              </Field>
              <Field label='Date retrieved' htmlFor='add-ret'>
                <DatePicker id='add-ret' clearable value={form.retrieved_at ?? ''} onChange={v => set('retrieved_at', v)} />
              </Field>
            </div>
            <Field label='Description' htmlFor='add-desc' hint='What it is and why it matters, in your own words.'>
              <textarea id='add-desc' className={textarea} rows={3} value={form.description ?? ''} onChange={e => set('description', e.target.value)} maxLength={8000} />
            </Field>
            <div className='grid gap-4 sm:grid-cols-2'>
              <Field label='Category' htmlFor='add-cat'>
                <input id='add-cat' className={input} value={form.category ?? ''} onChange={e => set('category', e.target.value)} maxLength={100} placeholder='Optional' />
              </Field>
              <Field label='Tags'>
                <TagInput value={form.tags ?? []} onChange={t => set('tags', t)} suggestions={tags} />
              </Field>
            </div>
            <Field label='Notes' htmlFor='add-notes'>
              <textarea id='add-notes' className={textarea} rows={2} value={form.notes ?? ''} onChange={e => set('notes', e.target.value)} placeholder='Anything a colleague should know' maxLength={20000} />
            </Field>
            <p className='text-muted-foreground text-xs'>
              New sources start as <Chip>Unreviewed</Chip>. You can record a verification status and notes once you have assessed the source.
            </p>
          </>
        )}

        {tab === 'note' && (
          <>
            <Field label='Title' htmlFor='note-title'>
              <input id='note-title' data-autofocus className={input} value={form.title} onChange={e => set('title', e.target.value)} maxLength={500} />
            </Field>
            <Field label='Note' htmlFor='note-body' hint='Kept in the repository as a source of type “research note”, so other investigations and Claude can use it.'>
              <textarea id='note-body' className={textarea} rows={8} value={form.description ?? ''} onChange={e => set('description', e.target.value)} />
            </Field>
            <Field label='Tags'>
              <TagInput value={form.tags ?? []} onChange={t => set('tags', t)} suggestions={tags} />
            </Field>
          </>
        )}
        {saveAct.error && <Notice>{saveAct.error}</Notice>}
      </div>
    </Dialog>
  )
}

/** Pick one or more existing repository sources, so material is reused rather than uploaded again. */
export function SourcePicker({
  open,
  onClose,
  onPick,
  exclude = [],
  only,
  title = 'Add from the repository',
  confirmLabel = 'Add',
}: {
  open: boolean
  onClose: () => void
  onPick: (ids: string[]) => Promise<void> | void
  exclude?: string[]
  only?: readonly string[]
  title?: string
  confirmLabel?: string
}) {
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [rows, setRows] = useState<SourceRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string[]>([])
  const act = useAction()

  useEffect(() => {
    if (!open) return
    setChosen([])
    setQ('')
    setType('')
  }, [open])
  useEffect(() => {
    if (!open) return
    let live = true
    const t = setTimeout(() => {
      listSources({ q, type: type || undefined, sort: 'added' }).then(
        r => live && (setRows(r), setError(null)),
        e => live && setError(errorMessage(e)),
      )
    }, 200)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [open, q, type])

  const visible = (rows ?? []).filter(r => !exclude.includes(r.id) && (!only || only.includes(r.source_type)))
  const toggle = (id: string) => setChosen(c => (c.includes(id) ? c.filter(x => x !== id) : [...c, id]))

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size='lg'
      footer={
        <>
          <button type='button' className={btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button
            type='button'
            className={btn}
            disabled={!chosen.length || act.pending}
            onClick={async () => {
              const ok = await act.run(async () => (await onPick(chosen), true))
              if (ok) onClose()
            }}
          >
            {act.pending ? 'Adding…' : `${confirmLabel}${chosen.length ? ` (${chosen.length})` : ''}`}
          </button>
        </>
      }
    >
      <div className='flex flex-wrap gap-2'>
        <input data-autofocus aria-label='Search the repository' className={cn(input, 'min-w-0 flex-1')} value={q} onChange={e => setQ(e.target.value)} placeholder='Search title, publisher or text' />
        <Select aria-label='Type' className='w-44' value={type} onChange={setType} placeholder='All types' options={only ? SOURCE_TYPES.filter(t => only.includes(t.value)) : SOURCE_TYPES} />
      </div>
      <div className='mt-3'>
        {error ? (
          <Notice>{error}</Notice>
        ) : !rows ? (
          <p className='text-muted-foreground py-6 text-sm'>Loading…</p>
        ) : visible.length === 0 ? (
          <p className='text-muted-foreground py-6 text-sm'>{q || type ? 'Nothing matches.' : 'There is nothing in the repository to add yet.'}</p>
        ) : (
          <ul className='divide-y'>
            {visible.slice(0, 100).map(r => (
              <li key={r.id}>
                <label className='hover:bg-muted/50 -mx-2 flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2.5'>
                  <input type='checkbox' className='mt-1 size-4 accent-[#2a2926]' checked={chosen.includes(r.id)} onChange={() => toggle(r.id)} />
                  <span className='min-w-0 flex-1'>
                    <span className='block text-sm font-medium'>{r.title}</span>
                    <span className='text-muted-foreground block text-xs'>{[sourceTypeLabel(r.source_type), r.publisher, r.published_at?.slice(0, 4)].filter(Boolean).join(' · ')}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
      {act.error && (
        <div className='mt-3'>
          <Notice>{act.error}</Notice>
        </div>
      )}
    </Dialog>
  )
}
