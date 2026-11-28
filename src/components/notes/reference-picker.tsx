import { useEffect, useState } from 'react'

import { Notice, SearchBox } from '@/components/research/ui'
import { Dialog } from '@/components/ui/dialog'
import { listAnalyses, listDatasets } from '@/lib/data/api'
import { listNotes } from '@/lib/notes/api'
import { refKindLabel, type Ref, type RefKind } from '@/lib/notes/doc'
import { errorMessage } from '@/lib/research/db'
import { listSources } from '@/lib/research/sources'
import { listFindings, listQuestions } from '@/lib/research/work'
import { cn } from '@/lib/utils'

type Item = { id: string; label: string; hint: string }

async function load(kind: RefKind, q: string, investigationId: string | null): Promise<Item[]> {
  const term = q.trim().toLowerCase()
  const has = (s: string) => !term || s.toLowerCase().includes(term)
  switch (kind) {
    case 'source': return (await listSources({ q, sort: 'added' })).slice(0, 60).map(s => ({ id: s.id, label: s.title, hint: s.publisher ?? s.source_type }))
    case 'dataset': return (await listDatasets({ q, archived: false })).slice(0, 60).map(d => ({ id: d.id, label: d.title, hint: `${(d.row_count ?? 0).toLocaleString('en-ZA')} rows` }))
    case 'analysis': return (await listAnalyses()).filter(a => has(a.title)).slice(0, 60).map(a => ({ id: a.id, label: a.title, hint: a.config.mode === 'chart' ? 'Chart' : 'Table' }))
    case 'note': return (await listNotes({ q })).slice(0, 60).map(n => ({ id: n.id, label: n.title || n.body.slice(0, 60) || 'Untitled note', hint: 'Note' }))
    case 'finding': return investigationId ? (await listFindings(investigationId)).filter(f => has(f.title)).map(f => ({ id: f.id, label: f.title, hint: f.kind.replace('_', ' ') })) : []
    case 'question': return investigationId ? (await listQuestions(investigationId)).filter(x => has(x.question)).map(x => ({ id: x.id, label: x.question, hint: x.status })) : []
  }
}

const KINDS: RefKind[] = ['source', 'dataset', 'analysis', 'finding', 'question', 'note']

/** Choose something in SAIRE to refer to. Findings and questions are offered when the note belongs to an investigation. */
export function ReferencePicker({ open, onClose, onPick, investigationId, kinds = KINDS }: { open: boolean; onClose: () => void; onPick: (r: Ref) => void; investigationId: string | null; kinds?: RefKind[] }) {
  const [kind, setKind] = useState<RefKind>(kinds[0])
  const [q, setQ] = useState('')
  const [items, setItems] = useState<Item[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let live = true
    setItems(null)
    setError(null)
    load(kind, q, investigationId).then(
      r => live && setItems(r),
      e => live && setError(errorMessage(e)),
    )
    return () => { live = false }
  }, [open, kind, q, investigationId])

  return (
    <Dialog open={open} onClose={onClose} title='Insert a reference' size='lg'>
      <div className='space-y-3'>
        <div className='flex flex-wrap gap-1' role='tablist' aria-label='What to refer to'>
          {kinds.map(k => (
            <button key={k} type='button' role='tab' aria-selected={kind === k} onClick={() => setKind(k)} className={cn('rounded-full border px-3 py-1 text-xs font-medium transition-colors', kind === k ? 'bg-primary text-primary-foreground border-transparent' : 'hover:bg-muted')}>{refKindLabel(k)}s</button>
          ))}
        </div>
        <SearchBox label='Search' value={q} onCommit={setQ} placeholder={`Search ${refKindLabel(kind).toLowerCase()}s`} />
        {error && <Notice>{error}</Notice>}
        {!items && !error ? <p className='text-muted-foreground text-sm'>Loading…</p> : items && items.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            {(kind === 'finding' || kind === 'question') && !investigationId ? `Findings and questions belong to an investigation. Choose an investigation for this ${'note'} first.` : `No ${refKindLabel(kind).toLowerCase()}s found.`}
          </p>
        ) : (
          <ul className='max-h-80 divide-y overflow-auto rounded-lg border'>
            {(items ?? []).map(i => (
              <li key={i.id}>
                <button type='button' className='hover:bg-muted/60 flex w-full items-start justify-between gap-3 px-3 py-2.5 text-left text-sm' onClick={() => { onPick({ kind, id: i.id, label: i.label.slice(0, 120) }); onClose() }}>
                  <span className='min-w-0 flex-1'>{i.label}</span>
                  <span className='text-muted-foreground shrink-0 text-xs'>{i.hint}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  )
}
