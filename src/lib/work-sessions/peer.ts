import type { RealtimeChannel } from '@supabase/supabase-js'

import { supabase } from '@/lib/supabase'

import { deriveStatus, type ChannelState, type IceState, type LinkStatus } from './link-status'

/**
 * One direct (peer-to-peer) connection between the two people in a session.
 *
 *  - Signalling travels over the session's private Supabase Realtime channel `saire:session:<id>`, which the
 *    database only lets participants of an open session use (see 003). It carries a handful of small messages
 *    per connection. Video never touches Supabase.
 *  - "Perfect negotiation" (polite / impolite peer) handles both sides changing things at once.
 *  - Recovery: ICE restart on failure, a delayed restart on disconnect, a restart when the network comes back or
 *    the signalling channel reconnects, and a fresh connection when the other person reloads their page.
 *  - Screen sharing asks only for the display. No camera, no microphone, no audio, no recording.
 */

/** Sharp text beats frame rate for this use. These are starting points; measure before changing them. */
export const SCREEN_QUALITY = { maxBitrate: 6_000_000, maxFramerate: 15 } as const

const DEFAULT_ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }]

/** STUN only by default. Set VITE_ICE_SERVERS (a JSON array of RTCIceServer) to add a TURN relay later. */
export function iceServers(): RTCIceServer[] {
  const raw = import.meta.env.VITE_ICE_SERVERS as string | undefined
  if (!raw) return DEFAULT_ICE
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) && parsed.length ? (parsed as RTCIceServer[]) : DEFAULT_ICE
  } catch {
    return DEFAULT_ICE
  }
}

export type Peer = { id: string; name: string; sharing: boolean }
export type Snapshot = {
  status: LinkStatus
  peer: Peer | null
  /** The other person's screen, once their video has arrived. */
  remote: MediaStream | null
  /** True while I am sharing my screen. */
  sharing: boolean
  /** My own shared screen, for an optional preview. */
  local: MediaStream | null
  /** 'monitor' | 'window' | 'browser' as reported by the browser, when known. */
  localSurface: string | null
  /** The pointer and drawing channels are open. */
  dataOpen: boolean
  /** Set when the session channel itself cannot be opened. */
  error: string | null
}

type Meta = { id: string; inst: string; name: string; sharing: boolean }
type Signal = { from: string; inst: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }
type Other = { id: string; inst: string; name: string; sharing: boolean }

export type ShareResult = { ok: true } | { ok: false; reason: 'cancelled' | 'unsupported' | 'blocked' }

export class PeerLink {
  private readonly inst = crypto.randomUUID()
  private ch: RealtimeChannel | null = null
  private pc: RTCPeerConnection | null = null
  private other: Other | null = null
  private retired = new Set<string>()

  private channel: ChannelState = 'joining'
  private ice: IceState = 'none'
  private everConnected = false
  private everSubscribed = false
  private error: string | null = null

  private makingOffer = false
  private ignoreOffer = false
  private remote: MediaStream | null = null

  private local: MediaStream | null = null
  private sender: RTCRtpSender | null = null
  private stopped = false
  private ptrCh: RTCDataChannel | null = null
  private inkCh: RTCDataChannel | null = null
  private onData: (from: string, msg: unknown) => void = () => undefined
  private timers = new Set<ReturnType<typeof setTimeout>>()

  constructor(
    private readonly sessionId: string,
    private readonly me: { id: string; name: string },
    private readonly onChange: (s: Snapshot) => void,
    private readonly servers: RTCIceServer[] = iceServers(),
  ) {}

  // ------------------------------------------------------------------ lifecycle

  start() {
    this.stopped = false
    const ch = supabase.channel(`saire:session:${this.sessionId}`, {
      config: { private: true, broadcast: { self: false }, presence: { key: this.me.id } },
    })
    this.ch = ch
    ch.on('broadcast', { event: 'signal' }, ({ payload }) => void this.onSignal(payload as Signal))
    ch.on('presence', { event: 'sync' }, () => this.onPresence())
    ch.subscribe(status => {
      if (this.stopped || this.ch !== ch) return
      if (status === 'SUBSCRIBED') {
        this.channel = 'ready'
        this.everSubscribed = true
        this.error = null
        void ch.track(this.meta())
        this.recover()
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        this.channel = this.everSubscribed ? 'lost' : 'joining'
        if (!this.everSubscribed) this.error = 'Could not open the session channel. Check that you are a member of this session.'
      }
      this.emit()
    })
    window.addEventListener('online', this.recover)
    this.emit()
  }

  stop() {
    this.stopped = true
    window.removeEventListener('online', this.recover)
    this.timers.forEach(clearTimeout)
    this.timers.clear()
    this.releaseScreen()
    this.closePc()
    if (this.ch) void supabase.removeChannel(this.ch)
    this.ch = null
  }

  // ------------------------------------------------------------------ sharing

  /**
   * 'tab'   share this SAIRE tab. Chrome offers it first. Drawing then appears on the sharer's real pages and in the video.
   * 'other' pick any other window or screen (this tab is left out of the list).
   */
  async shareScreen(mode: 'tab' | 'other' = 'tab'): Promise<ShareResult> {
    if (this.local) return { ok: true }
    if (!navigator.mediaDevices?.getDisplayMedia) return { ok: false, reason: 'unsupported' }
    let stream: MediaStream
    try {
      // The display only. audio:false and no camera/microphone call anywhere. The extra options are Chrome's.
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: SCREEN_QUALITY.maxFramerate, max: 30 } },
        audio: false,
        ...(mode === 'tab'
          ? { preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude' }
          : { selfBrowserSurface: 'exclude', surfaceSwitching: 'include', monitorTypeSurfaces: 'include' }),
      } as unknown as DisplayMediaStreamOptions)
    } catch (e) {
      const name = (e as DOMException)?.name
      return { ok: false, reason: name === 'NotAllowedError' || name === 'AbortError' ? 'cancelled' : 'blocked' }
    }
    const track = stream.getVideoTracks()[0]
    if (!track) return { ok: false, reason: 'blocked' }
    track.contentHint = 'detail' // text and fine lines, not motion
    // The browser's own "Stop sharing" button ends the track; follow it.
    track.addEventListener('ended', () => this.stopSharing())
    this.local = stream
    if (this.pc) this.attach(this.pc)
    this.publishMeta()
    this.emit()
    return { ok: true }
  }

  stopSharing() {
    if (!this.local) return
    this.releaseScreen()
    this.publishMeta()
    this.emit()
  }

  private releaseScreen() {
    this.local?.getTracks().forEach(t => t.stop())
    if (this.pc && this.sender) {
      try {
        this.pc.removeTrack(this.sender)
      } catch {
        /* connection already closed */
      }
    }
    this.sender = null
    this.local = null
  }

  private attach(pc: RTCPeerConnection) {
    const track = this.local?.getVideoTracks()[0]
    if (!track || !this.local) return
    this.sender = pc.addTrack(track, this.local)
    void this.tune()
  }

  /** Ask the encoder to keep the picture sharp: hold resolution, spend bits on it, cap the frame rate. */
  private async tune() {
    const sender = this.sender
    if (!sender) return
    try {
      const p = sender.getParameters()
      if (!p.encodings || p.encodings.length === 0) p.encodings = [{}]
      p.encodings[0].maxBitrate = SCREEN_QUALITY.maxBitrate
      p.encodings[0].maxFramerate = SCREEN_QUALITY.maxFramerate
      p.encodings[0].scaleResolutionDownBy = 1
      Object.assign(p, { degradationPreference: 'maintain-resolution' })
      await sender.setParameters(p)
    } catch {
      /* some browsers refuse before negotiation finishes; tuned again once connected */
    }
  }

  // ------------------------------------------------------------------ presence

  private meta(): Meta {
    return { id: this.me.id, inst: this.inst, name: this.me.name, sharing: this.local !== null }
  }

  private publishMeta() {
    if (this.ch && this.channel === 'ready') void this.ch.track(this.meta())
  }

  private onPresence() {
    if (!this.ch) return
    const state = this.ch.presenceState<Meta>()
    let found: Other | null = null
    for (const [key, metas] of Object.entries(state)) {
      if (key === this.me.id || metas.length === 0) continue
      const m = metas[metas.length - 1]
      found = { id: m.id ?? key, inst: m.inst, name: m.name || 'Team member', sharing: !!m.sharing }
    }
    if (found && this.retired.has(found.inst)) found = null
    if (found && this.pc && this.other && this.other.inst !== found.inst) this.replacePc(found.inst)
    this.other = found
    if (found && !this.pc) this.openPc(found.inst)
    this.emit()
  }

  // ------------------------------------------------------------------ connection

  private polite(): boolean {
    return !!this.other && this.me.id < this.other.id
  }

  private openPc(inst: string) {
    // iceCandidatePoolSize gathers candidates before they are needed.
    const pc = new RTCPeerConnection({ iceServers: this.servers, bundlePolicy: 'max-bundle', iceCandidatePoolSize: 4 })
    this.pc = pc

    // Two data channels, agreed in advance (negotiated), so the connection is established the moment both people
    // are in the room, long before anyone shares. Sharing then only adds a video track to a warm link.
    // 'ptr' is lossy and unordered (cursor positions); 'ink' is reliable (drawings, settings).
    const fromId = () => this.other?.id ?? ''
    const wire = (ch: RTCDataChannel) => {
      ch.onopen = ch.onclose = () => this.pc === pc && this.emit()
      ch.onmessage = e => {
        if (this.pc !== pc || typeof e.data !== 'string' || e.data.length > 20_000) return
        try {
          this.onData(fromId(), JSON.parse(e.data))
        } catch {
          /* not ours */
        }
      }
      return ch
    }
    this.ptrCh = wire(pc.createDataChannel('ptr', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 }))
    this.inkCh = wire(pc.createDataChannel('ink', { negotiated: true, id: 1 }))
    this.makingOffer = false
    this.ignoreOffer = false
    this.ice = 'none'
    this.remote = null
    if (this.other) this.other = { ...this.other, inst }

    pc.ontrack = ({ streams, track }) => {
      if (this.pc !== pc) return
      this.remote = streams[0] ?? new MediaStream([track])
      this.emit()
    }
    pc.onicecandidate = ({ candidate }) => {
      if (this.pc === pc && candidate) this.send({ candidate: candidate.toJSON() })
    }
    pc.onnegotiationneeded = async () => {
      if (this.pc !== pc) return
      try {
        this.makingOffer = true
        await pc.setLocalDescription()
        if (this.pc === pc && pc.localDescription) this.send({ description: pc.localDescription.toJSON() })
      } catch {
        /* a collision; the other side's offer will win */
      } finally {
        this.makingOffer = false
      }
    }
    pc.oniceconnectionstatechange = () => {
      if (this.pc !== pc) return
      this.ice = pc.iceConnectionState
      if (this.ice === 'connected' || this.ice === 'completed') {
        this.everConnected = true
        void this.tune()
      } else if (this.ice === 'failed') {
        this.later(2000, () => this.restart(pc))
      } else if (this.ice === 'disconnected') {
        this.later(3000, () => this.ice === 'disconnected' && this.restart(pc))
      }
      this.emit()
    }

    if (this.local) this.attach(pc)
  }

  private closePc() {
    if (this.pc) {
      this.pc.onicecandidate = this.pc.onnegotiationneeded = this.pc.oniceconnectionstatechange = this.pc.ontrack = null
      this.pc.close()
    }
    this.pc = null
    this.ptrCh = this.inkCh = null
    this.sender = null
    this.remote = null
    this.ice = 'none'
  }

  /** Receives pointer and drawing messages from the other person. */
  setDataHandler(fn: (from: string, msg: unknown) => void) {
    this.onData = fn
  }

  /** Sends a small JSON message to the other person. `lossy` is for things that go stale (cursor positions). */
  sendData(msg: unknown, lossy: boolean) {
    const ch = lossy ? this.ptrCh : this.inkCh
    if (ch?.readyState !== 'open') return
    try {
      ch.send(JSON.stringify(msg))
    } catch {
      /* channel closing */
    }
  }

  /** The other person reloaded: their old connection is gone, so start a new one. */
  private replacePc(inst: string) {
    if (this.other) this.retired.add(this.other.inst)
    this.closePc()
    this.openPc(inst)
  }

  private restart(pc: RTCPeerConnection) {
    if (this.stopped || this.pc !== pc || pc.connectionState === 'closed') return
    if (this.ice === 'connected' || this.ice === 'completed') return
    pc.restartIce()
  }

  /** Called when the signalling channel reconnects or the browser comes back online. */
  private recover = () => {
    if (this.pc && this.ice !== 'connected' && this.ice !== 'completed' && this.ice !== 'none') this.restart(this.pc)
  }

  private later(ms: number, fn: () => void) {
    const t = setTimeout(() => {
      this.timers.delete(t)
      if (!this.stopped) fn()
    }, ms)
    this.timers.add(t)
  }

  // ------------------------------------------------------------------ signalling

  private send(msg: { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }) {
    if (!this.ch) return
    const payload: Signal = { from: this.me.id, inst: this.inst, ...msg }
    void this.ch.send({ type: 'broadcast', event: 'signal', payload }).catch(() => undefined)
  }

  private async onSignal(s: Signal) {
    if (this.stopped || !s || s.from === this.me.id || this.retired.has(s.inst)) return
    // A message can arrive before presence does. Adopt the sender then.
    if (!this.other || this.other.id !== s.from) this.other = { id: s.from, inst: s.inst, name: 'Team member', sharing: false }
    if (this.pc && this.other.inst !== s.inst) {
      if (!s.description || s.description.type !== 'offer') return // stale message from an old page
      this.replacePc(s.inst)
      this.other = { ...this.other, inst: s.inst }
    }
    if (!this.pc) this.openPc(s.inst)
    const pc = this.pc
    if (!pc) return
    try {
      if (s.description) {
        const collision = s.description.type === 'offer' && (this.makingOffer || pc.signalingState !== 'stable')
        this.ignoreOffer = !this.polite() && collision
        if (this.ignoreOffer) return
        await pc.setRemoteDescription(s.description)
        if (s.description.type === 'offer') {
          await pc.setLocalDescription()
          if (this.pc === pc && pc.localDescription) this.send({ description: pc.localDescription.toJSON() })
        }
      } else if (s.candidate) {
        try {
          await pc.addIceCandidate(s.candidate)
        } catch (e) {
          if (!this.ignoreOffer) throw e
        }
      }
    } catch {
      /* a bad or late message; ICE restart recovers anything that matters */
    }
    this.emit()
  }

  // ------------------------------------------------------------------ output

  private last: Snapshot | null = null

  /** Tell the page, but only when something it shows has actually changed (signalling chatter changes nothing). */
  private emit() {
    if (this.stopped) return
    const peer = this.other ? { id: this.other.id, name: this.other.name, sharing: this.other.sharing } : null
    const next: Snapshot = {
      status: deriveStatus({ channel: this.channel, peerPresent: !!this.other, ice: this.ice, everConnected: this.everConnected }),
      peer,
      remote: this.remote,
      sharing: this.local !== null,
      local: this.local,
      localSurface: this.local?.getVideoTracks()[0]?.getSettings().displaySurface ?? null,
      dataOpen: this.inkCh?.readyState === 'open',
      error: this.error,
    }
    const p = this.last
    if (
      p &&
      p.status === next.status &&
      p.remote === next.remote &&
      p.sharing === next.sharing &&
      p.local === next.local &&
      p.localSurface === next.localSurface &&
      p.dataOpen === next.dataOpen &&
      p.error === next.error &&
      p.peer?.id === next.peer?.id &&
      p.peer?.name === next.peer?.name &&
      p.peer?.sharing === next.peer?.sharing
    ) {
      return
    }
    this.last = next
    this.onChange(next)
  }
}
