import { useMemo, useState } from 'react'

import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'

import { AiBadge, btn, Chip, EmptyState, ErrorState, input, Select, TagList, useTeam } from '@/components/research/ui'
import { Loading } from '@/components/ui/loading'
import { listNotes, patchNote } from '@/lib/notes/api'
import { fmtDateTime, NOTE_KINDS, noteKindLabel } from '@/lib/research/types'
import { useAsync } from '@/lib/use-async'
import { cn } from '@/lib/utils'

import { useInv } from '../Investigation'

/** The investigation's notes. They are the same notes as in Analysis & Notes, filtered to this investigation. */
export default function Notes() {
  const { inv, reloadCounts } = useInv()
  const { name } = useTeam()
  const navigate = useNavigate()
  const [kind, setKind] = useState('')
  const [q, setQ] = useState('')

  const data = useAsync(() => listNotes({ investigationId: inv.id, sort: 'updated' }), [inv.id])
  // the Data tab owns data notes
  const all = (data.data ?? []).filter(n => n.kind !== 'data')
  const shown = useMemo(() => all.filter(n => (!kind || n.kind === kind) && (!q.trim() || `${n.title ?? ''} ${n.body}`.toLowerCase().includes(q.trim().toLowerCase()))), [all, kind, q])
  const followUps = all.filter(n => n.kind === 'follow_up' && !n.done).length
  const newHref = `/team/analysis/new?investigation=${inv.id}`

  return (
    <div className='max-w-4xl'>
      <div className='flex flex-wrap items-start justify-between gap-4'>
        <p className='text-muted-foreground max-w-2xl text-sm'>Your own analysis: observations, hypotheses, leads, contradictions and follow-ups. Notes are kept apart from source material and from verified findings, so opinion never reads as evidence. Each opens in the full editor, where you can link it to sources, data and analyses.</p>
        <button type='button' className={btn} onClick={() => navigate(newHref)}>
          <Plus className='size-4' aria-hidden='true' /> Add note
        </button>
      </div>

      <div className='mt-6 flex flex-wrap gap-2'>
        <input aria-label='Search notes' className={cn(input, 'min-w-0 flex-1 sm:max-w-xs')} value={q} onChange={e => setQ(e.target.value)} placeholder='Search notes' />
        <Select aria-label='Kind of note' className='w-56' value={kind} onChange={setKind} placeholder='All kinds' options={NOTE_KINDS.filter(k => k.value !== 'data')} />
        {followUps > 0 && <span className='text-muted-foreground self-center text-xs'>{followUps} follow-up{followUps === 1 ? '' : 's'} still open</span>}
      </div>

      <div className='mt-4'>
        {data.loading && !data.data ? <Loading rows={4} /> : data.error || !data.data ? <ErrorState message='The notes could not be loaded.' onRetry={data.reload} /> : shown.length === 0 ? (
          all.length === 0 ? <EmptyState title='No notes yet.'>Capture a thought, a hypothesis or a lead as soon as you have it. You can organise it later.</EmptyState> : <EmptyState title='No notes match.' />
        ) : (
          <ul className='divide-y border-y'>
            {shown.map(n => (
              <li key={n.id} className='py-4'>
                <div className='flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5'>
                  <div className='min-w-0 flex-1'>
                    <div className='mb-1 flex flex-wrap items-center gap-1.5'>
                      <Chip tone='soft'>{noteKindLabel(n.kind)}</Chip>
                      {n.origin === 'ai_suggested' && !n.reviewed && <AiBadge />}
                      {n.kind === 'follow_up' && (
                        <label className='flex items-center gap-1.5 text-xs'>
                          <input type='checkbox' className='accent-[#2a2926]' checked={n.done} onChange={async e => { await patchNote(n.id, { done: e.target.checked }); data.reload(); reloadCounts() }} /> Done
                        </label>
                      )}
                    </div>
                    <Link to={`/team/analysis/${n.id}`} className={cn('font-medium hover:underline', n.done && 'line-through opacity-60')}>{n.title || n.body.slice(0, 80) || 'Untitled note'}</Link>
                    {n.title && n.body && <p className='text-muted-foreground mt-1 line-clamp-2 max-w-2xl text-sm'>{n.body}</p>}
                    <p className='text-muted-foreground mt-1.5 text-[11px]'>{name(n.created_by)} · {fmtDateTime(n.updated_at)}</p>
                  </div>
                  <TagList tags={n.tags ?? []} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
