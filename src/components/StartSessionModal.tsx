import React, { useEffect, useState } from 'react';
import { Check, Copy, Link2, Shield, X, ArrowRight, Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import type { WorkSessionSummary } from '../types/session';

interface StartSessionModalProps {
  open: boolean;
  onClose: () => void;
  onEnterWorkspace: (session: WorkSessionSummary) => void;
  onCancelled: (sessionId: string) => void;
}

export const StartSessionModal: React.FC<StartSessionModalProps> = ({
  open,
  onClose,
  onEnterWorkspace,
  onCancelled,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [allowPartnerAnnotate, setAllowPartnerAnnotate] = useState(true);
  const [allowPartnerEditNotes, setAllowPartnerEditNotes] = useState(true);
  const [allowPartnerRecord, setAllowPartnerRecord] = useState(true);

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdSession, setCreatedSession] = useState<WorkSessionSummary | null>(null);
  const [copiedType, setCopiedType] = useState<'link' | 'code' | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Poll lightly every 2.5s while waiting inside the invite modal to show live partner join status
  useEffect(() => {
    if (!open || !createdSession) return;
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const detail = await api.getSession(createdSession.id);
        if (!active) return;
        setCreatedSession(detail);
      } catch {
        // ignore transient poll error
      }
    }, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [open, createdSession]);

  if (!open) return null;

  const inviteUrl = createdSession
    ? `${window.location.origin}/?join=${encodeURIComponent(createdSession.sessionCode)}`
    : '';

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (trimmed.length < 2) {
      setError('Please enter a session name (at least 2 characters).');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const session = await api.createSession({
        title: trimmed,
        description: description.trim(),
        allowPartnerAnnotate,
        allowPartnerEditNotes,
        allowPartnerRecord,
      });
      setCreatedSession(session);
    } catch (err) {
      setError((err as Error).message || 'Failed to create work session.');
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async (kind: 'link' | 'code', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType(null), 2000);
    } catch {
      setError('Clipboard copy failed. Please copy the code manually.');
    }
  };

  const handleCancelSession = async () => {
    if (!createdSession) {
      onClose();
      return;
    }
    setCancelling(true);
    try {
      await api.deleteSession(createdSession.id);
      const id = createdSession.id;
      setCreatedSession(null);
      setTitle('');
      setDescription('');
      onCancelled(id);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Could not cancel session.');
    } finally {
      setCancelling(false);
    }
  };

  const handleResetAndClose = () => {
    setCreatedSession(null);
    setTitle('');
    setDescription('');
    setError(null);
    onClose();
  };

  const partnerJoined = createdSession
    ? createdSession.participants.find((p) => p.role === 'PARTNER')
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="start-session-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="start-session-title" className="text-base font-semibold text-slate-900">
              {createdSession ? 'Invite Your Partner' : 'Start Work Session'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {createdSession
                ? 'Share the link or code below so your partner can join.'
                : 'Two-person screen collaboration workspace without camera or audio.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!createdSession ? (
          <form onSubmit={handleCreate} className="p-6 space-y-5">
            <div>
              <label htmlFor="session-name-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Session Name
              </label>
              <input
                id="session-name-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Q4 Product Architecture Review"
                maxLength={120}
                autoFocus
                required
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="session-desc-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Description (optional)
              </label>
              <textarea
                id="session-desc-input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Goals or documents to review together..."
                rows={2}
                maxLength={500}
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 resize-none"
              />
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <Shield className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
                <span>Partner Permissions</span>
              </div>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-xs text-slate-700">Allow partner to draw annotations</span>
                <input
                  type="checkbox"
                  checked={allowPartnerAnnotate}
                  onChange={(e) => setAllowPartnerAnnotate(e.target.checked)}
                  className="h-4 w-4 accent-blue-600 rounded"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-xs text-slate-700">Allow partner to edit session notes</span>
                <input
                  type="checkbox"
                  checked={allowPartnerEditNotes}
                  onChange={(e) => setAllowPartnerEditNotes(e.target.checked)}
                  className="h-4 w-4 accent-blue-600 rounded"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-xs text-slate-700">Allow partner to start screen-only recording</span>
                <input
                  type="checkbox"
                  checked={allowPartnerRecord}
                  onChange={(e) => setAllowPartnerRecord(e.target.checked)}
                  className="h-4 w-4 accent-blue-600 rounded"
                />
              </label>
            </div>

            {error && (
              <div className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {error}
              </div>
            )}

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {creating ? 'Creating Session...' : 'Create Session'}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-6 space-y-5">
            <div className="border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">Session Code</span>
                <span className="text-xs text-slate-500">Max 2 participants</span>
              </div>
              <div className="flex items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-3.5 py-2.5">
                <span className="font-mono text-base font-semibold tracking-wider text-slate-900">
                  {createdSession.sessionCode}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('code', createdSession.sessionCode)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedType === 'code' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Code</span>
                    </>
                  )}
                </button>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-600 mb-1.5">
                  Invitation Link
                </span>
                <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="text-xs text-slate-700 truncate font-mono">{inviteUrl}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('link', inviteUrl)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedType === 'link' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Link Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Connection / Waiting state */}
            <div className="flex items-center justify-between px-4 py-3 border border-slate-200 rounded-lg bg-white">
              {partnerJoined ? (
                <div className="flex items-center gap-2.5 text-sm text-emerald-700 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                  <span>{partnerJoined.displayName} joined the session</span>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 text-sm text-slate-600">
                  <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
                  <span>Waiting for partner to join...</span>
                </div>
              )}
              <span className="text-xs font-mono text-slate-500">
                {createdSession.participants.length}/2 connected
              </span>
            </div>

            {error && (
              <div className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {error}
              </div>
            )}

            <div className="pt-1 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={cancelling}
                onClick={handleCancelSession}
                className="px-4 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
              >
                {cancelling ? 'Cancelling...' : 'Cancel Session'}
              </button>

              <button
                type="button"
                onClick={() => {
                  const s = createdSession;
                  setCreatedSession(null);
                  setTitle('');
                  setDescription('');
                  onEnterWorkspace(s);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
              >
                <span>Open Session Workspace</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
