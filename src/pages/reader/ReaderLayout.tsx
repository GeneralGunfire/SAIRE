import { Suspense, useEffect, useMemo, useRef, useState } from 'react'

import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { BookOpen, Compass, Home, Library, Menu, Search, SlidersHorizontal, X } from 'lucide-react'

import { Logo } from '@/components/brand/logo'
import { Loading, useBundle } from '@/components/reader/bits'
import { PrefsPanel } from '@/components/reader/prefs-panel'
import { useViewer } from '@/lib/auth/auth'
import { useMyAvatar } from '@/lib/avatars'
import { ReaderProvider, useReader } from '@/lib/reader/library'
import { THEMES } from '@/lib/reader/prefs'
import { updatesSince } from '@/lib/reader/recommend'
import { cn } from '@/lib/utils'

const NAV = [
  { to: '/read/latest', label: 'Latest' },
  { to: '/read/topics', label: 'Subjects' },
  { to: '/read/investigations', label: 'Investigations' },
  { to: '/read/about', label: 'How we work' },
]

function Shell() {
  const { prefs, cssVars } = useReader()
  const { pathname } = useLocation()
  const viewer = useViewer()
  const mine = useMyAvatar(viewer?.id)
  const [menu, setMenu] = useState(false)
  const [aa, setAa] = useState(false)
  const aaRef = useRef<HTMLDivElement>(null)
  const dark = THEMES[prefs.theme].dark
  const inArticle = pathname.startsWith('/read/a/')

  useEffect(() => { setMenu(false); setAa(false) }, [pathname])
  useEffect(() => {
    if (!aa) return
    const down = (e: MouseEvent) => { if (aaRef.current && !aaRef.current.contains(e.target as Node)) setAa(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setAa(false) }
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [aa])
  // the page behind the site (overscroll, short pages) takes the reader's colour too
  useEffect(() => {
    const prev = document.documentElement.style.backgroundColor
    document.documentElement.style.backgroundColor = cssVars['--r-bg']
    return () => { document.documentElement.style.backgroundColor = prev }
  }, [cssVars])

  const { bundle } = useBundle()
  const { lib } = useReader()
  const unseen = useMemo(() => (bundle ? updatesSince(bundle.pubs, lib.follows.filter(f => f.kind === 'topic').map(f => f.slug), lib.follows.filter(f => f.kind === 'investigation').map(f => f.slug), lib.settings.updatesSeenAt).length : 0), [bundle, lib.follows, lib.settings.updatesSeenAt])

  const link = ({ isActive }: { isActive: boolean }) => cn('rounded-md px-3 py-2 text-[0.95rem] font-medium transition-colors', isActive ? 'text-r-fg' : 'text-r-muted hover:text-r-fg')
  const initial = (viewer?.name ?? '?').trim().charAt(0).toUpperCase() || '?'

  return (
    <div className={cn('reader', prefs.focus && 'r-focus-dim')} style={cssVars as React.CSSProperties}>
      <a href='#main' className='r-skip'>Skip to the content</a>
      <header className='border-r-line bg-r-bg/90 r-noprint sticky top-0 z-40 border-b backdrop-blur-md'>
        <div className='mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6 lg:px-8'>
          <Link to='/' aria-label='SAIRE home' className='shrink-0'><Logo tone={dark ? 'light' : 'dark'} className='h-6' priority /></Link>
          <nav aria-label='Reader' className='ml-4 hidden items-center lg:flex'>
            {[{ to: '/read', label: 'Home' }, ...NAV].map(n => <NavLink key={n.to} to={n.to} end={n.to === '/read'} className={link}>{n.label}</NavLink>)}
          </nav>
          <div className='ml-auto flex items-center gap-1.5'>
            <Link to='/read/search' aria-label='Search' className='hover:bg-r-surface grid size-10 place-items-center rounded-lg'><Search className='size-[1.15rem]' aria-hidden='true' /></Link>
            <div ref={aaRef} className='relative'>
              <button type='button' aria-expanded={aa} aria-controls='r-prefs' aria-label='Reading settings' onClick={() => setAa(v => !v)} className={cn('hover:bg-r-surface grid size-10 place-items-center rounded-lg', aa && 'bg-r-surface')}><SlidersHorizontal className='size-[1.1rem]' aria-hidden='true' /></button>
              {aa && (
                <div id='r-prefs' role='dialog' aria-label='Reading settings' className='bg-r-bg border-r-line fixed inset-x-3 top-[4.25rem] z-50 max-h-[calc(100dvh-5.5rem)] overflow-y-auto rounded-2xl border p-5 shadow-2xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-[28rem]'>
                  <div className='mb-4 flex items-center justify-between'><p className='font-semibold'>Reading settings</p><button type='button' aria-label='Close' onClick={() => setAa(false)} className='hover:bg-r-surface grid size-8 place-items-center rounded-md'><X className='size-4' /></button></div>
                  <PrefsPanel compact />
                </div>
              )}
            </div>
            <Link to='/read/library' className='hover:bg-r-surface relative hidden h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium sm:inline-flex'>
              <Library className='size-4' aria-hidden='true' /> Library
              {unseen > 0 && <span className='bg-r-accent grid min-w-5 place-items-center rounded-full px-1 text-[0.68rem] font-semibold text-white' aria-label={`${unseen} updates`}>{unseen}</span>}
            </Link>
            {viewer
              ? <Link to='/read/account' aria-label='Your account' className='bg-r-fg text-r-bg grid size-9 place-items-center overflow-hidden rounded-full text-sm font-semibold'>{mine ? <img src={mine} alt='' className='size-9 object-cover' /> : initial}</Link>
              : <Link to='/login' className='border-r-line hover:bg-r-surface hidden h-10 items-center rounded-lg border px-4 text-sm font-medium sm:inline-flex'>Sign in</Link>}
            <button type='button' aria-expanded={menu} aria-controls='r-menu' aria-label='Menu' onClick={() => setMenu(v => !v)} className='hover:bg-r-surface grid size-10 place-items-center rounded-lg lg:hidden'>{menu ? <X className='size-5' /> : <Menu className='size-5' />}</button>
          </div>
        </div>
        {menu && (
          <nav id='r-menu' aria-label='Menu' className='border-r-line bg-r-bg border-t px-4 pb-5 lg:hidden'>
            <ul className='divide-r-line divide-y'>
              {[{ to: '/read', label: 'Home' }, ...NAV, { to: '/read/library', label: 'Library' }, { to: viewer ? '/read/account' : '/login', label: viewer ? 'Account' : 'Sign in' }].map(n => <li key={n.to}><NavLink to={n.to} end={n.to === '/read'} className='block py-3.5 text-lg font-medium'>{n.label}</NavLink></li>)}
            </ul>
          </nav>
        )}
      </header>

      <main id='main' tabIndex={-1} className='min-h-[70dvh] outline-none'><Suspense fallback={<div className='mx-auto max-w-3xl px-4'><Loading rows={5} /></div>}><Outlet /></Suspense></main>

      <footer className='bg-r-surface r-noprint mt-24'>
        <div className='mx-auto grid max-w-7xl gap-10 px-4 py-14 pb-28 sm:px-6 md:grid-cols-12 md:pb-14 lg:px-8'>
          <div className='md:col-span-6'>
            <Logo tone={dark ? 'light' : 'dark'} className='h-6' />
            <p className='text-r-muted mt-4 max-w-sm text-sm leading-relaxed'>Independent research and evidence-led examination of the institutions, money, services and infrastructure South Africans depend on.</p>
          </div>
          <FooterCol title='Read' links={[['/read/latest', 'Latest'], ['/read/topics', 'Subjects'], ['/read/investigations', 'Investigations'], ['/read/search', 'Search']]} />
          <FooterCol title='SAIRE' links={[['/read/about', 'How we work'], ['/read/about#corrections', 'Corrections and feedback'], ['/read/about#privacy', 'Privacy and accessibility'], ['/', 'About the institute']]} />
        </div>
      </footer>

      {!inArticle && (
        <nav aria-label='Quick links' className='border-r-line bg-r-bg/95 r-noprint fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t backdrop-blur-md sm:hidden'>
          {[['/read', Home, 'Home'], ['/read/topics', Compass, 'Subjects'], ['/read/search', Search, 'Search'], ['/read/library', BookOpen, 'Library']].map(([to, Icon, label]) => {
            const I = Icon as typeof Home
            return <NavLink key={to as string} to={to as string} end={to === '/read'} className={({ isActive }) => cn('flex flex-col items-center gap-1 py-2.5 text-[0.7rem] font-medium', isActive ? 'text-r-fg' : 'text-r-muted')}><I className='size-5' aria-hidden='true' />{label as string}</NavLink>
          })}
        </nav>
      )}
    </div>
  )
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <nav aria-label={title} className='md:col-span-3'>
      <p className='text-r-muted text-xs font-semibold tracking-[0.14em] uppercase'>{title}</p>
      <ul className='mt-4 space-y-2.5 text-sm'>{links.map(([to, label]) => <li key={to}><Link to={to} className='hover:underline'>{label}</Link></li>)}</ul>
    </nav>
  )
}

export default function ReaderLayout() {
  return <ReaderProvider><Shell /></ReaderProvider>
}
