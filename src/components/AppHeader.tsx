import React from 'react';
import { Monitor, User } from 'lucide-react';
import type { UserProfile } from '../types/session';

export type AppView = 'landing' | 'workspace' | 'archive' | 'demo';

interface AppHeaderProps {
  currentView: AppView;
  user: UserProfile | null;
  onNavigateLanding: () => void;
  onNavigateArchiveList: () => void;
  onOpenDemo: () => void;
  onOpenStartSession: () => void;
  onOpenIdentity: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  currentView,
  user,
  onNavigateLanding,
  onNavigateArchiveList,
  onOpenDemo,
  onOpenStartSession,
  onOpenIdentity,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={onNavigateLanding}
          className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          <Monitor className="w-5 h-5 text-blue-600" aria-hidden="true" />
          <span>Work Sessions</span>
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={onNavigateLanding}
            className={`py-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-slate-900 ${
              currentView === 'landing'
                ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-blue-600'
                : ''
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={onNavigateArchiveList}
            className={`py-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-slate-900 ${
              currentView === 'archive'
                ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-blue-600'
                : ''
            }`}
          >
            Session Archive
          </button>
          <button
            type="button"
            onClick={onOpenDemo}
            className={`py-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-slate-900 ${
              currentView === 'demo'
                ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-blue-600'
                : ''
            }`}
          >
            Demo Mode
          </button>
        </nav>

        {/* Zone 3: Identity + Primary CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenIdentity}
            className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Manage your workspace display name"
          >
            <User className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span className="max-w-[140px] truncate">{user ? user.name : 'Set Name'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenStartSession}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            Start Session
          </button>
        </div>
      </div>
    </header>
  );
};
