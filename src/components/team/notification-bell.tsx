import { useCallback, useEffect, useRef, useState } from 'react'

import { Bell } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { useEscape } from '@/components/ui/dialog'
import { deleteNotification, listNotifications, markAllRead, markRead, unreadCount, type Notification } from '@/lib/team/notifications'
import { useSettings } from '@/lib/team/settings'
import { relativeTime } from '@/lib/team/dashboard'
import { cn } from '@/lib/utils'

/** Alerts for the signed-in person: a review asked of them, a comment on their article, a task given to them. */
export function NotificationBell({ placement = 'down' }: { placement?: 'up' | 'down' }) {
  const navigate = useNavigate()
  const { settings } = useSettings()
  const muted = settings.muted_kinds.join(',')
  const [count, setCount] = useState(0)
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Notification[] | null>(null)
  const box = useRef<HTMLDivElement>(null)

  const refreshCount = useCallback(() => { void unreadCount(muted ? muted.split(',') : []).then(setCount, () => undefined) }, [muted])
  const refreshList = useCallback(() => { void listNotifications(40, muted ? muted.split(',') : []).then(setItems, () => setItems([])) }, [muted])

  useEffect(() => {
    refreshCount()
    const t = setInterval(refreshCount, 45_000)
    const onFocus = () => refreshCount()
    window.addEventListener('focus', onFocus)
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus) }
  }, [refreshCount])

  useEffect(() => {
    if (!open) return
    refreshList()
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open, refreshList])
  useEscape(() => setOpen(false), open)

  const go = async (n: Notification) => {
    if (!n.read_at) { await markRead([n.id]).catch(() => undefined); refreshCount() }
    setOpen(false)
    if (n.link) navigate(n.link)
  }

  return (
    <div className='relative' ref={box}>
      <button
        type='button'
        aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}
        aria-expanded={open}
        title='Notifications'
        onClick={() => setOpen(o => !o)}
        className={cn('relative grid size-9 place-items-center rounded-xl border bg-white/70 transition-colors', 'text-muted-foreground hover:bg-muted hover:text-foreground')}
      >
        <Bell className='size-4' aria-hidden='true' />
        {count > 0 && <span className='bg-destructive absolute top-1 right-1 grid min-w-4 place-items-center rounded-full px-1 text-[10px] leading-4 font-medium text-white'>{count > 9 ? '9+' : count}</span>}
      </button>
      {open && (
        <div role='dialog' aria-label='Notifications' className={cn('absolute z-50 w-80 max-w-[85vw] overflow-hidden rounded-xl border bg-white text-foreground shadow-lg', placement === 'up' ? 'bottom-11 left-0' : 'top-11 right-0')}>
          <div className='flex items-center justify-between border-b px-4 py-2.5'>
            <p className='text-sm font-semibold'>Notifications</p>
            <button type='button' className='text-muted-foreground hover:text-foreground text-xs underline underline-offset-4 disabled:opacity-40' disabled={!count} onClick={async () => { await markAllRead().catch(() => undefined); refreshList(); refreshCount() }}>Mark all as read</button>
          </div>
          <div className='max-h-96 overflow-auto'>
            {!items ? <p className='text-muted-foreground p-4 text-sm'>Loading…</p> : items.length === 0 ? <p className='text-muted-foreground p-4 text-sm'>Nothing yet. You will be told here when someone asks you to review an article, comments on yours, or gives you a task.</p> : (
              <ul className='divide-y'>
                {items.map(n => (
                  <li key={n.id} className={cn('group flex items-start gap-2 px-4 py-3', !n.read_at && 'bg-secondary/40')}>
                    <button type='button' className='min-w-0 flex-1 text-left' onClick={() => void go(n)}>
                      <span className='flex items-start gap-2'>
                        {!n.read_at && <span className='bg-destructive mt-1.5 size-1.5 shrink-0 rounded-full' aria-label='Unread' />}
                        <span className='min-w-0'>
                          <span className='block text-sm font-medium'>{n.title}</span>
                          {n.body && <span className='text-muted-foreground mt-0.5 line-clamp-2 block text-xs'>{n.body}</span>}
                          <span className='text-muted-foreground mt-1 block text-[11px]'>{relativeTime(n.created_at)}</span>
                        </span>
                      </span>
                    </button>
                    <button type='button' aria-label='Dismiss' className='text-muted-foreground hover:text-foreground text-xs opacity-0 group-hover:opacity-100 focus:opacity-100' onClick={async () => { await deleteNotification(n.id).catch(() => undefined); refreshList(); refreshCount() }}>✕</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
