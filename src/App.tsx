import { lazy } from 'react'

import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useEffect } from 'react'

import { configured } from '@/lib/supabase'

import Landing from './pages/Landing'
import NotFound from './pages/NotFound'
import { ReaderArea, ReaderLogin, Register, TeamLogin } from './pages/Auth'
import WorkspaceLayout from './pages/team/WorkspaceLayout'

// The workspace is split out so visitors to the public site do not download it.
const Dashboard = lazy(() => import('./pages/team/Dashboard'))
const Investigations = lazy(() => import('./pages/team/Investigations'))
const InvestigationNew = lazy(() => import('./pages/team/InvestigationNew'))
const Investigation = lazy(() => import('./pages/team/Investigation').then(m => ({ default: m.InvestigationLayout })))
const Overview = lazy(() => import('./pages/team/Investigation').then(m => ({ default: m.InvestigationOverview })))
const Module = lazy(() => import('./pages/team/Investigation').then(m => ({ default: m.InvestigationModule })))
const WorkSessions = lazy(() => import('./pages/team/WorkSessions'))
const WorkSession = lazy(() => import('./pages/team/WorkSession'))
const Settings = lazy(() => import('./pages/team/Misc').then(m => ({ default: m.SettingsPage })))
const Section = lazy(() => import('./pages/team/Misc').then(m => ({ default: m.SectionPage })))

/** Each page starts at the top, like a normal page load. */
function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      {!configured && (
        <p role='alert' className='bg-destructive text-primary-foreground px-4 py-2 text-center text-sm'>
          Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local.
        </p>
      )}
      <Routes>
        <Route path='/' element={<Landing />} />
        <Route path='/login' element={<ReaderLogin />} />
        <Route path='/register' element={<Register />} />
        <Route path='/reader' element={<ReaderArea />} />
        <Route path='/team/login' element={<TeamLogin />} />

        <Route path='/team' element={<WorkspaceLayout />}>
          <Route index element={<Dashboard />} />
          <Route path='investigations' element={<Investigations />} />
          <Route path='investigations/new' element={<InvestigationNew />} />
          <Route path='investigations/:id' element={<Investigation />}>
            <Route index element={<Overview />} />
            <Route path=':module' element={<Module />} />
          </Route>
          <Route path='work-sessions' element={<WorkSessions />} />
          <Route path='work-sessions/:id' element={<WorkSession />} />
          <Route path='settings' element={<Settings />} />
          <Route path='collaboration' element={<Navigate to='/team' replace />} />
          <Route path=':section' element={<Section />} />
        </Route>

        <Route path='*' element={<NotFound />} />
      </Routes>
    </>
  )
}
