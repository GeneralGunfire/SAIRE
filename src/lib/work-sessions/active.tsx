import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

import { useMe } from '@/lib/auth/auth'

import { InkBoard, type Tool } from './ink'
import { PeerLink, type ShareResult, type Snapshot } from './peer'

/**
 * Holds the one live session for the whole team workspace, not for a single page. That is what lets a screen
 * share carry on while you move around the app: the connection and the capture belong to this provider, and
 * pages only look at it. It ends when you press Leave or End, when the session is ended, or when the browser
 * tab is closed or reloaded (a tab's screen capture cannot outlive the tab).
 */

const IDLE: Snapshot = { status: 'joining', peer: null, remote: null, local: null, localSurface: null, sharing: false, dataOpen: false, error: null }

type Active = {
  session: { id: string; title: string } | null
  snap: Snapshot
  board: InkBoard | null
  join: (s: { id: string; title: string }) => void
  leave: () => void
  share: (mode?: 'tab' | 'other') => Promise<ShareResult | undefined>
  stopSharing: () => void
  /** Annotation panel: on or off, the chosen tool, and whether drawings are kept. Lives here so it follows you between pages. */
  annotating: boolean
  setAnnotating: (on: boolean) => void
  tool: Tool
  setTool: (t: Tool) => void
  keep: boolean
  setKeep: (k: boolean) => void
}

const Ctx = createContext<Active | null>(null)

export function ActiveSessionProvider({ children }: { children: React.ReactNode }) {
  const me = useMe()
  const name = me.display_name ?? me.username ?? 'Team member'
  const [session, setSession] = useState<Active['session']>(null)
  const [snap, setSnap] = useState<Snapshot>(IDLE)
  const [board, setBoard] = useState<InkBoard | null>(null)
  const [annotating, setAnnotating] = useState(false)
  const [tool, setTool] = useState<Tool>('point')
  const [keep, setKeep] = useState(false)
  const link = useRef<PeerLink | null>(null)
  const currentId = useRef<string | null>(null)
  const wasOpen = useRef(false)

  const leave = useCallback(() => {
    link.current?.stop()
    link.current = null
    currentId.current = null
    wasOpen.current = false
    setBoard(b => {
      b?.dispose()
      return null
    })
    setSession(null)
    setSnap(IDLE)
    setAnnotating(false)
    setTool('point')
  }, [])

  const join = useCallback(
    (s: { id: string; title: string }) => {
      if (currentId.current === s.id && link.current) return
      leave()
      currentId.current = s.id
      const b = new InkBoard(me.id, (m, lossy) => link.current?.sendData(m, lossy))
      const l = new PeerLink(s.id, { id: me.id, name }, next => {
        b.sharerId = next.sharing ? me.id : next.peer?.sharing ? next.peer.id : null
        b.otherId = next.peer?.id ?? null
        if (next.peer) b.names.set(next.peer.id, next.peer.name)
        b.names.set(me.id, name)
        // Sharing this tab: my drawings sit on my own page, so they are already part of the video.
        b.setBaked(next.sharing && next.localSurface === 'browser')
        if (next.dataOpen && !wasOpen.current) b.announce() // tell a newly connected partner the drawing rules
        wasOpen.current = next.dataOpen
        setSnap(next)
      })
      l.setDataHandler((from, msg) => from && b.receive(from, msg))
      link.current = l
      setBoard(b)
      setSession(s)
      l.start()
    },
    [leave, me.id, name],
  )

  // A tab's capture dies with the tab, so warn before a reload or close while sharing.
  useEffect(() => {
    if (!snap.sharing) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [snap.sharing])

  useEffect(() => () => leave(), [leave])

  const value = useMemo<Active>(
    () => ({
      session,
      snap,
      board,
      join,
      leave,
      share: async (mode = 'tab') => link.current?.shareScreen(mode),
      stopSharing: () => link.current?.stopSharing(),
      annotating,
      setAnnotating,
      tool,
      setTool,
      keep,
      setKeep,
    }),
    [session, snap, board, join, leave, annotating, tool, keep],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useActiveSession() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useActiveSession must be used inside <ActiveSessionProvider>')
  return v
}
