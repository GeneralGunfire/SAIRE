import { Suspense, useEffect, useState } from 'react'

import { Outlet, useLocation } from 'react-router-dom'

import { ErrorBoundary } from '@/components/ErrorBoundary'
import { ConfirmProvider, TeamProvider } from '@/components/research/ui'
import { ChangePasswordGate } from '@/components/team/change-password'
import { CommandPalette } from '@/components/team/command-palette'
import { PageBanner } from '@/components/team/page-banner'
import { useAppearance, useApplyAppearance } from '@/lib/team/appearance'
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
  const look = useAppearance(me.id)
  useApplyAppearance(me.id)
  const { pathname } = useLocation()
  const name = me.display_name ?? me.username ?? 'Team member'
  const [searching, setSearching] = useState(false)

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
    <div className='text-foreground bg-background min-h-dvh'>
    <div className='lg:flex'>
      <WorkspaceNav name={name} onSearch={() => setSearching(true)} />
      <main className='min-w-0 flex-1'>
        <SessionBar />
        {me.role === 'viewer' && <p role='status' className='bg-secondary border-b px-5 py-2 text-center text-sm sm:px-8'>You have read-only access: you can look at everything, but not add or change anything.</p>}
        <div className='px-5 py-6 sm:px-8 lg:px-10 lg:py-8'>
          {/* Pages that mark their root with data-wide (the dashboard) get a wider measure. */}
          <div className='mx-auto max-w-6xl has-[[data-wide]]:max-w-7xl'>
            {look.pictures && <PageBanner />}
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
