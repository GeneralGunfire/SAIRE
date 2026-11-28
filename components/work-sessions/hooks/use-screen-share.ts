'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import type { ChannelMessage, PresenceState } from '@/lib/work-sessions/messages'
import { ScreenSharePeers, type RtcSignal } from '@/lib/work-sessions/rtc'

export type ShareState = 'idle' | 'requesting' | 'sharing' | 'error'

const SURFACES: Record<string, string> = { monitor: 'Entire screen', window: 'A window', browser: 'A browser tab' }

type Args = {
  meId: string
  presence: PresenceState[]
  send: (m: ChannelMessage) => void
  update: (p: Partial<PresenceState>) => void
  onEvent: (type: string, meta?: Record<string, unknown>) => void
}

/**
 * Screen sharing. The ONLY media requested is the screen/window/tab the user picks in the browser's own prompt:
 * video only, `audio: false`, and any audio track is stripped. Camera and microphone are never requested.
 */
export function useScreenShare({ meId, presence, send, update, onEvent }: Args) {
  const [state, setState] = useState<ShareState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [local, setLocal] = useState<MediaStream | null>(null)
  const [remote, setRemote] = useState<MediaStream | null>(null)
  const peersRef = useRef<ScreenSharePeers | null>(null)
  const localRef = useRef<MediaStream | null>(null)
  const knownRef = useRef<Set<string>>(new Set())
  const presenceRef = useRef<PresenceState[]>(presence)
  const onEventRef = useRef(onEvent)

  useEffect(() => {
    presenceRef.current = presence
    onEventRef.current = onEvent
  })

  useEffect(() => {
    const peers = new ScreenSharePeers({
      selfId: meId,
      sendSignal: signal => send({ t: 'rtc', signal }),
      onRemoteStream: stream => setRemote(stream),
      onProblem: setProblem
    })
    peersRef.current = peers
    return () => {
      peers.close()
      peersRef.current = null
      localRef.current?.getTracks().forEach(t => t.stop())
      localRef.current = null
    }
  }, [meId, send])

  const others = presence.filter(p => p.userId !== meId)
  const remoteSharer = others.find(p => p.sharing) ?? null

  // Sharer: offer the stream to anyone who is in the session (including people who arrive later).
  useEffect(() => {
    const peers = peersRef.current
    if (!peers || !localRef.current) return
    for (const p of others) {
      if (!knownRef.current.has(p.userId)) {
        knownRef.current.add(p.userId)
        void peers.offerTo(p.userId)
      }
    }
    for (const id of [...knownRef.current]) if (!others.some(p => p.userId === id)) knownRef.current.delete(id)
  })

  // Viewer: when someone else is sharing, ask them for the stream (and keep asking if it does not arrive).
  const sharerId = remoteSharer?.userId ?? null
  useEffect(() => {
    const peers = peersRef.current
    if (!peers) return
    if (!sharerId) {
      if (peers.isReceiving) peers.closeReceiver()
      return
    }
    if (peers.isReceiving) return
    peers.requestFrom(sharerId)
    const timers = [3000, 7000, 14000].map(ms =>
      setTimeout(() => {
        if (!peersRef.current?.isReceiving) peersRef.current?.requestFrom(sharerId)
      }, ms)
    )
    return () => timers.forEach(clearTimeout)
  }, [sharerId, presence.length])

  const stop = useCallback(() => {
    const stream = localRef.current
    if (!stream) return
    localRef.current = null
    stream.getTracks().forEach(t => t.stop())
    peersRef.current?.setLocalStream(null)
    peersRef.current?.announceStop(presenceRef.current.filter(p => p.userId !== meId).map(p => p.userId))
    knownRef.current.clear()
    setLocal(null)
    setState('idle')
    update({ sharing: false, surface: null })
    onEventRef.current('share_stopped')
  }, [meId, update])

  const start = useCallback(async () => {
    if (localRef.current) return
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setState('error')
      setError('Screen sharing is not supported in this browser.')
      return
    }
    setError(null)
    setState('requesting')
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30, max: 30 } }, audio: false })
      // Defence in depth: never keep an audio track, even if a browser adds one.
      stream.getAudioTracks().forEach(t => {
        t.stop()
        stream.removeTrack(t)
      })
      const track = stream.getVideoTracks()[0]
      if (!track) throw new Error('No screen was selected.')

      const surface = SURFACES[(track.getSettings() as MediaTrackSettings & { displaySurface?: string }).displaySurface ?? ''] ?? 'Your screen'
      localRef.current = stream
      peersRef.current?.setLocalStream(stream)
      knownRef.current.clear()
      setLocal(stream)
      setState('sharing')
      // The browser's own "Stop sharing" control ends the track: keep our state in step with it.
      track.addEventListener('ended', () => stop())
      update({ sharing: true, surface })
      onEventRef.current('share_started', { surface })
    } catch (e) {
      const err = e as Error
      if (err.name === 'NotAllowedError' || err.name === 'AbortError') {
        setState('idle') // the person cancelled the browser prompt: not an error
      } else {
        setState('error')
        setError(err.message || 'Could not start screen sharing.')
      }
    }
  }, [stop, update])

  const handleSignal = useCallback((s: RtcSignal) => void peersRef.current?.handle(s), [])

  return {
    state,
    error,
    problem,
    local,
    remote,
    stream: local ?? remote,
    sharing: state === 'sharing',
    remoteSharer,
    surface: remoteSharer?.surface ?? null,
    // Only one person shares at a time.
    canStart: !remoteSharer && state !== 'requesting',
    start,
    stop,
    handleSignal
  }
}
