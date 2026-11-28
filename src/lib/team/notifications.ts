import { must, supabase } from '../research/db'

export type Notification = {
  id: string
  user_id: string
  actor_id: string
  kind: string
  title: string
  body: string | null
  link: string | null
  entity_kind: string | null
  entity_id: string | null
  read_at: string | null
  created_at: string
}

export async function listNotifications(limit = 40, muted: string[] = []): Promise<Notification[]> {
  let q = supabase.from('notifications').select('*')
  if (muted.length) q = q.not('kind', 'in', `(${muted.join(',')})`)
  const r = await q.order('created_at', { ascending: false }).limit(limit)
  if (r.error) return [] // before migration 008 there are no notifications
  return (r.data ?? []) as Notification[]
}

export async function unreadCount(muted: string[] = []): Promise<number> {
  let q = supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)
  if (muted.length) q = q.not('kind', 'in', `(${muted.join(',')})`)
  const r = await q
  return r.error ? 0 : (r.count ?? 0)
}

export async function markRead(ids: string[]) {
  if (!ids.length) return
  must(await supabase.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids), 'mark as read')
}

export async function markAllRead() {
  must(await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null), 'mark as read')
}

export async function deleteNotification(id: string) {
  must(await supabase.from('notifications').delete().eq('id', id), 'remove the notification')
}

export type NotifyInput = { kind: string; title: string; body?: string | null; link?: string | null; entity_kind?: string; entity_id?: string }

/**
 * Tells other team members something happened. Best-effort: a failed notification never blocks the action that caused
 * it. Nobody is notified about their own actions.
 */
export async function notify(recipients: (string | null | undefined)[], n: NotifyInput) {
  try {
    const selfId = (await supabase.auth.getSession()).data.session?.user.id
    const ids = [...new Set(recipients.filter((r): r is string => !!r && r !== selfId))]
    if (!ids.length) return
    await supabase.from('notifications').insert(ids.map(user_id => ({ user_id, kind: n.kind, title: n.title.slice(0, 200), body: n.body?.slice(0, 1000) ?? null, link: n.link ?? null, entity_kind: n.entity_kind ?? null, entity_id: n.entity_id ?? null })))
  } catch {
    /* best-effort */
  }
}
