import { useMemo, useState } from 'react'

import { Link, useSearchParams } from 'react-router-dom'
import { Copy, KeyRound, Plus, UserCheck, UserX } from 'lucide-react'

import { btn, btnGhost, btnSm, Chip, EmptyState, ErrorState, Field, input, Notice, Select, useAction, useConfirm, useTeam } from '@/components/research/ui'
import { Avatar } from '@/components/ui/avatar'
import { Dialog } from '@/components/ui/dialog'
import { Loading } from '@/components/ui/loading'
import { useToast } from '@/components/ui/toast'
import { useMe } from '@/lib/auth/auth'
import { isSetupError } from '@/lib/research/db'
import { listInvestigations } from '@/lib/research/investigations'
import { fmtDate, fmtDateTime } from '@/lib/research/types'
import { listActivity } from '@/lib/research/work'
import { createMember, resetPassword, setActive, setRole, teamMembers } from '@/lib/team/members'
import { ROLES, roleLabel, type TeamRole } from '@/lib/team/roles'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { cn } from '@/lib/utils'
import { checkCreate } from '../../../supabase/functions/_shared/admin'

const TYPE_GROUPS: { value: string; label: string; match: (t: string) => boolean }[] = [
  { value: 'investigation', label: 'Investigations', match: t => /investigation|question|finding/.test(t) },
  { value: 'sources', label: 'Sources', match: t => /source|repository/.test(t) },
  { value: 'data', label: 'Data and analyses', match: t => /dataset|analysis/.test(t) },
  { value: 'notes', label: 'Notes', match: t => /note/.test(t) },
  { value: 'articles', label: 'Articles', match: t => /article/.test(t) },
  { value: 'team', label: 'Team', match: t => /member/.test(t) },
]

/** The people on the team, what each may do, and what everyone has been doing. */
export default function People() {
  useTitle('Team — SAIRE Team')
  const me = useMe()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'activity' ? 'activity' : 'people'
  const isAdmin = me.role === 'admin'

  return (
    <div data-wide>
      <h1 className='text-3xl font-bold tracking-[-0.025em] sm:text-4xl'>Team</h1>
      <p className='text-muted-foreground mt-2 max-w-2xl'>The people who work here, what each of them may do, and what the team has been doing.</p>
      <div className='mt-8 flex items-center gap-1 border-b' role='tablist' aria-label='Team sections'>
        {(['people', 'activity'] as const).map(t => (
          <button key={t} type='button' role='tab' aria-selected={tab === t} onClick={() => setParams(t === 'people' ? {} : { tab: t }, { replace: true })} className={cn('-mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors', tab === t ? 'border-foreground' : 'text-muted-foreground hover:text-foreground border-transparent')}>
            {t === 'people' ? 'People' : 'Activity'}
          </button>
        ))}
      </div>
      <div className='mt-6'>{tab === 'people' ? <PeopleTab isAdmin={isAdmin} meId={me.id} /> : <ActivityTab />}</div>
    </div>
  )
}

/* ------------------------------------------------------------------ people ------------------------------------------------------------------ */

type Creds = { username: string; password: string; name: string; reset: boolean }

function PeopleTab({ isAdmin, meId }: { isAdmin: boolean; meId: string }) {
  const { avatar } = useTeam()
  const confirm = useConfirm()
  const toast = useToast()
  const act = useAction()
  const members = useAsync(teamMembers, [])
  const [adding, setAdding] = useState(false)
  const [creds, setCreds] = useState<Creds | null>(null)
  const list = members.data ?? []

  return (
    <div className='space-y-8'>
      {isAdmin && (
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <p className='text-muted-foreground max-w-xl text-sm'>As an administrator you can add people, change what they may do, reset a forgotten password and switch an account off.</p>
          <button type='button' className={btn} onClick={() => setAdding(true)}><Plus className='size-4' aria-hidden='true' /> Add a team member</button>
        </div>
      )}
      {act.error && <Notice>{act.error}</Notice>}

      {members.loading && !members.data ? <Loading rows={4} /> : members.error ? (
        isSetupError(members.err) ? <Notice tone='info'>The team list is not available until the database is set up.</Notice> : <ErrorState message='The team could not be loaded.' onRetry={members.reload} />
      ) : list.length === 0 ? <EmptyState title='No team members found.' /> : (
        <ul className='divide-y border-y' aria-label='Team members'>
          {list.map(m => (
            <li key={m.id} className={cn('flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4', !m.active && 'opacity-60')}>
              <div className='flex min-w-0 items-center gap-3'>
                <Avatar name={m.display_name || m.username || '?'} id={m.id} size={40} src={avatar(m.id)} />
                <div className='min-w-0'>
                  <p className='truncate font-medium'>{m.display_name || m.username}{m.id === meId && <span className='text-muted-foreground font-normal'> (you)</span>}</p>
                  <p className='text-muted-foreground text-xs'>{m.username ? `@${m.username}` : ''}{m.created_at ? ` · joined ${fmtDate(m.created_at)}` : ''}</p>
                </div>
              </div>
              <div className='flex flex-wrap items-center gap-2'>
                {!m.active && <Chip tone='red'>Account off</Chip>}
                {m.active && m.must_change_password && <Chip tone='amber'>Has not chosen a password yet</Chip>}
                {isAdmin ? (
                  <Select aria-label={`Role of ${m.display_name || m.username}`} className='h-9 w-44' value={m.team_role} onChange={async v => { if (v) await act.run(async () => { await setRole(m.id, v as TeamRole); members.reload() }) }} options={ROLES.map(r => ({ value: r.value, label: r.label }))} />
                ) : <Chip tone={m.team_role === 'admin' ? 'dark' : 'soft'}>{roleLabel(m.team_role)}</Chip>}
                {isAdmin && m.id !== meId && (
                  <>
                    <button type='button' className={btnSm} onClick={async () => {
                      if (!(await confirm({ title: `Reset the password for ${m.display_name || m.username}?`, body: 'Their current password stops working at once. You will be shown a temporary password, once, to give them. They must choose their own when they next sign in.', confirmLabel: 'Reset password' }))) return
                      const r = await act.run(() => resetPassword(m.id))
                      if (r) { setCreds({ username: m.username ?? '', password: r.temporaryPassword, name: m.display_name || m.username || '', reset: true }); members.reload() }
                    }}><KeyRound className='size-3.5' aria-hidden='true' /> Reset password</button>
                    <button type='button' className={btnSm} onClick={async () => {
                      if (m.active && !(await confirm({ title: `Switch off ${m.display_name || m.username}’s account?`, body: 'They are signed out and cannot sign in or see anything. Everything they wrote stays. You can switch the account back on later.', confirmLabel: 'Switch off' }))) return
                      await act.run(async () => { await setActive(m.id, !m.active); members.reload() })
                    }}>{m.active ? <><UserX className='size-3.5' aria-hidden='true' /> Switch off</> : <><UserCheck className='size-3.5' aria-hidden='true' /> Switch on</>}</button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <section aria-label='What each role can do'>
        <h2 className='text-sm font-semibold'>What each role can do</h2>
        <dl className='mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-[10rem_1fr]'>
          {ROLES.map(r => <div key={r.value} className='contents'><dt className='text-sm font-medium'>{r.label}</dt><dd className='text-muted-foreground text-sm'>{r.can}</dd></div>)}
        </dl>
        <p className='text-muted-foreground mt-3 text-xs'>These limits are enforced by the database, not just hidden on screen.</p>
      </section>

      <AddDialog open={adding} onClose={() => setAdding(false)} onCreated={(c, name) => { setAdding(false); setCreds({ ...c, name, reset: false }); members.reload() }} />
      <Dialog open={!!creds} onClose={() => setCreds(null)} title={creds?.reset ? 'Temporary password' : 'Account created'} dismissable={false} footer={<button type='button' className={btn} onClick={() => setCreds(null)}>I have copied it</button>}>
        {creds && (
          <div className='space-y-4'>
            <p className='text-sm'>Give these to <span className='font-medium'>{creds.name}</span>. They will be asked to choose their own password when they sign in.</p>
            <dl className='bg-secondary/40 grid grid-cols-[7rem_1fr] gap-y-2 rounded-lg p-4 text-sm'>
              <dt className='text-muted-foreground'>Username</dt><dd className='font-mono'>{creds.username}</dd>
              <dt className='text-muted-foreground'>Temporary password</dt><dd className='font-mono break-all'>{creds.password}</dd>
            </dl>
            <button type='button' className={btnGhost} onClick={() => { void navigator.clipboard?.writeText(`Username: ${creds.username}\nTemporary password: ${creds.password}`); toast('Copied to the clipboard') }}><Copy className='size-4' aria-hidden='true' /> Copy both</button>
            <Notice tone='info'>This is the only time the password is shown. SAIRE does not keep it. If it is lost, reset the password to make a new one.</Notice>
          </div>
        )}
      </Dialog>
    </div>
  )
}

function AddDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (c: { username: string; password: string }, name: string) => void }) {
  const act = useAction()
  const [f, setF] = useState({ username: '', display_name: '', role: 'researcher' as TeamRole })
  const problem = checkCreate(f)
  const close = () => { setF({ username: '', display_name: '', role: 'researcher' }); act.clear(); onClose() }
  return (
    <Dialog open={open} onClose={close} title='Add a team member' notice={act.error ? <Notice>{act.error}</Notice> : undefined}
      footer={<><button type='button' className={btnGhost} onClick={close}>Cancel</button><button type='button' className={btn} disabled={!!problem || act.pending} onClick={async () => {
        const r = await act.run(() => createMember(f))
        if (r) { const name = f.display_name; setF({ username: '', display_name: '', role: 'researcher' }); onCreated({ username: r.username, password: r.temporaryPassword }, name) }
      }}>{act.pending ? 'Creating…' : 'Create account'}</button></>}>
      <div className='space-y-4'>
        <Field label='Name' htmlFor='m-name'><input id='m-name' className={input} value={f.display_name} onChange={e => setF(s => ({ ...s, display_name: e.target.value }))} /></Field>
        <Field label='Username' hint='What they type to sign in. Lower-case letters, numbers, dots, dashes and underscores.' htmlFor='m-user'><input id='m-user' className={input} autoComplete='off' value={f.username} onChange={e => setF(s => ({ ...s, username: e.target.value.toLowerCase() }))} /></Field>
        <Field label='Role' htmlFor='m-role'><Select id='m-role' value={f.role} onChange={v => v && setF(s => ({ ...s, role: v as TeamRole }))} options={ROLES.map(r => ({ value: r.value, label: r.label }))} /></Field>
        <p className='text-muted-foreground text-xs'>{ROLES.find(r => r.value === f.role)?.can}</p>
        {problem && (f.username || f.display_name) && <p className='text-sm text-blue-800'>{problem}</p>}
        <p className='text-muted-foreground text-xs'>A temporary password is made for you to hand over. There is no email: SAIRE does not send messages.</p>
      </div>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ activity ------------------------------------------------------------------ */

function ActivityTab() {
  const [who, setWho] = useState('')
  const [group, setGroup] = useState('')
  const [inv, setInv] = useState('')
  const feed = useAsync(() => listActivity({ limit: 300 }), [])
  const members = useAsync(teamMembers, [])
  const invs = useAsync(() => listInvestigations({ sort: 'title' }), [])
  const name = (id: string) => { const m = (members.data ?? []).find(x => x.id === id); return m ? m.display_name || m.username || 'Team member' : 'Someone' }
  const invName = (id: string | null) => (id ? (invs.data ?? []).find(i => i.id === id)?.title : null)

  const rows = useMemo(() => (feed.data ?? []).filter(a => (!who || a.actor_id === who) && (!inv || a.investigation_id === inv) && (!group || TYPE_GROUPS.find(g => g.value === group)?.match(a.type))), [feed.data, who, group, inv])
  const days = useMemo(() => {
    const m = new Map<string, typeof rows>()
    for (const r of rows) { const d = new Date(r.created_at).toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' }); m.set(d, [...(m.get(d) ?? []), r]) }
    return [...m.entries()]
  }, [rows])

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap gap-2'>
        <Select aria-label='Person' className='w-48' value={who} onChange={setWho} placeholder='Everyone' options={(members.data ?? []).map(m => ({ value: m.id, label: m.display_name || m.username || 'Team member' }))} />
        <Select aria-label='Kind of activity' className='w-52' value={group} onChange={setGroup} placeholder='All activity' options={TYPE_GROUPS.map(g => ({ value: g.value, label: g.label }))} />
        <Select aria-label='Investigation' className='w-56' value={inv} onChange={setInv} placeholder='Any investigation' options={(invs.data ?? []).map(i => ({ value: i.id, label: i.title.slice(0, 50) }))} />
        {(who || group || inv) && <button type='button' className={btnSm} onClick={() => { setWho(''); setGroup(''); setInv('') }}>Clear filters</button>}
      </div>
      {feed.loading && !feed.data ? <Loading rows={5} /> : feed.error ? <ErrorState message='The activity could not be loaded.' onRetry={feed.reload} /> : rows.length === 0 ? <EmptyState title='No activity to show.'>{(who || group || inv) ? 'Nothing matches those filters.' : 'As people add and change things, it appears here.'}</EmptyState> : (
        <div className='space-y-6'>
          {days.map(([day, list]) => (
            <section key={day} aria-label={day}>
              <h2 className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>{day}</h2>
              <ul className='mt-2 divide-y border-y'>
                {list.map(a => (
                  <li key={a.id} className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 text-sm'>
                    <span><span className='font-medium'>{name(a.actor_id)}</span> <span className='text-muted-foreground'>{a.summary.charAt(0).toLowerCase() + a.summary.slice(1)}</span></span>
                    <span className='text-muted-foreground text-xs'>{a.investigation_id && invName(a.investigation_id) ? <><Link to={`/team/investigations/${a.investigation_id}`} className='hover:underline'>{invName(a.investigation_id)}</Link> · </> : null}{fmtDateTime(a.created_at)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
