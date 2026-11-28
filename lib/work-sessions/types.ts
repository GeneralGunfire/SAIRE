export type SessionStatus = 'waiting' | 'live' | 'completed'

export type WorkSession = {
  id: string
  owner_id: string
  investigation_id: string | null
  title: string
  description: string | null
  status: SessionStatus
  max_participants: number
  allow_partner_annotate: boolean
  allow_partner_notes: boolean
  created_at: string
  started_at: string | null
  ended_at: string | null
  summary: string | null
}

export type Person = {
  user_id: string
  role: 'owner' | 'participant'
  display_name: string | null
  username: string | null
  joined_at: string
  left_at: string | null
}

export type NoteRow = {
  id: string
  session_id: string
  author_id: string
  kind: 'note' | 'task'
  body: string
  done: boolean
  at_seconds: number | null
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export type CaptureRow = {
  id: string
  session_id: string
  created_by: string
  title: string
  storage_path: string
  width: number
  height: number
  created_at: string
}

export type EventRow = {
  id: number
  session_id: string
  actor_id: string | null
  type: string
  meta: Record<string, unknown>
  created_at: string
}

export const CAPTURE_BUCKET = 'saire-session-captures'

export const personName = (p: Pick<Person, 'display_name' | 'username'> | undefined | null) =>
  p?.display_name || p?.username || 'A participant'

/** "12:05" style offset used for timestamped notes. */
export function formatOffset(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = s % 60
  const mm = String(m).padStart(h ? 2 : 1, '0')
  return `${h ? `${h}:` : ''}${mm}:${String(ss).padStart(2, '0')}`
}

export function formatDuration(from: string | null, to: string | null) {
  if (!from || !to) return null
  const ms = new Date(to).getTime() - new Date(from).getTime()
  if (ms < 0) return null
  const min = Math.round(ms / 60000)
  if (min < 1) return 'Under a minute'
  if (min < 60) return `${min} min`
  return `${Math.floor(min / 60)} h ${min % 60} min`
}
