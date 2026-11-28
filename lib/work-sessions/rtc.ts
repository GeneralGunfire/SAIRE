// Screen-share transport: one sharer sends a single video track to each viewer over WebRTC (peer to peer).
// Signalling travels over whatever `sendSignal` provides (the private Supabase Realtime channel in the app).
// The only media ever added is the video track of the user's chosen screen/window/tab: no audio, no camera.

export type RtcSignal = {
  kind: 'offer' | 'answer' | 'ice' | 'request' | 'stop'
  from: string
  to: string
  sdp?: RTCSessionDescriptionInit
  candidate?: RTCIceCandidateInit
}

// Public STUN only. Networks that block direct peer connections also need a TURN relay (see docs).
export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }]
}

type Options = {
  selfId: string
  sendSignal: (s: RtcSignal) => void
  onRemoteStream: (stream: MediaStream | null, from: string) => void
  onProblem: (message: string | null) => void
  config?: RTCConfiguration
}

export class ScreenSharePeers {
  private local: MediaStream | null = null
  private senders = new Map<string, RTCPeerConnection>()
  private receiver: RTCPeerConnection | null = null
  private sharerId: string | null = null
  private pendingIce = new Map<string, RTCIceCandidateInit[]>()
  private retry = new Map<string, number>()
  private closed = false

  constructor(private o: Options) {}

  // ---- sharer side ---------------------------------------------------------------------------------------------
  setLocalStream(stream: MediaStream | null) {
    this.local = stream
    if (!stream) {
      this.senders.forEach(pc => pc.close())
      this.senders.clear()
    }
  }

  async offerTo(viewerId: string) {
    const track = this.local?.getVideoTracks()[0]
    if (!this.local || !track || track.readyState !== 'live' || this.closed) return

    this.senders.get(viewerId)?.close()
    const pc = new RTCPeerConnection(this.o.config ?? RTC_CONFIG)
    this.senders.set(viewerId, pc)
    pc.addTrack(track, this.local)

    pc.onicecandidate = e => {
      if (e.candidate) this.o.sendSignal({ kind: 'ice', from: this.o.selfId, to: viewerId, candidate: e.candidate.toJSON() })
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        this.retry.delete(viewerId)
      } else if (pc.connectionState === 'failed' && this.senders.get(viewerId) === pc) {
        // Try once more with a fresh negotiation; the viewer will also ask again.
        const tries = (this.retry.get(viewerId) ?? 0) + 1
        this.retry.set(viewerId, tries)
        if (tries <= 3) setTimeout(() => void this.offerTo(viewerId), 1500)
        else this.o.onProblem('Could not connect the shared screen. The network may block direct connections.')
      }
    }

    try {
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      this.o.sendSignal({ kind: 'offer', from: this.o.selfId, to: viewerId, sdp: pc.localDescription!.toJSON() })
    } catch {
      this.o.onProblem('Could not start the screen connection.')
    }
  }

  /** Tell viewers sharing has stopped. */
  announceStop(viewerIds: string[]) {
    viewerIds.forEach(to => this.o.sendSignal({ kind: 'stop', from: this.o.selfId, to }))
  }

  // ---- viewer side ---------------------------------------------------------------------------------------------
  requestFrom(sharerId: string) {
    this.o.sendSignal({ kind: 'request', from: this.o.selfId, to: sharerId })
  }

  closeReceiver() {
    this.receiver?.close()
    this.receiver = null
    this.sharerId = null
    this.o.onRemoteStream(null, '')
  }

  get isReceiving() {
    return this.receiver !== null
  }

  // ---- both ----------------------------------------------------------------------------------------------------
  async handle(s: RtcSignal) {
    if (s.to !== this.o.selfId || this.closed) return

    if (s.kind === 'request') {
      await this.offerTo(s.from)
      return
    }
    if (s.kind === 'stop') {
      if (this.sharerId === s.from || this.receiver) this.closeReceiver()
      return
    }
    if (s.kind === 'offer' && s.sdp) {
      await this.acceptOffer(s.from, s.sdp)
      return
    }
    if (s.kind === 'answer' && s.sdp) {
      const pc = this.senders.get(s.from)
      if (pc && pc.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription(s.sdp)
        await this.flushIce(s.from, pc)
      }
      return
    }
    if (s.kind === 'ice' && s.candidate) {
      const pc = this.senders.get(s.from) ?? (this.sharerId === s.from ? this.receiver : null)
      if (pc?.remoteDescription) {
        await pc.addIceCandidate(s.candidate).catch(() => {})
      } else {
        const list = this.pendingIce.get(s.from) ?? []
        list.push(s.candidate)
        this.pendingIce.set(s.from, list)
      }
    }
  }

  private async acceptOffer(from: string, sdp: RTCSessionDescriptionInit) {
    this.receiver?.close()
    const pc = new RTCPeerConnection(this.o.config ?? RTC_CONFIG)
    this.receiver = pc
    this.sharerId = from

    pc.ontrack = e => {
      this.o.onRemoteStream(e.streams[0] ?? new MediaStream([e.track]), from)
      this.o.onProblem(null)
    }
    pc.onicecandidate = e => {
      if (e.candidate) this.o.sendSignal({ kind: 'ice', from: this.o.selfId, to: from, candidate: e.candidate.toJSON() })
    }
    pc.onconnectionstatechange = () => {
      if (this.receiver !== pc) return
      if (pc.connectionState === 'connected') this.o.onProblem(null)
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        this.o.onProblem('Connection interrupted. Reconnecting…')
        setTimeout(() => {
          if (this.receiver === pc && pc.connectionState !== 'connected') this.requestFrom(from)
        }, 2000)
      }
    }

    try {
      await pc.setRemoteDescription(sdp)
      await this.flushIce(from, pc)
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      this.o.sendSignal({ kind: 'answer', from: this.o.selfId, to: from, sdp: pc.localDescription!.toJSON() })
    } catch {
      this.o.onProblem('Could not receive the shared screen.')
    }
  }

  private async flushIce(peerId: string, pc: RTCPeerConnection) {
    const list = this.pendingIce.get(peerId) ?? []
    this.pendingIce.delete(peerId)
    for (const c of list) await pc.addIceCandidate(c).catch(() => {})
  }

  close() {
    this.closed = true
    this.senders.forEach(pc => pc.close())
    this.senders.clear()
    this.receiver?.close()
    this.receiver = null
  }
}
