import { useState } from 'react'

import { Link, useNavigate } from 'react-router-dom'
import { MonitorUp, UserPlus } from 'lucide-react'

import { btn, btnSm, Chip, EmptyState, ErrorState, Notice, Select, useAction, useConfirm, useTeam } from '@/components/research/ui'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import { supabase } from '@/lib/research/db'
import { addMember, listMembers, removeMember } from '@/lib/research/investigations'
import { fmtDate } from '@/lib/research/types'
import { listActivity } from '@/lib/research/work'
import { relativeTime } from '@/lib/team/dashboard'
import { useAsync } from '@/lib/use-async'

import { useInv } from '../Investigation'

type Session = { id: string; title: string; status: string; created_at: string }

/** Who is working on this investigation, what has happened, and the Work Sessions held for it. */
export default function TeamTab() {
  const { inv } = useInv()
  const me = useMe()
  const navigate = useNavigate()
  const { people, name } = useTeam()
  const confirm = useConfirm()
  const [adding, setAdding] = useState('')
  const act = useAction()
  const start = useAction()

  const data = useAsync(async () => {
    const [members, activity, sessions] = await Promise.all([
      listMembers(inv.id),
      listActivity({ investigationId: inv.id, limit: 40 }),
      // Work Sessions are private to their participants, so this only lists sessions the signed-in person is in.
      supabase.from('work_sessions').select('id, title, status, created_at').eq('investigation_id', inv.id).order('created_at', { ascending: false }).limit(20),
    ])
    return { members, activity, sessions: sessions.error ? null : ((sessions.data ?? []) as Session[]) }
  }, [inv.id])

  const isLead = data.data?.members.some(m => m.user_id === me.id && m.role === 'lead') ?? false
  const candidates = people.filter(p => !data.data?.members.some(m => m.user_id === p.id))

  async function startSession() {
    const r = await start.run(async () => {
      const { data: d, error } = await supabase.rpc('create_work_session', { p_title: `Work session: ${inv.title}`.slice(0, 200), p_investigation: inv.id })
      if (error || !d) throw new Error('Could not start a Work Session. Please try again.')
      return (d as { id: string }).id
    })
    if (r) navigate(`/team/work-sessions/${r}`)
  }

  if (data.loading && !data.data) return <Loading rows={4} />
  if (data.error || !data.data) return <ErrorState message='The team could not be loaded.' onRetry={data.reload} />

  return (
    <div className='grid max-w-5xl gap-x-12 gap-y-10 lg:grid-cols-2'>
      <section aria-labelledby='members-h'>
        <h2 id='members-h' className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>Members</h2>
        <p className='text-muted-foreground mt-2 text-sm'>Everyone on the SAIRE team can read and work on every investigation. Members are the people responsible for this one. The lead can add and remove members.</p>
        <ul className='mt-3 divide-y border-y'>
          {data.data.members.map(m => (
            <li key={m.user_id} className='flex items-center justify-between gap-3 py-2.5 text-sm'>
              <span>
                {name(m.user_id)} <Chip tone={m.role === 'lead' ? 'dark' : 'plain'}>{m.role === 'lead' ? 'Lead' : 'Member'}</Chip>
              </span>
              <span className='flex items-center gap-3'>
                <span className='text-muted-foreground text-xs'>since {fmtDate(m.added_at)}</span>
                {isLead && m.role !== 'lead' && (
                  <button type='button' className='text-muted-foreground hover:text-destructive text-xs underline-offset-4 hover:underline' onClick={async () => {
                    if (!(await confirm({ title: `Remove ${name(m.user_id)}?`, body: 'They can still read the investigation, but are no longer listed as a member.', confirmLabel: 'Remove' }))) return
                    await act.run(async () => { await removeMember(inv.id, m.user_id); data.reload() })
                  }}>
                    Remove
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
        {isLead && candidates.length > 0 && (
          <div className='mt-3 flex gap-2'>
            <Select aria-label='Add a team member' value={adding} onChange={setAdding} placeholder='Add a team member…' options={candidates.map(p => ({ value: p.id, label: p.display_name || p.username || 'Team member' }))} />
            <button type='button' className={btn} disabled={!adding || act.pending} onClick={async () => { await act.run(async () => { await addMember(inv.id, adding); setAdding(''); data.reload() }) }}>
              <UserPlus className='size-4' aria-hidden='true' /> Add
            </button>
          </div>
        )}
        {act.error && <div className='mt-2'><Notice>{act.error}</Notice></div>}
      </section>

      <section aria-labelledby='sessions-h'>
        <div className='flex items-baseline justify-between gap-3'>
          <h2 id='sessions-h' className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>Work Sessions</h2>
          <button type='button' className={btnSm} onClick={startSession} disabled={start.pending}>
            <MonitorUp className='size-3.5' aria-hidden='true' /> {start.pending ? 'Starting…' : 'Start one for this investigation'}
          </button>
        </div>
        {start.error && <div className='mt-2'><Notice>{start.error}</Notice></div>}
        {data.data.sessions === null ? (
          <p className='text-muted-foreground mt-3 text-sm'>Work Sessions are not set up in the database yet.</p>
        ) : data.data.sessions.length === 0 ? (
          <EmptyState title='No Work Sessions for this investigation yet.'>Hold one to look at material together. Notes you take there can be copied into this investigation’s notes.</EmptyState>
        ) : (
          <ul className='mt-3 divide-y border-y'>
            {data.data.sessions.map(s => (
              <li key={s.id}>
                <Link to={`/team/work-sessions/${s.id}`} className='hover:bg-muted/50 -mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2.5 text-sm'>
                  <span className='truncate'>{s.title}</span>
                  <span className='text-muted-foreground shrink-0 text-xs'>{s.status === 'completed' ? 'Ended' : 'Open'} · {fmtDate(s.created_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className='text-muted-foreground mt-2 text-[11px]'>Work Sessions are private to the people in them, so you only see the ones you took part in.</p>
      </section>

      <section aria-labelledby='activity-h' className='lg:col-span-2'>
        <h2 id='activity-h' className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>Activity</h2>
        {data.data.activity.length === 0 ? (
          <p className='text-muted-foreground mt-3 text-sm'>Changes to this investigation are listed here as they happen.</p>
        ) : (
          <ol className='mt-3 divide-y border-y'>
            {data.data.activity.map(a => (
              <li key={a.id} className='flex items-baseline justify-between gap-4 py-2.5 text-sm'>
                <span><span className='text-muted-foreground'>{name(a.actor_id)} </span>{a.summary}</span>
                <time dateTime={a.created_at} className='text-muted-foreground shrink-0 text-xs'>{relativeTime(a.created_at)}</time>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
