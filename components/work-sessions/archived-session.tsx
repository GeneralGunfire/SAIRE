import Link from 'next/link'
import { Clock, Download } from 'lucide-react'

import { Empty, Section } from '@/components/team/ui'
import type { SessionBundle } from '@/lib/work-sessions/queries'
import { formatDuration, formatOffset, personName } from '@/lib/work-sessions/types'

const when = (iso: string) => new Date(iso).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })

const EVENT_TEXT: Record<string, string> = {
  session_created: 'created the session',
  participant_joined: 'joined',
  share_started: 'started sharing their screen',
  share_stopped: 'stopped sharing',
  capture_saved: 'saved a capture',
  annotations_cleared: 'cleared the annotations',
  invite_regenerated: 'created a new invitation',
  session_ended: 'ended the session'
}

/** Read-only view of a completed session. Everything shown is loaded from the database. */
export function ArchivedSession({ bundle, meId }: { bundle: SessionBundle; meId: string }) {
  const { session, people, notes, captures, events } = bundle
  const name = new Map(people.map(p => [p.user_id, personName(p)]))
  const who = (id: string | null) => (id ? (id === meId ? 'You' : (name.get(id) ?? 'A participant')) : 'Someone')
  const tasks = notes.filter(n => n.kind === 'task')
  const plain = notes.filter(n => n.kind === 'note')
  const duration = formatDuration(session.started_at ?? session.created_at, session.ended_at)

  return (
    <div className="px-5 py-8 sm:px-8 lg:px-12 lg:py-12">
      <div className="mx-auto max-w-5xl">
        <Link href="/team/work-sessions/archive" className="text-muted-foreground hover:text-foreground text-sm">← Archive</Link>
        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <h1 className="max-w-2xl text-3xl font-bold tracking-[-0.025em] text-balance sm:text-4xl">{session.title}</h1>
          <span className="text-muted-foreground inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-medium">Completed</span>
        </div>
        {session.description && <p className="text-muted-foreground mt-3 max-w-2xl">{session.description}</p>}

        <dl className="mt-8 grid max-w-2xl grid-cols-[9rem_1fr] gap-y-3 text-sm">
          <dt className="text-muted-foreground">Started</dt>
          <dd>{when(session.started_at ?? session.created_at)}</dd>
          <dt className="text-muted-foreground">Ended</dt>
          <dd>{session.ended_at ? when(session.ended_at) : '—'}</dd>
          <dt className="text-muted-foreground">Duration</dt>
          <dd>{duration ?? '—'}</dd>
          <dt className="text-muted-foreground">Participants</dt>
          <dd>{people.map(p => `${personName(p)}${p.role === 'owner' ? ' (owner)' : ''}`).join(', ')}</dd>
          {session.investigation_id && (
            <>
              <dt className="text-muted-foreground">Investigation</dt>
              <dd><Link href={`/team/investigations/${session.investigation_id}`} className="underline underline-offset-4">Open investigation</Link></dd>
            </>
          )}
        </dl>

        {session.summary && (
          <Section title="Summary"><p className="max-w-2xl leading-relaxed whitespace-pre-line">{session.summary}</p></Section>
        )}

        <Section title={`Action items (${tasks.length})`}>
          {tasks.length === 0 ? <Empty title="No action items.">None were added during this session.</Empty> : (
            <ul className="max-w-2xl divide-y border-y">
              {tasks.map(n => (
                <li key={n.id} className="flex items-start gap-3 py-3 text-sm">
                  <span className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded border text-[10px] ${n.done ? 'bg-primary border-primary text-primary-foreground' : ''}`} aria-hidden="true">{n.done ? '✓' : ''}</span>
                  <span className={n.done ? 'text-muted-foreground line-through' : ''}>
                    {n.body}
                    <span className="sr-only">{n.done ? ' (done)' : ' (not done)'}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={`Notes (${plain.length})`}>
          {plain.length === 0 ? <Empty title="No notes.">None were written during this session.</Empty> : (
            <ul className="max-w-2xl divide-y border-y">
              {plain.map(n => (
                <li key={n.id} className="py-3 text-sm">
                  <p className="leading-relaxed whitespace-pre-line">{n.body}</p>
                  <p className="text-muted-foreground mt-1 flex items-center gap-2 text-xs">
                    {n.at_seconds !== null && <span className="inline-flex items-center gap-1"><Clock className="size-3" />{formatOffset(n.at_seconds)}</span>}
                    {who(n.author_id)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={`Captures (${captures.length})`}>
          {captures.length === 0 ? <Empty title="No captures.">No screenshots were saved during this session.</Empty> : (
            <ul className="grid gap-6 sm:grid-cols-2">
              {captures.map(c => (
                <li key={c.id}>
                  {c.url ? (
                    <a href={c.url} target="_blank" rel="noreferrer" aria-label={`Open ${c.title}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage */}
                      <img src={c.url} alt={c.title} className="bg-muted aspect-video w-full rounded-md border object-cover" />
                    </a>
                  ) : (
                    <div className="bg-muted text-muted-foreground grid aspect-video place-items-center rounded-md border text-sm">Image unavailable</div>
                  )}
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{c.title}</p>
                      <p className="text-muted-foreground text-xs">{who(c.created_by)} · {clock(c.created_at)}</p>
                    </div>
                    {c.downloadUrl && <a href={c.downloadUrl} className="hover:bg-muted inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium"><Download className="size-3.5" />Download</a>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Timeline">
          <ol className="max-w-2xl space-y-2.5">
            {[...events].reverse().map(e => (
              <li key={e.id} className="flex gap-3 text-sm">
                <span className="text-muted-foreground w-12 shrink-0 text-xs tabular-nums">{clock(e.created_at)}</span>
                <span><span className="font-medium">{who(e.actor_id)}</span> {EVENT_TEXT[e.type] ?? e.type.replaceAll('_', ' ')}</span>
              </li>
            ))}
          </ol>
        </Section>
      </div>
    </div>
  )
}
