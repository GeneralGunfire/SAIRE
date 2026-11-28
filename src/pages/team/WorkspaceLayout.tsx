import { Suspense, useEffect, useRef, useState } from 'react'

import { Outlet, useLocation } from 'react-router-dom'

import { ErrorBoundary } from '@/components/ErrorBoundary'
import { ConfirmProvider, TeamProvider } from '@/components/research/ui'
import { ChangePasswordGate } from '@/components/team/change-password'
import { CommandPalette } from '@/components/team/command-palette'
import { PageBanner } from '@/components/team/page-banner'
import { WorkspaceNav } from '@/components/team/workspace-nav'
import { ToastProvider } from '@/components/ui/toast'
import { RouteLoading } from '@/components/ui/loading'
import { LiveOverlay } from '@/components/work-sessions/live-overlay'
import { SessionBar } from '@/components/work-sessions/session-bar'
import { RequireTeam, useMe } from '@/lib/auth/auth'
import { SettingsProvider, StartPageRedirect } from '@/lib/team/settings'
import { ActiveSessionProvider } from '@/lib/work-sessions/active'

function Frame() {
  const me = useMe()
  const { pathname } = useLocation()
  const name = me.display_name ?? me.username ?? 'Team member'
  const [searching, setSearching] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  useEffect(() => { mainRef.current?.scrollTo(0, 0) }, [pathname]) // the panel scrolls, not the window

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

  if (me.must_change_password) return <ChangePasswordGate />

  return (
    <div className='text-foreground min-h-dvh bg-background lg:h-dvh lg:overflow-hidden lg:p-8' style={{ backgroundImage: 'radial-gradient(70rem 40rem at 90% -10%, rgba(96,129,200,0.38), transparent 60%), radial-gradient(60rem 36rem at -10% 110%, rgba(120,150,190,0.35), transparent 60%), linear-gradient(135deg, #d5dae3 0%, #c6cddb 50%, #b9c3d4 100%)', backgroundAttachment: 'fixed' }}>
    <div className='bg-[#fbfaf7] lg:flex lg:h-full lg:overflow-hidden lg:rounded-3xl lg:ring-1 lg:ring-black/5 lg:shadow-[0_2px_4px_rgba(31,30,28,0.04),0_24px_60px_-24px_rgba(31,30,28,0.25)]'>
      <WorkspaceNav name={name} onSearch={() => setSearching(true)} />
      <main ref={mainRef} className='min-w-0 flex-1 lg:h-full lg:overflow-y-auto lg:p-4'>
        <SessionBar />
        {me.role === 'viewer' && <p role='status' className='bg-secondary border-b px-5 py-2 text-center text-sm sm:px-8'>You have read-only access: you can look at everything, but not add or change anything.</p>}
        <div className='px-5 py-6 sm:px-8 lg:px-4 lg:py-0'>
          {/* Pages that mark their root with data-wide (the dashboard) get a wider measure. */}
          <div className='mx-auto max-w-6xl has-[[data-wide]]:max-w-7xl'>
            <PageBanner />
            <ErrorBoundary resetKey={pathname}>
              <Suspense fallback={<RouteLoading />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </div>
        </div>
      </main>
      <StartPageRedirect />
      <CommandPalette open={searching} onClose={() => setSearching(false)} />
      <LiveOverlay />
    </div>
    </div>
  )
}

/** Every team page renders inside this frame. The team gate here is a convenience; RLS is the real protection. */
export default function WorkspaceLayout() {
  return (
    <RequireTeam>
      <TeamProvider>
        <ToastProvider>
        <ConfirmProvider>
          <SettingsProvider>
            <ActiveSessionProvider>
              <Frame />
            </ActiveSessionProvider>
          </SettingsProvider>
        </ConfirmProvider>
        </ToastProvider>
      </TeamProvider>
    </RequireTeam>
  )
}
