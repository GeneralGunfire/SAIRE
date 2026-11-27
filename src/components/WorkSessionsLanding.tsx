import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Clock,
  FileText,
  Film,
  Image as ImageIcon,
  LogIn,
  Monitor,
  PenTool,
  Plus,
  Search,
} from 'lucide-react';
import { formatSessionDuration, formatShortDate } from '../lib/api';
import type { WorkSessionSummary } from '../types/session';

interface WorkSessionsLandingProps {
  sessions: WorkSessionSummary[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  archiveOnlyMode?: boolean;
  onSearchChange: (q: string) => void;
  onStartSession: () => void;
  onJoinSession: () => void;
  onOpenDemo: () => void;
  onContinueSession: (sessionId: string) => void;
  onOpenArchive: (sessionId: string) => void;
}

export const WorkSessionsLanding: React.FC<WorkSessionsLandingProps> = ({
  sessions,
  loading,
  error,
  searchQuery,
  archiveOnlyMode = false,
  onSearchChange,
  onStartSession,
  onJoinSession,
  onOpenDemo,
  onContinueSession,
  onOpenArchive,
}) => {
  const [nowTick, setNowTick] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const activeSessions = sessions.filter((s) => s.status === 'LIVE' || s.status === 'WAITING');
  const completedSessions = sessions.filter((s) => s.status === 'COMPLETED');

  return (
    <main className="max-w-7xl mx-auto px-6 py-10 space-y-10">
      {/* Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-slate-200">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            {archiveOnlyMode ? 'Session Archive' : 'Work Sessions'}
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            {archiveOnlyMode
              ? 'Review completed work sessions, shared notes, action items, annotated captures, and screen-only recordings.'
              : 'Work together, share screens, annotate and save your progress.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenDemo}
            className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            Try Demo Mode
          </button>
          <button
            type="button"
            onClick={onJoinSession}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogIn className="w-4 h-4" />
            <span>Join Session</span>
          </button>
          <button
            type="button"
            onClick={onStartSession}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Start Session</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl">
          {error}
        </div>
      )}

      {/* Current Active Session(s) */}
      {!archiveOnlyMode && activeSessions.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Current Session</h2>
          <div className="space-y-3">
            {activeSessions.map((session) => {
              const partner = session.participants.find((p) => p.role === 'PARTNER');
              const host = session.participants.find((p) => p.role === 'HOST');
              const partnerDisplay = partner
                ? partner.displayName
                : host
                ? `Hosted by ${host.displayName} · Waiting for partner`
                : 'Waiting for partner';

              return (
                <div
                  key={session.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                        <span className="w-2 h-2 rounded-full bg-emerald-600" />
                        <span>{session.status === 'LIVE' ? 'Live' : 'Waiting'}</span>
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-xs text-slate-600">
                        Code {session.sessionCode}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-xs text-slate-600">
                        {formatSessionDuration(session.startedAt || session.createdAt, null, nowTick)}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold text-slate-900 truncate">
                      {session.title}
                    </h3>
                    <p className="text-xs text-slate-600">{partnerDisplay}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onContinueSession(session.id)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>Continue Session</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Recent Completed Sessions */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">
            {archiveOnlyMode ? 'Completed Sessions' : 'Recent Sessions'}
          </h2>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search title, notes, or partner..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {loading ? (
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-white">
            {[1, 2, 3].map((row) => (
              <div key={row} className="p-5 flex items-center justify-between gap-4 animate-pulse">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-56 bg-slate-200 rounded" />
                  <div className="h-3 w-80 bg-slate-100 rounded" />
                </div>
                <div className="h-4 w-24 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="border border-slate-200 rounded-xl bg-slate-50/70 p-10 text-center space-y-6">
            <div className="max-w-lg mx-auto space-y-2">
              <h3 className="text-base font-semibold text-slate-900">
                {searchQuery ? 'No matching sessions found' : 'No work sessions yet'}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {searchQuery
                  ? 'Try adjusting your search query for session title, notes, or participant names.'
                  : 'Start a collaborative session to share your laptop screen, draw temporary annotations together, write shared notes, and archive captures.'}
              </p>
            </div>

            {!searchQuery && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-3xl mx-auto text-left">
                  <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
                    <Monitor className="w-4 h-4 text-blue-600" />
                    <p className="text-xs font-semibold text-slate-900">Screen Sharing Only</p>
                    <p className="text-xs text-slate-600">
                      Share a display, window, or browser tab with zero camera or microphone prompts.
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
                    <PenTool className="w-4 h-4 text-blue-600" />
                    <p className="text-xs font-semibold text-slate-900">Live Annotations</p>
                    <p className="text-xs text-slate-600">
                      Draw freehand, highlight sections, place arrows, and add text notes over shared content.
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
                    <FileText className="w-4 h-4 text-blue-600" />
                    <p className="text-xs font-semibold text-slate-900">Permanent Archive</p>
                    <p className="text-xs text-slate-600">
                      Notes, action items, annotated screenshots, and recordings stay preserved after ending.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onStartSession}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Start Session</span>
                  </button>
                  <button
                    type="button"
                    onClick={onJoinSession}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Join Session</span>
                  </button>
                </div>
              </>
            )}
          </div>
        ) : completedSessions.length === 0 ? (
          <div className="border border-slate-200 rounded-xl bg-slate-50 p-8 text-center">
            <p className="text-sm text-slate-600">
              No completed sessions in your archive yet. End an active session to preserve its notes and captures here.
            </p>
          </div>
        ) : (
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white divide-y divide-slate-200">
            {completedSessions.map((session) => (
              <button
                key={session.id}
                type="button"
                onClick={() => onOpenArchive(session.id)}
                className="w-full text-left px-5 py-4 hover:bg-slate-50 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {session.title}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-xs font-medium text-slate-500">Completed</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span>{formatShortDate(session.startedAt || session.createdAt)}</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatSessionDuration(
                        session.startedAt || session.createdAt,
                        session.endedAt
                      )}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span>{session.participants.map((p) => p.displayName).join(' & ')}</span>
                  </div>
                </div>

                <div className="flex items-center gap-5 text-xs text-slate-600 shrink-0 tabular-nums">
                  <span className="inline-flex items-center gap-1.5" title="Session notes">
                    <FileText className="w-3.5 h-3.5 text-slate-400" />
                    <span>{session.noteCount} notes</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5" title="Saved captures">
                    <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
                    <span>{session.captureCount} captures</span>
                  </span>
                  {session.hasRecording && (
                    <span className="inline-flex items-center gap-1.5 text-blue-700 font-medium">
                      <Film className="w-3.5 h-3.5" />
                      <span>Recorded</span>
                    </span>
                  )}
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </main>
  );
};
