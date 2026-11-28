import { useEffect, useState } from 'react'

import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronRight, LogOut, MenuIcon, Plus, Search, XIcon } from 'lucide-react'

import { Logo } from '@/components/brand/logo'
import { NotificationBell } from '@/components/team/notification-bell'
import { Avatar } from '@/components/ui/avatar'
import { useMyAvatar } from '@/lib/avatars'
import { teamSignOut, useMe } from '@/lib/auth/auth'
import { navCounts, type NavCounts } from '@/lib/team/counts'
import { teamNav } from '@/lib/team/nav'
import { isEditor, roleLabel } from '@/lib/team/roles'
import { cn } from '@/lib/utils'

/** Small numbers shown beside a few sidebar items. Refreshed every minute and when the window gets focus. */
function useCounts(): NavCounts {
  const me = useMe()
  const [c, setC] = useState<NavCounts>({ tasks: 0, reviews: 0 })
  useEffect(() => {
    let live = true
    const load = () => void navCounts(me.id, isEditor(me.role)).then(n => live && setC(n), () => undefined)
    load()
    const t = setInterval(load, 60_000)
    window.addEventListener('focus', load)
    return () => { live = false; clearInterval(t); window.removeEventListener('focus', load) }
  }, [me.id, me.role])
  return c
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const { pathname } = useLocation()
  const counts = useCounts()
  const isActive = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`))
  const badge = (href: string) => (href === '/team/analysis' ? counts.tasks : href === '/team/studio' ? counts.reviews : 0)

  return (
    <nav aria-label='Team' className='flex flex-col gap-5'>
      {teamNav.map(group => (
        <div key={group.title}>
          <p className='text-muted-foreground/80 px-3 text-[10.5px] font-semibold tracking-[0.16em] uppercase'>{group.title}</p>
          <ul className='mt-1.5 flex flex-col gap-0.5'>
            {group.items.map(item => {
              const active = isActive(item.href, item.exact)
              const n = badge(item.href)
              const why = item.href === '/team/studio' ? 'waiting for review' : 'given to you'
              return (
                <li key={item.href}>
                  <Link
                    to={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'group flex items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] transition-[background-color,color,border-color,box-shadow,transform,opacity]',
                      active ? 'bg-primary text-primary-foreground font-medium shadow-[0_6px_14px_-6px_rgba(31,30,28,0.5)]' : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
                    )}
                  >
                    <item.icon className={cn('size-4 shrink-0', active ? 'text-white' : 'text-muted-foreground/80 group-hover:text-foreground')} aria-hidden='true' />
                    <span className='flex-1'>{item.label}</span>
                    {n > 0 && (
                      <span className='grid min-w-5 place-items-center rounded-full bg-blue-600 px-1.5 text-[10.5px] leading-5 font-semibold text-white' title={`${n} ${why}`}>
                        {n}
                        <span className='sr-only'> {why}</span>
                      </span>
                    )}
                    {active && <ChevronRight className='size-4 shrink-0 opacity-70' aria-hidden='true' />}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}

/** A single button at the foot of the sidebar: capture a thought without leaving the page. */
function QuickCard({ onNavigate }: { onNavigate?: () => void }) {
  const me = useMe()
  if (me.role === 'viewer') return null
  return (
    <Link to='/team/analysis/new' onClick={onNavigate} className='bg-primary text-primary-foreground hover:bg-primary/90 flex h-10 w-full items-center justify-center gap-2 rounded-xl text-sm font-medium transition-[background-color,color,border-color,box-shadow,transform,opacity] active:scale-[0.98]'>
      <Plus className='size-4' aria-hidden='true' /> New note
    </Link>
  )
}

function Account({ name }: { name: string }) {
  const navigate = useNavigate()
  const me = useMe()
  const mine = useMyAvatar(me.id)
  return (
    <div className='flex items-center gap-3 border-t pt-4'>
      <Avatar name={name} id={me.id} size={36} src={mine} />
      <div className='min-w-0 flex-1'>
        <p className='truncate text-sm font-medium'>{name}</p>
        <p className='text-muted-foreground truncate text-xs'>{roleLabel(me.role)}</p>
      </div>
      <NotificationBell placement='up' />
      <button
        type='button'
        onClick={() => void teamSignOut().then(() => navigate('/team/login', { replace: true }))}
        className='text-muted-foreground hover:bg-muted hover:text-foreground grid size-9 place-items-center rounded-lg transition-colors'
        aria-label='Sign out'
        title='Sign out'
      >
        <LogOut className='size-4' />
      </button>
    </div>
  )
}

/** A floating panel on large screens; a top bar with a drawer on small screens. */
export function WorkspaceNav({ name, onSearch }: { name: string; onSearch: () => void }) {
  const { pathname } = useLocation()
  // The drawer is open only for the page it was opened on, so navigating closes it without an effect.
  const [openAt, setOpenAt] = useState<string | null>(null)
  const open = openAt === pathname
  const setOpen = (next: boolean) => setOpenAt(next ? pathname : null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpenAt(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <aside className='hidden w-64 shrink-0 flex-col justify-between border-r p-4 lg:sticky lg:top-0 lg:flex lg:h-dvh'>
        <div className='flex min-h-0 flex-col gap-6'>
          <Link to='/team' aria-label='SAIRE team dashboard' className='block px-3 pt-2'>
            <Logo className='h-5' />
          </Link>
          <div className='-mr-2 min-h-0 overflow-y-auto pr-2'>
            <NavList />
          </div>
        </div>
        <div className='space-y-4'>
          <QuickCard />
          <Account name={name} />
        </div>
      </aside>

      <header className='bg-card sticky top-0 z-40 flex h-14 items-center justify-between border-b px-4 lg:hidden'>
        <Link to='/team' aria-label='SAIRE team dashboard'>
          <Logo className='h-5' />
        </Link>
        <div className='flex items-center gap-2'>
          <NotificationBell placement='down' />
          <button type='button' onClick={onSearch} aria-label='Search the workspace' className='hover:bg-muted grid size-9 place-items-center rounded-lg border'>
            <Search className='size-4' />
          </button>
          <button type='button' aria-expanded={open} aria-controls='team-drawer' onClick={() => setOpen(!open)} className='hover:bg-muted grid size-9 place-items-center rounded-lg border'>
            {open ? <XIcon className='size-4' /> : <MenuIcon className='size-4' />}
            <span className='sr-only'>Menu</span>
          </button>
        </div>
      </header>

      {open && (
        <div id='team-drawer' className='bg-card fixed inset-x-0 top-14 bottom-0 z-30 flex flex-col justify-between gap-6 overflow-y-auto p-5 lg:hidden'>
          <NavList onNavigate={() => setOpen(false)} />
          <div className='space-y-4'>
            <QuickCard onNavigate={() => setOpen(false)} />
            <Account name={name} />
          </div>
        </div>
      )}
    </>
  )
}
