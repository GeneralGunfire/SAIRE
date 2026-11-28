import { useEffect, useState } from 'react'

import { Link, useLocation, useNavigate } from 'react-router-dom'
import { LogOut, MenuIcon, PanelLeftClose, PanelLeftOpen, Search, XIcon } from 'lucide-react'

import { Logo } from '@/components/brand/logo'
import { teamSignOut } from '@/lib/auth/auth'
import { teamNav } from '@/lib/team/nav'
import { cn } from '@/lib/utils'

const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform)

function NavList({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const { pathname } = useLocation()
  const isActive = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`))

  return (
    <nav aria-label='Team' className='flex flex-col gap-6'>
      {teamNav.map(group => (
        <div key={group.title}>
          {collapsed ? (
            <div className='bg-border mx-3 h-px' aria-hidden='true' />
          ) : (
            <p className='text-muted-foreground px-3 text-[11px] font-medium tracking-[0.14em] uppercase'>{group.title}</p>
          )}
          <ul className='mt-2 flex flex-col gap-0.5'>
            {group.items.map(item => {
              const active = isActive(item.href, item.exact)
              return (
                <li key={item.href}>
                  <Link
                    to={item.href}
                    onClick={onNavigate}
                    title={collapsed ? item.label : undefined}
                    aria-label={collapsed ? item.label : undefined}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
                      collapsed && 'justify-center px-0',
                      active ? 'bg-muted text-foreground font-medium' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                    )}
                  >
                    <item.icon className='size-4 shrink-0' aria-hidden='true' />
                    {!collapsed && item.label}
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

function SearchButton({ collapsed = false, onClick }: { collapsed?: boolean; onClick: () => void }) {
  return (
    <button
      type='button'
      onClick={onClick}
      title={collapsed ? 'Search (Ctrl K)' : undefined}
      aria-label='Search the workspace'
      className={cn(
        'text-muted-foreground hover:text-foreground hover:bg-muted/60 flex h-10 w-full items-center gap-3 rounded-lg border bg-white px-3 text-sm transition-colors',
        collapsed && 'justify-center px-0',
      )}
    >
      <Search className='size-4 shrink-0' aria-hidden='true' />
      {!collapsed && (
        <>
          <span className='flex-1 text-left'>Search</span>
          <kbd className='rounded border px-1.5 py-0.5 font-mono text-[10px]'>{isMac ? '⌘K' : 'Ctrl K'}</kbd>
        </>
      )}
    </button>
  )
}

function Account({ name, collapsed = false }: { name: string; collapsed?: boolean }) {
  const navigate = useNavigate()
  return (
    <div className={cn('flex items-center gap-3 border-t pt-4', collapsed ? 'justify-center' : 'justify-between')}>
      {!collapsed && (
        <div className='min-w-0'>
          <p className='truncate text-sm font-medium'>{name}</p>
          <p className='text-muted-foreground text-xs'>Team account</p>
        </div>
      )}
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

/**
 * Fixed sidebar on large screens (it collapses to an icon rail, and remembers that); a top bar with a drawer on
 * small screens.
 */
export function WorkspaceNav({
  name,
  collapsed,
  onToggle,
  onSearch,
}: {
  name: string
  collapsed: boolean
  onToggle: () => void
  onSearch: () => void
}) {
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
      <aside className={cn('bg-card sticky top-0 hidden h-dvh flex-col justify-between border-r p-3 lg:flex', !collapsed && 'p-5')}>
        <div className='flex min-h-0 flex-col gap-5'>
          <div className={cn('flex items-center', collapsed ? 'flex-col gap-3' : 'justify-between px-3 pt-1')}>
            <Link to='/team' aria-label='SAIRE team dashboard' className={cn(collapsed && 'py-1')}>
              <Logo className={collapsed ? 'h-4' : 'h-5'} />
            </Link>
            <button
              type='button'
              onClick={onToggle}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!collapsed}
              className='text-muted-foreground hover:bg-muted hover:text-foreground grid size-8 place-items-center rounded-lg transition-colors'
            >
              {collapsed ? <PanelLeftOpen className='size-4' /> : <PanelLeftClose className='size-4' />}
            </button>
          </div>
          <SearchButton collapsed={collapsed} onClick={onSearch} />
          <div className='min-h-0 overflow-y-auto'>
            <NavList collapsed={collapsed} />
          </div>
        </div>
        <Account name={name} collapsed={collapsed} />
      </aside>

      <header className='bg-card sticky top-0 z-40 flex h-14 items-center justify-between border-b px-4 lg:hidden'>
        <Link to='/team' aria-label='SAIRE team dashboard'>
          <Logo className='h-5' />
        </Link>
        <div className='flex items-center gap-2'>
          <button type='button' onClick={onSearch} aria-label='Search the workspace' className='hover:bg-muted grid size-9 place-items-center rounded-lg border'>
            <Search className='size-4' />
          </button>
          <button
            type='button'
            aria-expanded={open}
            aria-controls='team-drawer'
            onClick={() => setOpen(!open)}
            className='hover:bg-muted grid size-9 place-items-center rounded-lg border'
          >
            {open ? <XIcon className='size-4' /> : <MenuIcon className='size-4' />}
            <span className='sr-only'>Menu</span>
          </button>
        </div>
      </header>

      {open && (
        <div id='team-drawer' className='bg-card fixed inset-x-0 top-14 bottom-0 z-30 flex flex-col justify-between overflow-y-auto p-5 lg:hidden'>
          <NavList onNavigate={() => setOpen(false)} />
          <div className='mt-8'>
            <Account name={name} />
          </div>
        </div>
      )}
    </>
  )
}
