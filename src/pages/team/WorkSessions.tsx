import { useEffect, useRef, useState } from 'react'

import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { Empty, PageHeader, Section } from '@/components/team/ui'
import { InlineLoading } from '@/components/ui/loading'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { createSession, joinSession, listSessions, type WorkSession } from '@/lib/work-sessions/api'
import { parseInvite } from '@/lib/work-sessions/invite'

const button =
  'bg-primary text-primary-foreground hover:bg-primary/85 inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium transition-colors disabled:opacity-50'
const field = 'h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function Row({ s }: { s: WorkSession }) {
  const open = s.status !== 'completed'
  return (
    <li>
      <Link to={`/team/work-sessions/${s.id}`} className='hover:bg-muted/60 -mx-3 flex items-center justify-between gap-4 rounded-lg px-3 py-3 transition-colors'>
        <span className='min-w-0'>
          <span className='block truncate font-medium'>{s.title}</span>
          <span className='text-muted-foreground block text-sm'>{when(s.created_at)}</span>
        </span>
        <span className={open ? 'text-sm font-medium' : 'text-muted-foreground text-sm'}>{open ? 'Open' : 'Ended'}</span>
      </Link>
    </li>
  )
}

export default function WorkSessions() {
  useTitle('Work Sessions · SAIRE')
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const sessions = useAsync(listSessions, [])
  const [busy, setBusy] = useState<'start' | 'join' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [title, setTitle] = useState('Work session')
  const [code, setCode] = useState('')
  const auto = useRef(false)

  async function join(input: string) {
    const clean = parseInvite(input)
    if (!clean) return setError('That does not look like an invitation code. It is 10 letters and numbers.')
    setBusy('join')
    setError(null)
    const r = await joinSession(clean)
    if (r.ok) return navigate(`/team/work-sessions/${r.value}`)
    setBusy(null)
    setError(r.error)
  }

  async function start() {
    setBusy('start')
    setError(null)
    const r = await createSession(title)
    if (r.ok) return navigate(`/team/work-sessions/${r.value.id}`)
    setBusy(null)
    setError(r.error)
  }

  // An invitation link (?join=CODE) joins straight away.
  useEffect(() => {
    const link = params.get('join')
    if (!link || auto.current) return
    auto.current = true
    setParams({}, { replace: true })
    void join(link)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const list = sessions.data && sessions.data.ok ? sessions.data.value : []
  const open = list.filter(s => s.status !== 'completed')
  const ended = list.filter(s => s.status === 'completed')

  return (
    <div>
      <PageHeader title='Work Sessions' description='Share a screen with a colleague, point at things and talk it through. Only people you invite can see it.' />

      {error && (
        <p role='alert' className='text-destructive mt-6 text-sm'>
          {error}
        </p>
      )}

      <div className='mt-8 grid gap-8 md:grid-cols-2'>
        <form
          onSubmit={e => {
            e.preventDefault()
            void start()
          }}
          className='rounded-xl border p-5'
        >
          <h2 className='text-sm font-semibold'>Start a session</h2>
          <label className='mt-4 block text-sm'>
            <span className='text-muted-foreground'>Name</span>
            <input className={`${field} mt-1`} value={title} maxLength={200} onChange={e => setTitle(e.target.value)} />
          </label>
          <button type='submit' className={`${button} mt-4`} disabled={busy !== null}>
            {busy === 'start' ? 'Starting…' : 'Start session'}
          </button>
        </form>

        <form
          onSubmit={e => {
            e.preventDefault()
            void join(code)
          }}
          className='rounded-xl border p-5'
        >
          <h2 className='text-sm font-semibold'>Join with a code or link</h2>
          <label className='mt-4 block text-sm'>
            <span className='text-muted-foreground'>Invitation</span>
            <input className={`${field} mt-1 font-mono`} value={code} onChange={e => setCode(e.target.value)} placeholder='A1B2C-3D4E5' autoComplete='off' spellCheck={false} />
          </label>
          <button type='submit' className={`${button} mt-4`} disabled={busy !== null || !code.trim()}>
            {busy === 'join' ? 'Joining…' : 'Join session'}
          </button>
        </form>
      </div>

      <Section title='Open sessions'>
        {sessions.loading ? (
          <InlineLoading label='Loading sessions' />
        ) : sessions.data && !sessions.data.ok ? (
          <p role='alert' className='text-destructive text-sm'>
            {sessions.data.error}
          </p>
        ) : open.length === 0 ? (
          <Empty title='No open sessions'>Start one above, or join with a code from a colleague.</Empty>
        ) : (
          <ul>{open.map(s => <Row key={s.id} s={s} />)}</ul>
        )}
      </Section>

      {ended.length > 0 && (
        <Section title='Earlier sessions'>
          <ul>{ended.map(s => <Row key={s.id} s={s} />)}</ul>
        </Section>
      )}
    </div>
  )
}
