import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, AlertCircle, X, Search } from 'lucide-react';
import { api } from '../lib/api';
import type { SessionLookupResult, UserProfile, WorkSessionSummary } from '../types/session';

interface JoinSessionModalProps {
  open: boolean;
  initialCode?: string;
  currentUser: UserProfile | null;
  onEnsureUser: (name: string) => Promise<UserProfile>;
  onClose: () => void;
  onJoinedWorkspace: (session: WorkSessionSummary) => void;
  onOpenArchive: (sessionId: string) => void;
}

export const JoinSessionModal: React.FC<JoinSessionModalProps> = ({
  open,
  initialCode = '',
  currentUser,
  onEnsureUser,
  onClose,
  onJoinedWorkspace,
  onOpenArchive,
}) => {
  const [code, setCode] = useState(initialCode);
  const [displayName, setDisplayName] = useState(currentUser?.name || '');
  const [lookup, setLookup] = useState<SessionLookupResult | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && initialCode) {
      setCode(initialCode.toUpperCase());
      void handleLookup(initialCode.toUpperCase());
    }
  }, [open, initialCode]);

  useEffect(() => {
    if (currentUser?.name && !displayName) {
      setDisplayName(currentUser.name);
    }
  }, [currentUser, displayName]);

  if (!open) return null;

  const handleLookup = async (rawCode: string) => {
    const cleaned = rawCode.trim().toUpperCase();
    if (cleaned.length < 4) {
      setError('Enter a valid session code (e.g. ABC-123).');
      return;
    }
    setLookingUp(true);
    setError(null);
    setLookup(null);
    try {
      const res = await api.lookupSession(cleaned);
      setLookup(res);
    } catch (err) {
      setError((err as Error).message || 'Could not find a session with that code.');
    } finally {
      setLookingUp(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanedCode = code.trim().toUpperCase();
    if (!cleanedCode) {
      setError('Enter a session code to join.');
      return;
    }

    if (!currentUser && displayName.trim().length < 2) {
      setError('Please enter your display name before joining.');
      return;
    }

    setJoining(true);
    try {
      if (!currentUser || (displayName.trim() && displayName.trim() !== currentUser.name)) {
        await onEnsureUser(displayName.trim());
      }
      const res = await api.joinSession({ code: cleanedCode });
      if (res.redirectArchive) {
        onOpenArchive(res.session.id);
      } else {
        onJoinedWorkspace(res.session);
      }
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Failed to join session.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-session-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="join-session-title" className="text-base font-semibold text-slate-900">
              Join Work Session
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter the session code shared by your partner.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleJoin} className="p-6 space-y-4">
          <div>
            <label htmlFor="join-code-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              Session Code
            </label>
            <div className="flex items-center gap-2">
              <input
                id="join-code-input"
                type="text"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  setLookup(null);
                  setError(null);
                }}
                placeholder="ABC-123"
                maxLength={16}
                autoFocus
                className="flex-1 px-3.5 py-2.5 text-sm font-mono uppercase tracking-wider text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
              <button
                type="button"
                disabled={lookingUp || code.trim().length < 4}
                onClick={() => handleLookup(code)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{lookingUp ? 'Checking...' : 'Verify'}</span>
              </button>
            </div>
          </div>

          {lookup && (
            <div className="p-4 border border-slate-200 bg-slate-50 rounded-lg space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900 truncate">{lookup.title}</span>
                <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
                  {lookup.status === 'COMPLETED'
                    ? 'Completed'
                    : `${lookup.participantCount}/${lookup.maxParticipants} participants`}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Host: {lookup.hostName}
                {lookup.description ? ` · ${lookup.description}` : ''}
              </p>
              {lookup.status === 'COMPLETED' ? (
                <div className="pt-1 flex items-center gap-1.5 text-xs text-amber-700">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {lookup.alreadyMember
                      ? 'This session has ended. Joining will open its Session Archive.'
                      : 'This session has already ended.'}
                  </span>
                </div>
              ) : lookup.participantCount >= lookup.maxParticipants && !lookup.alreadyMember ? (
                <div className="pt-1 flex items-center gap-1.5 text-xs text-red-700">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Session is full (2/2 participants).</span>
                </div>
              ) : (
                <div className="pt-1 flex items-center gap-1.5 text-xs text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {lookup.alreadyMember ? 'Ready to reconnect to this session.' : 'Ready to join.'}
                  </span>
                </div>
              )}
            </div>
          )}

          <div>
            <label htmlFor="join-name-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              Your Display Name
            </label>
            <input
              id="join-name-input"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Sam Patel"
              maxLength={60}
              required
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          {error && (
            <div className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                joining ||
                (lookup !== null &&
                  lookup.status !== 'COMPLETED' &&
                  lookup.participantCount >= lookup.maxParticipants &&
                  !lookup.alreadyMember)
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              <span>{joining ? 'Joining...' : 'Join Session'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
