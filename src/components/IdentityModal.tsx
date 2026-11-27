import React, { useState } from 'react';
import { X, UserCheck } from 'lucide-react';
import type { UserProfile } from '../types/session';

interface IdentityModalProps {
  open: boolean;
  currentUser: UserProfile | null;
  title?: string;
  subtitle?: string;
  allowClose?: boolean;
  onClose: () => void;
  onSave: (name: string, email: string, newIdentity: boolean) => Promise<void>;
}

export const IdentityModal: React.FC<IdentityModalProps> = ({
  open,
  currentUser,
  title = 'Workspace Profile',
  subtitle = 'Your display name identifies you to your partner inside active sessions and the session archive.',
  allowClose = true,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(currentUser?.name || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent, asNewIdentity = false) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError('Please enter a name with at least 2 characters.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(trimmed, email.trim(), asNewIdentity);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Could not save workspace profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="identity-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="identity-modal-title" className="text-base font-semibold text-slate-900">
            {title}
          </h2>
          {allowClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={(e) => handleSubmit(e, false)} className="p-6 space-y-4">
          <p className="text-sm text-slate-600 leading-relaxed">{subtitle}</p>

          <div>
            <label htmlFor="ws-user-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Display Name
            </label>
            <input
              id="ws-user-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Alex Rivera"
              maxLength={60}
              autoFocus
              required
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="ws-user-email" className="block text-xs font-medium text-slate-700 mb-1.5">
              Email (optional)
            </label>
            <input
              id="ws-user-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@company.com"
              maxLength={120}
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          {error && (
            <div className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            {currentUser ? (
              <button
                type="button"
                disabled={saving}
                onClick={(e) => handleSubmit(e, true)}
                className="px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                title="Create a separate session participant identity in this browser tab"
              >
                Switch to New Participant
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              {allowClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{saving ? 'Saving...' : 'Continue'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
