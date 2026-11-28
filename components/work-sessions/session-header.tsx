'use client'

import Link from 'next/link'
import { Camera, LogOut, MonitorUp, MonitorX, UserPlus } from 'lucide-react'

import type { PresenceState } from '@/lib/work-sessions/messages'
import type { ChannelStatus } from '@/lib/work-sessions/session-channel'
import { personName, type Person, type WorkSession } from '@/lib/work-sessions/types'
import { btn } from './ui'

const STATUS_TEXT: Record<WorkSession['status'], string> = { waiting: 'Waiting', live: 'Live', completed: 'Completed' }
const CONNECTION: Record<ChannelStatus, { text: string; dot: string }> = {
  connecting: { text: 'Connecting…', dot: 'bg-amber-500' },
  connected: { text: 'Connected', dot: 'bg-green-600' },
  reconnecting: { text: 'Reconnecting…', dot: 'bg-amber-500' },
  error: { text: 'Not connected', dot: 'bg-red-600' }
}

export function SessionHeader({
  session, people, presence, meId, isOwner, connection, sharing, canShare, canCapture,
  onShare, onStop, onCapture, onInvite, onEnd, onLeave
}: {
  session: WorkSession
  people: Person[]
  presence: PresenceState[]
  meId: string
  isOwner: boolean
  connection: ChannelStatus
  sharing: boolean
  canShare: boolean
  canCapture: boolean
  onShare: () => void
  onStop: () => void
  onCapture: () => void
  onInvite: () => void
  onEnd: () => void
  onLeave: () => void
}) {
  const online = new Set(presence.map(p => p.userId))
  const c = CONNECTION[connection]

  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b px-4 py-3">
      <div className="min-w-0">
        <Link href="/team/work-sessions" className="text-muted-foreground hover:text-foreground text-xs">← Work Sessions</Link>
        <div className="flex items-center gap-2">
          <h1 className="truncate text-lg font-bold tracking-tight">{session.title}</h1>
          <span className="text-muted-foreground inline-flex h-5 items-center rounded-full border px-2 text-[11px] font-medium">{STATUS_TEXT[session.status]}</span>
        </div>
      </div>

      <ul className="flex items-center gap-3 text-sm" aria-label="Participants">
        {people.map(p => (
          <li key={p.user_id} className="flex items-center gap-1.5">
            <span className={`size-2 rounded-full ${online.has(p.user_id) ? 'bg-green-600' : 'bg-neutral-300'}`} aria-hidden="true" />
            <span>{personName(p)}{p.user_id === meId ? ' (you)' : ''}</span>
            <span className="sr-only">{online.has(p.user_id) ? 'online' : 'offline'}</span>
          </li>
        ))}
      </ul>

      <span className="text-muted-foreground flex items-center gap-1.5 text-xs" role="status">
        <span className={`size-1.5 rounded-full ${c.dot}`} aria-hidden="true" />
        {c.text}
      </span>

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {sharing ? (
          <button type="button" onClick={onStop} className={btn.danger}><MonitorX className="size-4" />Stop sharing</button>
        ) : (
          <button type="button" onClick={onShare} disabled={!canShare} className={btn.primary}><MonitorUp className="size-4" />Share screen</button>
        )}
        <button type="button" onClick={onCapture} disabled={!canCapture} className={btn.outline}><Camera className="size-4" />Capture</button>
        {isOwner && <button type="button" onClick={onInvite} className={btn.outline}><UserPlus className="size-4" />Invite</button>}
        {isOwner ? (
          <button type="button" onClick={onEnd} className={btn.outline}>End session</button>
        ) : (
          <button type="button" onClick={onLeave} className={btn.outline}><LogOut className="size-4" />Leave</button>
        )}
      </div>
    </header>
  )
}
