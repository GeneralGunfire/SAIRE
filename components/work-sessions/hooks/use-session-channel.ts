'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import type { ChannelMessage, PresenceState } from '@/lib/work-sessions/messages'
import { SessionChannel, type ChannelStatus } from '@/lib/work-sessions/session-channel'

type Me = { id: string; name: string }

/** Owns the session's realtime channel for the lifetime of the workspace. */
export function useSessionChannel(sessionId: string, me: Me, onPresenceChange?: (list: PresenceState[]) => void) {
  const [status, setStatus] = useState<ChannelStatus>('connecting')
  const [detail, setDetail] = useState<string | undefined>()
  const [presence, setPresence] = useState<PresenceState[]>([])
  const [reconnects, setReconnects] = useState(0)
  const channelRef = useRef<SessionChannel | null>(null)
  const handlerRef = useRef<(m: ChannelMessage) => void>(() => {})
  const presenceCb = useRef(onPresenceChange)

  useEffect(() => {
    presenceCb.current = onPresenceChange
  })

  useEffect(() => {
    const channel = new SessionChannel({
      sessionId,
      me: { userId: me.id, name: me.name, sharing: false, surface: null, onlineAt: Date.now() },
      onMessage: m => handlerRef.current(m),
      onPresence: list => {
        setPresence(list)
        presenceCb.current?.(list)
      },
      onStatus: (s, d) => {
        setStatus(s)
        setDetail(d)
        if (s === 'connected' && d === 'reconnected') setReconnects(n => n + 1)
      }
    })
    channelRef.current = channel
    void channel.connect()
    return () => {
      void channel.close()
      channelRef.current = null
    }
  }, [sessionId, me.id, me.name])

  const send = useCallback((m: ChannelMessage) => channelRef.current?.send(m), [])
  const update = useCallback((p: Partial<PresenceState>) => channelRef.current?.update(p), [])
  const setHandler = useCallback((fn: (m: ChannelMessage) => void) => {
    handlerRef.current = fn
  }, [])

  return { status, detail, presence, reconnects, send, update, setHandler }
}
