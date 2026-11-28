import { Suspense, useCallback, useEffect, useState } from 'react'

import { Outlet, useLocation } from 'react-router-dom'

import { ErrorBoundary } from '@/components/ErrorBoundary'
import { CommandPalette } from '@/components/team/command-palette'
import { WorkspaceNav } from '@/components/team/workspace-nav'
import { RouteLoading } from '@/components/ui/loading'
import { LiveOverlay } from '@/components/work-sessions/live-overlay'
import { SessionBar } from '@/components/work-sessions/session-bar'
import { RequireTeam, useMe } from '@/lib/auth/auth'
import { ActiveSessionProvider } from '@/lib/work-sessions/active'
import { cn } from '@/lib/utils'

const RAIL = 'saire_nav_collapsed'

function Frame() {
  const me = useMe()
  const { pathname } = useLocation()
  const name = me.display_name ?? me.username ?? 'Team member'
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(RAIL) === '1'
    } catch {
      return false
    }
  })
  const [searching, setSearching] = useState(false)

  const toggle = useCallback(() => {
    setCollapsed(c => {
      try {
        localStorage.setItem(RAIL, c ? '0' : '1')
      } catch {
        /* storage blocked */
      }
      return !c
    })
  }, [])

  // Ctrl+K / ⌘K opens search from anywhere in the workspace.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearching(s => !s)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className={cn('bg-background text-foreground min-h-dvh transition-[grid-template-columns] duration-200 lg:grid', collapsed ? 'lg:grid-cols-[4.5rem_1fr]' : 'lg:grid-cols-[16rem_1fr]')}>
      <WorkspaceNav name={name} collapsed={collapsed} onToggle={toggle} onSearch={() => setSearching(true)} />
      <main className='min-w-0'>
        <SessionBar />
        <div className='px-5 py-8 sm:px-8 lg:px-12 lg:py-12'>
          {/* Pages that mark their root with data-wide (the dashboard) get a wider measure. */}
          <div className='mx-auto max-w-5xl has-[[data-wide]]:max-w-7xl'>
            <ErrorBoundary resetKey={pathname}>
              <Suspense fallback={<RouteLoading />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </div>
        </div>
      </main>
      <CommandPalette open={searching} onClose={() => setSearching(false)} />
      <LiveOverlay />
    </div>
  )
}

/** Every team page renders inside this frame. The team gate here is a convenience; RLS is the real protection. */
export default function WorkspaceLayout() {
  return (
    <RequireTeam>
      <ActiveSessionProvider>
        <Frame />
      </ActiveSessionProvider>
    </RequireTeam>
  )
}
