import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'

import { Chip } from '@/components/research/ui'
import { notesAbout } from '@/lib/notes/api'
import type { RefKind } from '@/lib/notes/doc'
import { fmtDate, noteKindLabel } from '@/lib/research/types'
import { useAsync } from '@/lib/use-async'

/** Notes that are linked to a source, dataset or analysis, with a shortcut to write a new one about it. */
export function NotesAbout({ kind, id, label, investigationId, heading = 'Notes about this' }: { kind: RefKind; id: string; label: string; investigationId?: string | null; heading?: string }) {
  const notes = useAsync(() => notesAbout(kind, id), [kind, id])
  const href = `/team/analysis/new?link=${kind}:${id}:${encodeURIComponent(label.slice(0, 120))}${investigationId ? `&investigation=${investigationId}` : ''}`
  return (
    <section aria-label={heading}>
      <h2 className='text-sm font-semibold'>{heading}</h2>
      {notes.error ? <p className='text-muted-foreground mt-2 text-sm'>Notes could not be loaded.</p> : (notes.data ?? []).length === 0 ? <p className='text-muted-foreground mt-2 text-sm'>{notes.loading ? 'Loading…' : 'No notes yet.'}</p> : (
        <ul className='mt-2 space-y-2'>
          {(notes.data ?? []).map(n => (
            <li key={n.id} className='text-sm'>
              <Link to={`/team/analysis/${n.id}`} className='hover:underline'>{n.title || n.body.slice(0, 60) || 'Untitled note'}</Link>
              <span className='text-muted-foreground ml-2 text-xs'><Chip tone='soft'>{noteKindLabel(n.kind)}</Chip> {fmtDate(n.updated_at)}</span>
            </li>
          ))}
        </ul>
      )}
      <Link to={href} className='mt-2 inline-flex items-center gap-1 text-xs underline underline-offset-4'><Plus className='size-3.5' aria-hidden='true' /> Write a note about this</Link>
    </section>
  )
}
