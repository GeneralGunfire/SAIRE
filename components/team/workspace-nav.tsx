'use client'

import { useEffect, useState } from 'react'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LogOut, MenuIcon, XIcon } from 'lucide-react'

import { Logo } from '@/components/brand/logo'
import { teamSignOut } from '@/lib/auth/actions'
import { teamNav } from '@/lib/team/nav'

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname()
  const isActive = (href: string, exact?: boolean) => (exact ? pathname === href : pathname.startsWith(href))

  return (
    <nav aria-label='Team' className='flex flex-col gap-7'>
      {teamNav.map(group => (
        <div key={group.title}>
          <p className='text-muted-foreground px-3 text-[11px] font-medium tracking-[0.14em] uppercase'>{group.title}</p>
          <ul className='mt-2 flex flex-col gap-0.5'>
            {group.items.map(item => {
              const active = isActive(item.href, item.exact)
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${active ? 'bg-muted text-foreground font-medium' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'}`}
                  >
                    <item.icon className='size-4 shrink-0' aria-hidden='true' />
                    {item.label}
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

function Account({ name }: { name: string }) {
  return (
    <div className='flex items-center justify-between gap-3 border-t pt-4'>
      <div className='min-w-0'>
        <p className='truncate text-sm font-medium'>{name}</p>
        <p className='text-muted-foreground text-xs'>Team account</p>
      </div>
      <form action={teamSignOut}>
        <button
          type='submit'
          className='text-muted-foreground hover:bg-muted hover:text-foreground grid size-9 place-items-center rounded-lg transition-colors'
          aria-label='Sign out'
          title='Sign out'
        >
          <LogOut className='size-4' />
        </button>
      </form>
    </div>
  )
}

/** Fixed sidebar on large screens; a top bar with a drawer on small screens. */
export function WorkspaceNav({ name }: { name: string }) {
  const pathname = usePathname()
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
      <aside className='bg-card sticky top-0 hidden h-dvh flex-col justify-between border-r p-5 lg:flex'>
        <div>
          <Link href='/team' aria-label='SAIRE team dashboard' className='block px-3 pt-1 pb-8'>
            <Logo className='h-5' />
          </Link>
          <NavList />
        </div>
        <Account name={name} />
      </aside>

      <header className='bg-card sticky top-0 z-40 flex h-14 items-center justify-between border-b px-4 lg:hidden'>
        <Link href='/team' aria-label='SAIRE team dashboard'>
          <Logo className='h-5' />
        </Link>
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
