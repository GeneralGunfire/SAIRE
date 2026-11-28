import type { RealtimeChannel } from '@supabase/supabase-js'

import { createClient } from '@/lib/supabase/client'
import type { ChannelMessage, PresenceState } from './messages'

export type ChannelStatus = 'connecting' | 'connected' | 'reconnecting' | 'error'

type Options = {
  sessionId: string
  me: PresenceState
  onMessage: (m: ChannelMessage) => void
  onPresence: (list: PresenceState[]) => void
  onStatus: (s: ChannelStatus, detail?: string) => void
}

/**
 * The session's realtime channel: a PRIVATE Supabase Realtime channel named `saire:session:<id>`.
 * Access is enforced by a row-level-security policy on realtime.messages, so only participants of an open
 * session can subscribe or publish. Carries presence, screen-share signalling, annotations, cursors and note sync.
 */
export class SessionChannel {
  private channel: RealtimeChannel | null = null
  private me: PresenceState
  private everConnected = false
  private closed = false

  constructor(private o: Options) {
    this.me = o.me
  }

  async connect() {
    const supabase = createClient()
    this.o.onStatus('connecting')

    // Private channels authorise with the signed-in user's token.
    const { data } = await supabase.auth.getSession()
    if (!data.session) {
      this.o.onStatus('error', 'You are signed out.')
      return
    }
    await supabase.realtime.setAuth(data.session.access_token)

    const channel = supabase.channel(`saire:session:${this.o.sessionId}`, {
      config: { private: true, presence: { key: this.me.userId }, broadcast: { self: false, ack: false } }
    })
    this.channel = channel

    channel
      .on('broadcast', { event: 'msg' }, ({ payload }) => this.o.onMessage(payload as ChannelMessage))
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<PresenceState>()
        this.o.onPresence(Object.values(state).map(list => list[list.length - 1]))
      })
      .subscribe(async (status, err) => {
        if (this.closed) return
        if (status === 'SUBSCRIBED') {
          const reconnected = this.everConnected
          this.everConnected = true
          await channel.track(this.me)
          this.o.onStatus('connected', reconnected ? 'reconnected' : undefined)
        } else if (status === 'CHANNEL_ERROR') {
          this.o.onStatus(this.everConnected ? 'reconnecting' : 'error', err?.message)
        } else if (status === 'TIMED_OUT' || status === 'CLOSED') {
          this.o.onStatus('reconnecting')
        }
      })
  }

  send(m: ChannelMessage) {
    void this.channel?.send({ type: 'broadcast', event: 'msg', payload: m })
  }

  /** Update what others see about us (e.g. that we started or stopped sharing). */
  async update(patch: Partial<PresenceState>) {
    this.me = { ...this.me, ...patch }
    await this.channel?.track(this.me)
  }

  async close() {
    this.closed = true
    if (this.channel) {
      await this.channel.untrack().catch(() => {})
      await createClient().removeChannel(this.channel)
      this.channel = null
    }
  }
}
