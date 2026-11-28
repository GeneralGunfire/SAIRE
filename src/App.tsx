import { lazy, Suspense } from 'react'

import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useEffect } from 'react'

import { RouteLoading } from '@/components/ui/loading'
import { configured } from '@/lib/env'

import Landing from './pages/Landing'
import NotFound from './pages/NotFound'

// Everything that needs a sign-in (and so the database client) loads on demand. The landing page stays light.
const AuthLayout = lazy(() => import('./pages/AuthLayout'))
const WorkspaceLayout = lazy(() => import('./pages/team/WorkspaceLayout'))
const ReaderLogin = lazy(() => import('./pages/Auth').then(m => ({ default: m.ReaderLogin })))
const Register = lazy(() => import('./pages/Auth').then(m => ({ default: m.Register })))
const ReaderArea = lazy(() => import('./pages/Auth').then(m => ({ default: m.ReaderArea })))
const TeamLogin = lazy(() => import('./pages/Auth').then(m => ({ default: m.TeamLogin })))

// The workspace is split out so visitors to the public site do not download it.
const Dashboard = lazy(() => import('./pages/team/Dashboard'))
const Investigations = lazy(() => import('./pages/team/Investigations'))
const InvestigationNew = lazy(() => import('./pages/team/InvestigationNew'))
const Investigation = lazy(() => import('./pages/team/Investigation'))
const Overview = lazy(() => import('./pages/team/investigation/Overview'))
const Questions = lazy(() => import('./pages/team/investigation/Questions'))
const InvSources = lazy(() => import('./pages/team/investigation/Sources'))
const Evidence = lazy(() => import('./pages/team/investigation/Evidence'))
const InvData = lazy(() => import('./pages/team/investigation/Data'))
const Notes = lazy(() => import('./pages/team/investigation/Notes'))
const Writing = lazy(() => import('./pages/team/investigation/Writing'))
const TeamTab = lazy(() => import('./pages/team/investigation/TeamTab'))
const AssistantTab = lazy(() => import('./pages/team/investigation/AssistantTab'))
const Repository = lazy(() => import('./pages/team/Repository'))
const SourcePage = lazy(() => import('./pages/team/Source'))
const DataStatistics = lazy(() => import('./pages/team/DataStatistics'))
const DatasetPage = lazy(() => import('./pages/team/Dataset'))
const AnalysisPage = lazy(() => import('./pages/team/AnalysisPage'))
const Analysis = lazy(() => import('./pages/team/Analysis'))
const NoteEditor = lazy(() => import('./pages/team/NoteEditor'))
const Studio = lazy(() => import('./pages/team/Studio'))
const ArticleEditor = lazy(() => import('./pages/team/ArticleEditor'))
const People = lazy(() => import('./pages/team/People'))
const WorkSessions = lazy(() => import('./pages/team/WorkSessions'))
const WorkSession = lazy(() => import('./pages/team/WorkSession'))
const Settings = lazy(() => import('./pages/team/Settings'))
const Section = lazy(() => import('./pages/team/Misc').then(m => ({ default: m.SectionPage })))

/** Each page starts at the top, like a normal page load. */
function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

/** Layout route for every page that needs to know who is signed in. */
function WithAuth() {
  return (
    <Suspense fallback={<RouteLoading />}>
      <AuthLayout />
    </Suspense>
  )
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
        <Route element={<WithAuth />}>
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
            <Route path='questions' element={<Questions />} />
            <Route path='sources' element={<InvSources />} />
            <Route path='evidence' element={<Evidence />} />
            <Route path='data' element={<InvData />} />
            <Route path='notes' element={<Notes />} />
            <Route path='writing' element={<Writing />} />
            <Route path='team' element={<TeamTab />} />
            <Route path='assistant' element={<AssistantTab />} />
            <Route path='*' element={<NotFound inApp />} />
          </Route>
          <Route path='repository' element={<Repository />} />
          <Route path='repository/:id' element={<SourcePage />} />
          <Route path='people' element={<People />} />
          <Route path='studio' element={<Studio />} />
          <Route path='studio/:id' element={<ArticleEditor />} />
          <Route path='analysis' element={<Analysis />} />
          <Route path='analysis/:id' element={<NoteEditor />} />
          <Route path='data' element={<DataStatistics />} />
          <Route path='data/analyses/:id' element={<AnalysisPage />} />
          <Route path='data/:id' element={<DatasetPage />} />
          <Route path='work-sessions' element={<WorkSessions />} />
          <Route path='work-sessions/:id' element={<WorkSession />} />
          <Route path='settings' element={<Settings />} />
          <Route path='collaboration' element={<Navigate to='/team' replace />} />
          <Route path=':section' element={<Section />} />
        </Route>

        </Route>

        <Route path='*' element={<NotFound />} />
      </Routes>
    </>
  )
}
