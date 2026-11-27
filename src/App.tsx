import { useCallback, useEffect, useState } from 'react';
import { AppHeader, type AppView } from './components/AppHeader';
import { IdentityModal } from './components/IdentityModal';
import { JoinSessionModal } from './components/JoinSessionModal';
import { SessionArchive } from './components/SessionArchive';
import { SessionWorkspace } from './components/SessionWorkspace';
import { StartSessionModal } from './components/StartSessionModal';
import { WorkSessionsLanding } from './components/WorkSessionsLanding';
import { api } from './lib/api';
import type { UserProfile, WorkSessionDetail, WorkSessionSummary } from './types/session';

function createDemoSession(userName: string): WorkSessionDetail {
  const now = Date.now();
  return {
    id: 'demo-session',
    ownerId: 'demo-user',
    title: 'Billing Pipeline Architecture Review (DEMO)',
    description: 'Local interactive preview of Work Sessions annotation, notes, and capture tools.',
    status: 'LIVE',
    sessionCode: 'DEMO-01',
    allowPartnerAnnotate: true,
    allowPartnerRecord: false,
    allowPartnerEditNotes: true,
    createdAt: now - 125_000,
    startedAt: now - 125_000,
    endedAt: null,
    summary: '',
    participants: [
      {
        id: 'demo-p1',
        sessionId: 'demo-session',
        userId: 'demo-user',
        displayName: userName,
        role: 'HOST',
        joinedAt: now - 125_000,
        lastSeenAt: now,
      },
    ],
    noteCount: 3,
    checklistTotal: 2,
    checklistCompleted: 1,
    captureCount: 0,
    hasRecording: false,
    notes: {
      sessionId: 'demo-session',
      updatedAt: now,
      updatedBy: 'demo-user',
      version: 1,
      blocks: [
        {
          id: 'demo-b1',
          type: 'h2',
          text: 'Review Agenda (Local Demo)',
        },
        {
          id: 'demo-b2',
          type: 'paragraph',
          text: 'Click **Annotate** in the toolbar to draw over the sample screen, then click **Capture** to preview and save a PNG snapshot.',
          timestampSec: 12,
        },
        {
          id: 'demo-b3',
          type: 'checklist',
          text: 'Verify webhook idempotency key constraint',
          checked: true,
        },
        {
          id: 'demo-b4',
          type: 'checklist',
          text: 'Confirm partial refund tax rounding rules',
          checked: false,
        },
      ],
    },
    annotations: [
      {
        id: 'demo-ann-1',
        sessionId: 'demo-session',
        authorId: 'demo-user',
        authorName: userName,
        type: 'rect',
        color: '#2563EB',
        strokeWidth: 0.0042,
        start: { x: 0.29, y: 0.295 },
        end: { x: 0.472, y: 0.46 },
        createdAt: now - 60_000,
      },
      {
        id: 'demo-ann-2',
        sessionId: 'demo-session',
        authorId: 'demo-user',
        authorName: userName,
        type: 'text',
        color: '#DC2626',
        strokeWidth: 0.0042,
        start: { x: 0.3, y: 0.19 },
        text: 'Check retry backoff here',
        createdAt: now - 45_000,
      },
    ],
    captures: [],
    recordings: [],
    events: [
      {
        id: 'demo-ev-1',
        sessionId: 'demo-session',
        type: 'SESSION_CREATED',
        actorId: 'demo-user',
        actorName: userName,
        message: 'Local Demo Mode initialized (no remote partner connected)',
        sessionTimestampSec: 0,
        createdAt: now - 125_000,
      },
    ],
  };
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [view, setView] = useState<AppView>('landing');
  const [archiveTabOnly, setArchiveTabOnly] = useState(false);

  const [sessions, setSessions] = useState<WorkSessionSummary[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [activeSessionDetail, setActiveSessionDetail] = useState<WorkSessionDetail | null>(null);
  const [demoArchiveDetail, setDemoArchiveDetail] = useState<WorkSessionDetail | null>(null);

  const [identityModalOpen, setIdentityModalOpen] = useState(false);
  const [pendingActionAfterIdentity, setPendingActionAfterIdentity] = useState<
    'start' | 'join' | null
  >(null);
  const [startModalOpen, setStartModalOpen] = useState(false);
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [joinInitialCode, setJoinInitialCode] = useState('');

  const updateUrlParam = useCallback((key: 'session' | 'archive' | null, val?: string) => {
    const url = new URL(window.location.href);
    url.searchParams.delete('session');
    url.searchParams.delete('archive');
    url.searchParams.delete('join');
    if (key && val) {
      url.searchParams.set(key, val);
    }
    window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''));
  }, []);

  const loadSessions = useCallback(async (q = '') => {
    setLoadingSessions(true);
    setSessionsError(null);
    try {
      const list = await api.listSessions(q);
      setSessions(list);
    } catch (err) {
      setSessionsError((err as Error).message || 'Could not load sessions.');
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  const openLiveWorkspace = useCallback(
    async (sessionId: string) => {
      try {
        const detail = await api.getSession(sessionId);
        if (detail.status === 'COMPLETED') {
          setActiveSessionDetail(detail);
          setView('archive');
          updateUrlParam('archive', detail.id);
        } else {
          setActiveSessionDetail(detail);
          setView('workspace');
          updateUrlParam('session', detail.id);
        }
      } catch (err) {
        setSessionsError((err as Error).message || 'Could not open work session.');
        setView('landing');
        updateUrlParam(null);
      }
    },
    [updateUrlParam]
  );

  const openSessionArchive = useCallback(
    async (sessionId: string) => {
      try {
        const detail = await api.getSession(sessionId);
        setActiveSessionDetail(detail);
        setView('archive');
        updateUrlParam('archive', detail.id);
      } catch (err) {
        setSessionsError((err as Error).message || 'Could not open session archive.');
        setView('landing');
        updateUrlParam(null);
      }
    },
    [updateUrlParam]
  );

  // Bootstrap auth and deep-links (?join=, ?session=, ?archive=)
  useEffect(() => {
    const init = async () => {
      try {
        const me = await api.getMe();
        setUser(me.user);

        const params = new URLSearchParams(window.location.search);
        const joinCode = params.get('join');
        const sessionParam = params.get('session');
        const archiveParam = params.get('archive');

        if (me.user) {
          await loadSessions('');
          if (sessionParam) {
            await openLiveWorkspace(sessionParam);
          } else if (archiveParam) {
            await openSessionArchive(archiveParam);
          }
        }

        if (joinCode) {
          setJoinInitialCode(joinCode.toUpperCase());
          setJoinModalOpen(true);
        }
      } finally {
        setAuthReady(true);
      }
    };
    void init();
  }, [loadSessions, openLiveWorkspace, openSessionArchive]);

  // Debounced search query refresh
  useEffect(() => {
    if (!authReady || !user) return;
    const t = window.setTimeout(() => {
      void loadSessions(searchQuery);
    }, 200);
    return () => window.clearTimeout(t);
  }, [authReady, loadSessions, searchQuery, user]);

  const handleSaveIdentity = async (name: string, email: string, newIdentity: boolean) => {
    const res = await api.signIn(name, email, newIdentity);
    setUser(res.user);
    await loadSessions(searchQuery);
    if (pendingActionAfterIdentity === 'start') {
      setPendingActionAfterIdentity(null);
      setStartModalOpen(true);
    } else if (pendingActionAfterIdentity === 'join') {
      setPendingActionAfterIdentity(null);
      setJoinModalOpen(true);
    }
  };

  const handleEnsureUserForJoin = async (name: string): Promise<UserProfile> => {
    const res = await api.signIn(name, '', false);
    setUser(res.user);
    return res.user;
  };

  const handleRequestStartSession = () => {
    if (!user) {
      setPendingActionAfterIdentity('start');
      setIdentityModalOpen(true);
      return;
    }
    setStartModalOpen(true);
  };

  const handleRequestJoinSession = () => {
    setJoinInitialCode('');
    setJoinModalOpen(true);
  };

  const handleOpenDemo = () => {
    const demoName = user?.name || 'Local Reviewer';
    setDemoArchiveDetail(null);
    setActiveSessionDetail(createDemoSession(demoName));
    setView('demo');
    updateUrlParam(null);
  };

  const handleBackToLanding = () => {
    setView('landing');
    setArchiveTabOnly(false);
    setActiveSessionDetail(null);
    setDemoArchiveDetail(null);
    updateUrlParam(null);
    if (user) {
      void loadSessions(searchQuery);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-sm text-slate-500">Loading Work Sessions...</div>
      </div>
    );
  }

  // Live or Demo Workspace full-viewport view
  if ((view === 'workspace' || view === 'demo') && activeSessionDetail) {
    const workspaceUser: UserProfile = user || { id: 'demo-user', name: 'Local Reviewer' };
    return (
      <SessionWorkspace
        mode={view === 'demo' ? 'demo' : 'live'}
        initialSession={activeSessionDetail}
        currentUser={workspaceUser}
        onExitToOverview={handleBackToLanding}
        onSessionCompleted={(completedId) => {
          if (view === 'demo') {
            setDemoArchiveDetail({
              ...activeSessionDetail,
              status: 'COMPLETED',
              endedAt: Date.now(),
              summary: 'Local Demo Mode preview archived for review.',
            });
            setView('archive');
          } else {
            void openSessionArchive(completedId);
          }
        }}
      />
    );
  }

  // Archive detail view (live or demo)
  if (view === 'archive' && (activeSessionDetail || demoArchiveDetail)) {
    const archiveTarget = demoArchiveDetail || activeSessionDetail!;
    const archiveUser: UserProfile = user || { id: 'demo-user', name: 'Local Reviewer' };
    return (
      <div className="min-h-screen bg-white text-slate-900">
        <AppHeader
          currentView="archive"
          user={user}
          onNavigateLanding={handleBackToLanding}
          onNavigateArchiveList={() => {
            setArchiveTabOnly(true);
            setView('landing');
            setActiveSessionDetail(null);
            setDemoArchiveDetail(null);
            updateUrlParam(null);
          }}
          onOpenDemo={handleOpenDemo}
          onOpenStartSession={handleRequestStartSession}
          onOpenIdentity={() => setIdentityModalOpen(true)}
        />
        <SessionArchive
          session={archiveTarget}
          currentUser={archiveUser}
          isDemo={Boolean(demoArchiveDetail)}
          onBack={handleBackToLanding}
        />
      </div>
    );
  }

  // Landing / Overview / Archive Directory view
  return (
    <div className="min-h-screen bg-white text-slate-900">
      <AppHeader
        currentView={archiveTabOnly ? 'archive' : 'landing'}
        user={user}
        onNavigateLanding={() => {
          setArchiveTabOnly(false);
          setView('landing');
          updateUrlParam(null);
        }}
        onNavigateArchiveList={() => {
          setArchiveTabOnly(true);
          setView('landing');
          updateUrlParam(null);
        }}
        onOpenDemo={handleOpenDemo}
        onOpenStartSession={handleRequestStartSession}
        onOpenIdentity={() => setIdentityModalOpen(true)}
      />

      <WorkSessionsLanding
        sessions={sessions}
        loading={loadingSessions}
        error={sessionsError}
        searchQuery={searchQuery}
        archiveOnlyMode={archiveTabOnly}
        onSearchChange={setSearchQuery}
        onStartSession={handleRequestStartSession}
        onJoinSession={handleRequestJoinSession}
        onOpenDemo={handleOpenDemo}
        onContinueSession={(id) => void openLiveWorkspace(id)}
        onOpenArchive={(id) => void openSessionArchive(id)}
      />

      <IdentityModal
        open={identityModalOpen}
        currentUser={user}
        onClose={() => {
          setIdentityModalOpen(false);
          setPendingActionAfterIdentity(null);
        }}
        onSave={handleSaveIdentity}
      />

      <StartSessionModal
        open={startModalOpen}
        onClose={() => setStartModalOpen(false)}
        onEnterWorkspace={(s) => {
          setStartModalOpen(false);
          void openLiveWorkspace(s.id);
        }}
        onCancelled={(cancelledId) => {
          setSessions((prev) => prev.filter((s) => s.id !== cancelledId));
        }}
      />

      <JoinSessionModal
        open={joinModalOpen}
        initialCode={joinInitialCode}
        currentUser={user}
        onEnsureUser={handleEnsureUserForJoin}
        onClose={() => setJoinModalOpen(false)}
        onJoinedWorkspace={(s) => void openLiveWorkspace(s.id)}
        onOpenArchive={(id) => void openSessionArchive(id)}
      />
    </div>
  );
}
