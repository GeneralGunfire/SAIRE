import { useEffect, useState } from 'react'

import { Link } from 'react-router-dom'
import { FolderPlus, Plus } from 'lucide-react'

import { AddSourceDialog, SourcePicker } from '@/components/research/source-add'
import { OpenOriginal, sourceMeta, VerificationChip } from '@/components/research/source-bits'
import { btn, btnGhost, btnSm, EmptyState, ErrorState, Notice, textarea, useAction, useConfirm } from '@/components/research/ui'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import { parseCsv } from '@/lib/research/csv'
import { errorMessage } from '@/lib/research/db'
import { downloadText, linkSources, listInvestigationSources, unlinkSource } from '@/lib/research/sources'
import { DATA_TYPES, fmtDateTime, type SourceRow } from '@/lib/research/types'
import { createNote, deleteNote, listNotes, listQuestions, updateNote } from '@/lib/research/work'
import { InvestigationData } from '@/components/data/investigation-data'
import { useAsync } from '@/lib/use-async'

import { useInv } from '../Investigation'

const isCsv = (s: Pick<SourceRow, 'file_name' | 'file_mime'>) => /\.(csv|tsv)$/i.test(s.file_name ?? '') || s.file_mime === 'text/csv'

/**
 * The investigation's data: datasets and spreadsheets from the repository, a quick table preview for CSV files,
 * and notes about how the numbers were collected and what their limits are. The full Data & Statistics module is
 * separate and still to come.
 */
export default function Data() {
  const { inv, reloadCounts } = useInv()
  const me = useMe()
  const confirm = useConfirm()
  const [picking, setPicking] = useState(false)
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const note = useAction()

  const data = useAsync(async () => {
    const [rows, notes, questions] = await Promise.all([listInvestigationSources(inv.id), listNotes(inv.id), listQuestions(inv.id)])
    return { rows: rows.filter(r => DATA_TYPES.includes(r.source.source_type)), notes: notes.filter(n => n.kind === 'data'), questions }
  }, [inv.id])
  const refresh = () => {
    data.reload()
    reloadCounts()
  }

  return (
    <div className='max-w-5xl'>
      <p className='text-muted-foreground max-w-2xl text-sm'>Datasets and statistics used by this investigation. Datasets live in Data &amp; Statistics, so other investigations can use the same data. Note where the numbers come from and what they cannot tell you.</p>
      <div className='mt-6'>
        <InvestigationData investigationId={inv.id} questions={data.data?.questions ?? []} onChanged={reloadCounts} />
      </div>

      <div className='mt-10 flex flex-wrap items-start justify-between gap-4 border-t pt-4'>
        <h2 className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>Data files from the repository</h2>
        <div className='flex flex-wrap gap-2'>
          <button type='button' className={btnGhost} onClick={() => setPicking(true)}>
            <FolderPlus className='size-4' aria-hidden='true' /> From the repository
          </button>
          <button type='button' className={btnGhost} onClick={() => setAdding(true)}>
            <Plus className='size-4' aria-hidden='true' /> New data file
          </button>
        </div>
      </div>

      <div className='mt-4'>
        {data.loading && !data.data ? (
          <Loading rows={3} />
        ) : data.error || !data.data ? (
          <ErrorState message='The data could not be loaded.' onRetry={data.reload} />
        ) : data.data.rows.length === 0 ? (
          <EmptyState title='No datasets yet.'>Add a dataset or spreadsheet from the repository, or upload a CSV to preview it here. Sources of type “dataset” and “spreadsheet” appear on this tab.</EmptyState>
        ) : (
          <ul className='divide-y border-y'>
            {data.data.rows.map(({ source: s }) => (
              <li key={s.id} className='py-4'>
                <div className='flex flex-wrap items-start justify-between gap-3'>
                  <div className='min-w-0 flex-1'>
                    <Link to={`/team/repository/${s.id}`} className='font-medium hover:underline'>
                      {s.title}
                    </Link>
                    <p className='text-muted-foreground mt-0.5 text-xs'>{sourceMeta(s)}</p>
                    {s.description && <p className='text-muted-foreground mt-1 max-w-2xl text-sm'>{s.description}</p>}
                    <div className='mt-1.5'>
                      <VerificationChip status={s.verification_status} />
                    </div>
                  </div>
                  <div className='flex flex-wrap items-center gap-2'>
                    {(isCsv(s) || s.extraction_status === 'ok') && (
                      <button type='button' className={btnSm} aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>
                        {open === s.id ? 'Hide table' : 'Preview table'}
                      </button>
                    )}
                    <OpenOriginal source={s} />
                    <button type='button' className='text-muted-foreground hover:text-destructive text-xs underline-offset-4 hover:underline' onClick={async () => {
                      if (!(await confirm({ title: 'Remove from this investigation?', body: 'The dataset stays in the repository.', confirmLabel: 'Remove' }))) return
                      await unlinkSource(inv.id, s.id).then(refresh, () => null)
                    }}>
                      Remove
                    </button>
                  </div>
                </div>
                {open === s.id && <Preview source={s} />}
              </li>
            ))}
          </ul>
        )}
      </div>

      <section className='border-border mt-10 border-t pt-4' aria-labelledby='data-notes'>
        <h2 id='data-notes' className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>
          Notes on the data
        </h2>
        <form
          className='mt-3 space-y-2'
          onSubmit={async e => {
            e.preventDefault()
            const ok = await note.run(async () => (await createNote(inv.id, { kind: 'data', body: draft }), true))
            if (ok) {
              setDraft('')
              refresh()
            }
          }}
        >
          <textarea aria-label='New note on the data' className={textarea} rows={3} value={draft} onChange={e => setDraft(e.target.value)} placeholder='Where do these numbers come from? How were they collected? What do they leave out?' />
          <button type='submit' className={btn} disabled={note.pending || !draft.trim()}>
            Add data note
          </button>
          {note.error && <Notice>{note.error}</Notice>}
        </form>
        {data.data && data.data.notes.length > 0 && (
          <ul className='mt-4 divide-y border-y'>
            {data.data.notes.map(n => (
              <li key={n.id} className='py-3 text-sm'>
                <p className='whitespace-pre-line'>{n.body}</p>
                <p className='text-muted-foreground mt-1 flex gap-3 text-[11px]'>
                  {fmtDateTime(n.created_at)}
                  <button type='button' className='hover:text-destructive underline-offset-4 hover:underline' onClick={async () => {
                    if (!(await confirm({ title: 'Delete this note?' }))) return
                    await deleteNote(n.id).then(refresh, () => null)
                  }}>
                    Delete
                  </button>
                  <button type='button' className='hover:text-foreground underline-offset-4 hover:underline' onClick={async () => {
                    const next = window.prompt('Edit the note', n.body)
                    if (next !== null && next.trim()) await updateNote(n.id, { body: next.trim() }).then(refresh, () => null)
                  }}>
                    Edit
                  </button>
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <SourcePicker open={picking} onClose={() => setPicking(false)} only={DATA_TYPES} exclude={(data.data?.rows ?? []).map(r => r.source.id)} title='Add data from the repository' confirmLabel='Add to investigation' onPick={async ids => { await linkSources(inv.id, me.id, ids); refresh() }} />
      <AddSourceDialog open={adding} onClose={() => setAdding(false)} initialTab='file' onAdded={async id => { setAdding(false); await linkSources(inv.id, me.id, [id]); refresh() }} />
    </div>
  )
}

function Preview({ source }: { source: SourceRow }) {
  const [state, setState] = useState<{ rows: string[][]; truncated: boolean } | 'loading' | { error: string }>('loading')
  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        let text: string | null = null
        if (source.file_path && isCsv(source)) text = await downloadText(source.file_path)
        if (!text) {
          const { getSource } = await import('@/lib/research/sources')
          text = (await getSource(source.id))?.extracted_text ?? null
        }
        if (!text) throw new Error('There is no readable table text for this file.')
        const r = parseCsv(text, 100)
        if (live) setState({ rows: r.rows, truncated: r.truncated })
      } catch (e) {
        if (live) setState({ error: errorMessage(e) })
      }
    })()
    return () => {
      live = false
    }
  }, [source])

  if (state === 'loading') return <p className='text-muted-foreground mt-3 text-sm'>Reading the file…</p>
  if ('error' in state) return <div className='mt-3'><Notice tone='info'>{state.error}</Notice></div>
  const [head, ...body] = state.rows
  if (!head) return <p className='text-muted-foreground mt-3 text-sm'>The file has no rows.</p>
  return (
    <div className='mt-3'>
      <div className='max-h-96 overflow-auto rounded-lg border bg-white'>
        <table className='w-full text-left text-xs'>
          <thead className='bg-secondary/60 sticky top-0'>
            <tr>{head.map((h, i) => <th key={i} className='px-3 py-2 font-medium whitespace-nowrap'>{h}</th>)}</tr>
          </thead>
          <tbody className='divide-y'>
            {body.map((r, i) => (
              <tr key={i}>{head.map((_, j) => <td key={j} className='px-3 py-1.5 whitespace-nowrap'>{r[j] ?? ''}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className='text-muted-foreground mt-1.5 text-[11px]'>{state.truncated ? 'Showing the first 100 rows. ' : `${body.length} rows. `}This is a preview, not an analysis.</p>
    </div>
  )
}
