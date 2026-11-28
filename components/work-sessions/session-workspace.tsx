'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useRouter } from 'next/navigation'
import { MonitorUp } from 'lucide-react'

import { createClient } from '@/lib/supabase/client'
import { rowToShape, type AnnotationRow, type Shape } from '@/lib/work-sessions/annotations'
import { captureFrame, type CapturedImage } from '@/lib/work-sessions/capture'
import type { ChannelMessage } from '@/lib/work-sessions/messages'
import {
  CAPTURE_BUCKET, personName, type EventRow, type NoteRow, type Person, type WorkSession
} from '@/lib/work-sessions/types'
import { AnnotationToolbar } from './annotation-toolbar'
import { CaptureDialog } from './capture-dialog'
import { useAnnotations } from './hooks/use-annotations'
import { useScreenShare } from './hooks/use-screen-share'
import { useSessionChannel } from './hooks/use-session-channel'
import { useSessionNotes } from './hooks/use-session-notes'
import { InviteDialog, type Invite } from './invite-dialog'
import { SessionHeader } from './session-header'
import { ActivityPanel, CapturesPanel, NotesPanel, type CaptureView } from './side-panel'
import { Stage } from './stage'
import { btn, Dialog, inputClass } from './ui'

type Props = {
  session: WorkSession
  me: { id: string; name: string }
  people: Person[]
  notes: NoteRow[]
  shapes: Shape[]
  captures: CaptureView[]
  events: EventRow[]
  invite: Invite | null
}

type Tab = 'notes' | 'captures' | 'activity'

export function SessionWorkspace(props: Props) {
  const { session, me } = props
  const router = useRouter()
  const isOwner = session.owner_id === me.id
  const canAnnotate = isOwner || session.allow_partner_annotate
  const canWriteNotes = isOwner || session.allow_partner_notes

  const [people, setPeople] = useState(props.people)
  const [captures, setCaptures] = useState(props.captures)
  const [events, setEvents] = useState(props.events)
  const [invite, setInvite] = useState(props.invite)
  const [tab, setTab] = useState<Tab>('notes')
  const [banner, setBanner] = useState<string | null>(null)
  const [dialog, setDialog] = useState<null | 'invite' | 'end' | 'clear'>(null)
  const [image, setImage] = useState<CapturedImage | null>(null)
  const [summary, setSummary] = useState('')
  const [ending, setEnding] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)

  const names = useMemo(() => new Map(people.map(p => [p.user_id, personName(p)])), [people])
  const name = useCallback((id: string | null | undefined) => (id ? (id === me.id ? 'You' : (names.get(id) ?? 'A participant')) : 'Someone'), [names, me.id])

  const reloadPeople = useCallback(async () => {
    const { data } = await createClient().rpc('session_people', { p_session: session.id })
    if (data) setPeople(data as Person[])
  }, [session.id])

  // When someone appears in presence who is not in our list yet (they just joined), fetch the updated list.
  const knownPeople = useRef(new Set(people.map(p => p.user_id)))
  useEffect(() => {
    knownPeople.current = new Set(people.map(p => p.user_id))
  }, [people])
  const onPresenceChange = useCallback(
    (list: { userId: string }[]) => {
      if (list.some(p => !knownPeople.current.has(p.userId))) void reloadPeople()
    },
    [reloadPeople]
  )

  const channel = useSessionChannel(session.id, me, onPresenceChange)
  const { send, setHandler } = channel

  // ---- events (the activity timeline) --------------------------------------------------------------------------
  const reloadEvents = useCallback(async () => {
    const { data } = await createClient().from('work_session_events').select('*').eq('session_id', session.id).order('created_at', { ascending: false }).limit(200)
    if (data) setEvents(data as EventRow[])
  }, [session.id])

  const logEvent = useCallback(
    async (type: string, meta: Record<string, unknown> = {}) => {
      const { data } = await createClient().from('work_session_events').insert({ session_id: session.id, actor_id: me.id, type, meta }).select().single()
      if (data) setEvents(prev => [data as EventRow, ...prev])
      send({ t: 'event', kind: type })
    },
    [session.id, me.id, send]
  )

  // ---- features ------------------------------------------------------------------------------------------------
  const share = useScreenShare({ meId: me.id, presence: channel.presence, send, update: channel.update, onEvent: logEvent })
  const ann = useAnnotations({
    sessionId: session.id, meId: me.id, meName: me.name, initial: props.shapes, send,
    onError: setBanner, onCleared: () => void logEvent('annotations_cleared')
  })
  const notes = useSessionNotes({ sessionId: session.id, meId: me.id, initial: props.notes, startedAt: session.started_at, createdAt: session.created_at, send })

  // ---- route incoming channel messages -------------------------------------------------------------------------
  const handle = useCallback(
    (m: ChannelMessage) => {
      switch (m.t) {
        case 'rtc': share.handleSignal(m.signal); break
        case 'note:upsert': notes.apply(m.note); break
        case 'capture:new': setCaptures(prev => (prev.some(c => c.id === m.capture.id) ? prev : [{ ...m.capture, url: null }, ...prev])); break
        case 'event': void reloadEvents(); break
        case 'session:ended': router.refresh(); break
        default: ann.apply(m)
      }
    },
    [share, notes, ann, reloadEvents, router]
  )
  useEffect(() => setHandler(handle), [handle, setHandler])

  // ---- keep data in step ---------------------------------------------------------------------------------------
  // After a dropped connection comes back, fetch what we missed.
  const resync = useRef(0)
  useEffect(() => {
    if (channel.reconnects === resync.current) return
    resync.current = channel.reconnects
    void notes.reload()
    void reloadEvents()
    void reloadPeople()
    void createClient().from('work_session_annotations').select('*').eq('session_id', session.id).is('deleted_at', null).order('created_at')
      .then(({ data }) => data && ann.reset((data as AnnotationRow[]).map(rowToShape)))
  }, [channel.reconnects]) // eslint-disable-line react-hooks/exhaustive-deps

  // Signed links for captures we do not have a link for yet (new ones, or ones from someone else).
  const missing = captures.filter(c => !c.url).map(c => c.storage_path).join('|')
  useEffect(() => {
    if (!missing) return
    void createClient().storage.from(CAPTURE_BUCKET).createSignedUrls(missing.split('|'), 3600).then(({ data }) => {
      if (!data) return
      const urls = new Map(data.map(d => [d.path, d.signedUrl]))
      setCaptures(prev => prev.map(c => (c.url ? c : { ...c, url: urls.get(c.storage_path) ?? null })))
    })
  }, [missing])

  // ---- actions -------------------------------------------------------------------------------------------------
  const startCapture = async () => {
    const v = videoRef.current
    if (!v || !share.stream) return
    try {
      setImage(await captureFrame(v, ann.shapes))
    } catch (e) {
      setBanner((e as Error).message)
    }
  }

  const saveCapture = async (img: CapturedImage, title: string): Promise<string | null> => {
    const supabase = createClient()
    const id = crypto.randomUUID()
    const path = `${session.id}/${id}.png`
    const up = await supabase.storage.from(CAPTURE_BUCKET).upload(path, img.blob, { contentType: 'image/png', upsert: false })
    if (up.error) return 'Could not upload the image. It was not saved.'
    const { data, error } = await supabase
      .from('work_session_captures')
      .insert({ id, session_id: session.id, created_by: me.id, title, storage_path: path, width: img.width, height: img.height })
      .select().single()
    if (error || !data) return 'The image uploaded but could not be recorded. Please try again.'
    setCaptures(prev => [{ ...(data as CaptureView), url: null }, ...prev])
    send({ t: 'capture:new', capture: data as CaptureView })
    void logEvent('capture_saved', { title })
    setTab('captures')
    return null
  }

  const endSession = async () => {
    setEnding(true)
    share.stop()
    const { error } = await createClient().rpc('end_work_session', { p_session: session.id, p_summary: summary || null })
    if (error) {
      setEnding(false)
      setBanner('Could not end the session. Please try again.')
      setDialog(null)
      return
    }
    send({ t: 'session:ended' })
    router.refresh()
  }

  const leave = () => {
    share.stop()
    router.push('/team/work-sessions')
  }

  const online = channel.presence.length
  const connected = channel.status === 'connected'
  const empty = (
    <div className="max-w-sm text-center">
      {share.remoteSharer ? (
        <>
          <p className="font-medium">Connecting to {name(share.remoteSharer.userId)}&rsquo;s screen…</p>
          <p className="text-muted-foreground mt-1 text-sm">{share.problem ?? 'This usually takes a few seconds.'}</p>
        </>
      ) : (
        <>
          <MonitorUp className="text-muted-foreground mx-auto size-8" aria-hidden="true" />
          <p className="mt-3 font-medium">{online < 2 ? 'Waiting for someone to join.' : 'Nobody is sharing yet.'}</p>
          <p className="text-muted-foreground mt-1 text-sm">
            {online < 2 && isOwner ? 'Invite a team member with a code or link. ' : ''}
            Share a screen, window or browser tab. Your browser will ask you to choose, and only what you choose is shared.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button type="button" onClick={share.start} disabled={!share.canStart || !connected} className={btn.primary}><MonitorUp className="size-4" />Share screen</button>
            {isOwner && <button type="button" onClick={() => setDialog('invite')} className={btn.outline}>Invite</button>}
          </div>
          {!connected && <p className="text-muted-foreground mt-3 text-xs">Sharing is available once the live connection is ready.</p>}
        </>
      )}
    </div>
  )

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col lg:h-dvh">
      <SessionHeader
        session={session} people={people} presence={channel.presence} meId={me.id} isOwner={isOwner}
        connection={channel.status} sharing={share.sharing} canShare={share.canStart && connected} canCapture={!!share.stream}
        onShare={share.start} onStop={share.stop} onCapture={startCapture}
        onInvite={() => setDialog('invite')} onEnd={() => setDialog('end')} onLeave={leave}
      />

      {channel.status === 'error' && (
        <p role="alert" className="bg-destructive/10 text-destructive px-4 py-2 text-sm">
          The live connection could not be opened{channel.detail ? ` (${channel.detail})` : ''}. Screen sharing and live annotations need it. Reload the page to try again.
        </p>
      )}
      {banner && (
        <p role="alert" className="bg-destructive/10 text-destructive flex items-center justify-between px-4 py-2 text-sm">
          {banner}
          <button type="button" onClick={() => setBanner(null)} className="underline">Dismiss</button>
        </p>
      )}
      {share.error && <p role="alert" className="bg-destructive/10 text-destructive px-4 py-2 text-sm">{share.error}</p>}

      {share.sharing && (
        <div role="status" className="flex items-center justify-between bg-red-600 px-4 py-1.5 text-sm text-white">
          <span className="flex items-center gap-2"><span className="size-2 animate-pulse rounded-full bg-white" aria-hidden="true" />You are sharing your screen. Everyone in this session can see it.</span>
          <button type="button" onClick={share.stop} className="font-medium underline">Stop sharing</button>
        </div>
      )}
      {!share.sharing && share.remoteSharer && (
        <p role="status" className="bg-muted text-muted-foreground px-4 py-1.5 text-sm">
          {name(share.remoteSharer.userId)} is sharing {share.surface?.toLowerCase() ?? 'their screen'}.
          {share.problem && <span className="text-amber-700"> {share.problem}</span>}
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section className="flex min-h-[45dvh] min-w-0 flex-1 flex-col lg:min-h-0" aria-label="Shared screen">
          <AnnotationToolbar ann={ann} enabled={canAnnotate && !!share.stream} onClear={() => setDialog('clear')} />
          <Stage stream={share.stream} videoRef={videoRef} ann={ann} meId={me.id} canAnnotate={canAnnotate} empty={empty} />
        </section>

        <aside className="flex min-h-80 w-full flex-col border-t lg:min-h-0 lg:w-[22rem] lg:border-t-0 lg:border-l" aria-label="Session panel">
          <div role="tablist" aria-label="Session panel" className="flex border-b">
            {([['notes', `Notes (${notes.notes.length})`], ['captures', `Captures (${captures.length})`], ['activity', 'Activity']] as const).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={`-mb-px flex-1 border-b-2 px-3 py-2.5 text-sm transition-colors ${tab === id ? 'border-foreground font-medium' : 'text-muted-foreground hover:text-foreground border-transparent'}`}>
                {label}
              </button>
            ))}
          </div>
          <div role="tabpanel" className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {tab === 'notes' && (
              <NotesPanel notes={notes.notes} status={notes.status} canWrite={canWriteNotes} name={name}
                onAdd={notes.add} onEdit={notes.edit} onBlur={notes.blur} onToggle={notes.toggle} onRemove={notes.remove} />
            )}
            {tab === 'captures' && <div className="min-h-0 flex-1 overflow-y-auto"><CapturesPanel captures={captures} name={name} /></div>}
            {tab === 'activity' && <div className="min-h-0 flex-1 overflow-y-auto"><ActivityPanel events={events} name={name} /></div>}
          </div>
        </aside>
      </div>

      <InviteDialog open={dialog === 'invite'} onClose={() => setDialog(null)} sessionId={session.id} invite={invite} onInvite={setInvite} />

      <Dialog open={dialog === 'clear'} onClose={() => setDialog(null)} title="Clear all annotations?">
        <p className="text-muted-foreground text-sm">This removes every annotation for everyone in the session. You can undo it straight afterwards.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => setDialog(null)} className={btn.outline}>Cancel</button>
          <button type="button" onClick={() => { ann.clearAll(); setDialog(null) }} className={btn.danger}>Clear all</button>
        </div>
      </Dialog>

      <Dialog open={dialog === 'end'} onClose={() => setDialog(null)} title="End this session?">
        <p className="text-muted-foreground text-sm">
          Screen sharing stops for everyone and the session moves to the archive, where its notes, action items and captures stay available. It cannot be reopened.
        </p>
        <label htmlFor="end-summary" className="mt-4 block text-sm font-medium">Summary <span className="text-muted-foreground font-normal">(optional)</span></label>
        <textarea id="end-summary" value={summary} onChange={e => setSummary(e.target.value)} rows={3} maxLength={4000} className={`${inputClass} mt-1.5 py-2`} />
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => setDialog(null)} className={btn.outline}>Keep working</button>
          <button type="button" onClick={endSession} disabled={ending} className={btn.danger}>{ending ? 'Ending…' : 'End session'}</button>
        </div>
      </Dialog>

      {image && (
      <CaptureDialog
        key={`${image.blob.size}-${image.width}`}
        image={image}
        defaultTitle={`Capture ${new Date().toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}`}
        onClose={() => setImage(null)}
        onSave={saveCapture}
      />
      )}
    </div>
  )
}
