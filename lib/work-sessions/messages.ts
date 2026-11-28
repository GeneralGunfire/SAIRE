import type { Shape, Pt } from './annotations'
import type { NoteRow, CaptureRow } from './types'
import type { RtcSignal } from './rtc'

/** Everything sent over the private session channel. `from` is always set by the sender and shown only as a label;
 *  the database (row-level security) is what actually decides who may write data. */
export type ChannelMessage =
  | { t: 'rtc'; signal: RtcSignal }
  | { t: 'ann:add'; shape: Shape }
  | { t: 'ann:progress'; shape: Shape }
  | { t: 'ann:del'; ids: string[] }
  | { t: 'ann:restore'; shapes: Shape[] }
  | { t: 'cursor'; from: string; name: string; at: Pt | null }
  | { t: 'note:upsert'; note: NoteRow }
  | { t: 'capture:new'; capture: CaptureRow }
  | { t: 'event'; kind: string }
  | { t: 'session:ended' }

export type PresenceState = {
  userId: string
  name: string
  sharing: boolean
  surface: string | null
  onlineAt: number
}
