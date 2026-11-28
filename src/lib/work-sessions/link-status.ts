/**
 * The connection state shown to people. Derived from facts only, so it can never claim "live" while nothing
 * is connected.
 *
 *   joining       opening the private session channel for the first time
 *   waiting       in the session, the other person has not arrived
 *   connecting    both here, setting up the direct connection
 *   connected     direct connection is up
 *   reconnecting  it was up and dropped (or the other person's page is reloading); recovering automatically
 *   peer-away     it was up, and the other person has left the page
 *   failed        never connected and the network is refusing direct connections
 */
export type LinkStatus = 'joining' | 'waiting' | 'connecting' | 'connected' | 'reconnecting' | 'peer-away' | 'failed'
export type ChannelState = 'joining' | 'ready' | 'lost'
export type IceState = RTCIceConnectionState | 'none'

export type LinkFacts = { channel: ChannelState; peerPresent: boolean; ice: IceState; everConnected: boolean }

export function deriveStatus({ channel, peerPresent, ice, everConnected }: LinkFacts): LinkStatus {
  if (channel === 'joining' && !everConnected) return 'joining'
  if (ice === 'connected' || ice === 'completed') return peerPresent || everConnected ? 'connected' : 'waiting'
  if (!peerPresent) return everConnected ? 'peer-away' : channel === 'lost' ? 'joining' : 'waiting'
  if (ice === 'failed') return everConnected ? 'reconnecting' : 'failed'
  if (ice === 'disconnected') return 'reconnecting'
  return everConnected || channel === 'lost' ? 'reconnecting' : 'connecting'
}

/** Short, plain wording for each state. */
export const STATUS_LABEL: Record<LinkStatus, string> = {
  joining: 'Opening session…',
  waiting: 'Waiting for the other person',
  connecting: 'Connecting…',
  connected: 'Connected',
  reconnecting: 'Reconnecting…',
  'peer-away': 'The other person has left the page',
  failed: 'Could not connect directly',
}
