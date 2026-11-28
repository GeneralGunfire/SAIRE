import { lazy, Suspense } from 'react'

import { Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { useEffect, useRef } from 'react'

import { RouteLoading } from '@/components/ui/loading'
import { configured } from '@/lib/env'

import Landing from './pages/Landing'
import NotFound from './pages/NotFound'

// Everything that needs a sign-in (and so the database client) loads on demand. The landing page stays light.
const AuthLayout = lazy(() => import('./pages/AuthLayout'))
const WorkspaceLayout = lazy(() => import('./pages/team/WorkspaceLayout'))
const ReaderLogin = lazy(() => import('./pages/Auth').then(m => ({ default: m.ReaderLogin })))
const Register = lazy(() => import('./pages/Auth').then(m => ({ default: m.Register })))
const ForgotPassword = lazy(() => import('./pages/Auth').then(m => ({ default: m.ForgotPassword })))
const ResetPassword = lazy(() => import('./pages/Auth').then(m => ({ default: m.ResetPassword })))
// The reader site: public, so it never asks for a sign-in. It sits inside the auth layout only to know who (if anyone) is signed in.
const ReaderLayout = lazy(() => import('./pages/reader/ReaderLayout'))
const ReaderHome = lazy(() => import('./pages/reader/Home'))
const ReaderBrowse = lazy(() => import('./pages/reader/Browse'))
const ReaderTopics = lazy(() => import('./pages/reader/Topics').then(m => ({ default: m.TopicsIndex })))
const ReaderTopic = lazy(() => import('./pages/reader/Topics').then(m => ({ default: m.TopicPage })))
const ReaderInvestigations = lazy(() => import('./pages/reader/Investigations').then(m => ({ default: m.InvestigationsIndex })))
const ReaderInvestigation = lazy(() => import('./pages/reader/Investigations').then(m => ({ default: m.InvestigationPage })))
const ReaderSearch = lazy(() => import('./pages/reader/Search'))
const ReaderArticle = lazy(() => import('./pages/reader/Article'))
const ReaderLibrary = lazy(() => import('./pages/reader/Library'))
const ReaderAccount = lazy(() => import('./pages/reader/Account'))
const ReaderAbout = lazy(() => import('./pages/reader/About'))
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
const Repository = lazy(() => import('./pages/team/Repository'))
const SourcePage = lazy(() => import('./pages/team/Source'))
const DataStatistics = lazy(() => import('./pages/team/DataStatistics'))
const DatasetPage = lazy(() => import('./pages/team/Dataset'))
const AnalysisPage = lazy(() => import('./pages/team/AnalysisPage'))
const Analysis = lazy(() => import('./pages/team/Analysis'))
const NoteEditor = lazy(() => import('./pages/team/NoteEditor'))
const Studio = lazy(() => import('./pages/team/Studio'))
const ArticleEditor = lazy(() => import('./pages/team/ArticleEditor'))
const Publishing = lazy(() => import('./pages/team/Publishing'))
const People = lazy(() => import('./pages/team/People'))
const WorkSessions = lazy(() => import('./pages/team/WorkSessions'))
const WorkSession = lazy(() => import('./pages/team/WorkSession'))
const Settings = lazy(() => import('./pages/team/Settings'))
const Section = lazy(() => import('./pages/team/Misc').then(m => ({ default: m.SectionPage })))

/**
 * Page positions. A new page starts at the top (or at its #section when the address has one); going back or forward
 * returns to where you were. Changing only the query (a filter, a tab) never jumps the page.
 */
const SCROLL = 'saire-scroll'
function ScrollToTop() {
  const { pathname, hash, key } = useLocation()
  const type = useNavigationType()
  const last = useRef(key)
  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
    const save = () => { try { const m = JSON.parse(sessionStorage.getItem(SCROLL) ?? '{}'); m[last.current] = window.scrollY; const k = Object.keys(m); if (k.length > 60) delete m[k[0]]; sessionStorage.setItem(SCROLL, JSON.stringify(m)) } catch { /* blocked */ } }
    window.addEventListener('pagehide', save)
    return () => { save(); window.removeEventListener('pagehide', save) }
  }, [key])
  useEffect(() => {
    last.current = key
    if (hash) {
      let tries = 0
      const go = () => { const el = document.getElementById(decodeURIComponent(hash.slice(1))); if (el) el.scrollIntoView(); else if (tries++ < 15) timer = window.setTimeout(go, 60) }
      let timer = window.setTimeout(go, 0)
      return () => window.clearTimeout(timer)
    }
    if (type === 'POP') {
      let y = 0
      try { y = Number((JSON.parse(sessionStorage.getItem(SCROLL) ?? '{}') as Record<string, number>)[key] ?? 0) } catch { /* blocked */ }
      if (y > 0) {
        // the page may still be loading: try for about a second until it is tall enough
        let tries = 0
        let timer = 0
        const go = () => { window.scrollTo(0, y); if (Math.abs(window.scrollY - y) > 4 && tries++ < 20) timer = window.setTimeout(go, 50) }
        go()
        return () => window.clearTimeout(timer)
      }
    }
    window.scrollTo(0, 0)
  }, [pathname, hash, key, type])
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
        <Route path='/forgot-password' element={<ForgotPassword />} />
        <Route path='/reset-password' element={<ResetPassword />} />
        <Route path='/reader/*' element={<Navigate to='/read' replace />} />
        <Route path='/read' element={<ReaderLayout />}>
          <Route index element={<ReaderHome />} />
          <Route path='latest' element={<ReaderBrowse />} />
          <Route path='topics' element={<ReaderTopics />} />
          <Route path='topics/:slug' element={<ReaderTopic />} />
          <Route path='investigations' element={<ReaderInvestigations />} />
          <Route path='investigations/:slug' element={<ReaderInvestigation />} />
          <Route path='search' element={<ReaderSearch />} />
          <Route path='a/:slug' element={<ReaderArticle />} />
          <Route path='library' element={<ReaderLibrary />} />
          <Route path='account' element={<ReaderAccount />} />
          <Route path='about' element={<ReaderAbout />} />
          <Route path='*' element={<NotFound />} />
        </Route>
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
            <Route path='*' element={<NotFound inApp />} />
          </Route>
          <Route path='repository' element={<Repository />} />
          <Route path='repository/:id' element={<SourcePage />} />
          <Route path='people' element={<People />} />
          <Route path='studio' element={<Studio />} />
          <Route path='publishing' element={<Publishing />} />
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
