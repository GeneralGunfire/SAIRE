import React, { useState } from 'react';
import { Check, Copy, Download, Save, X } from 'lucide-react';

interface CapturePreviewModalProps {
  open: boolean;
  dataUrl: string | null;
  width: number;
  height: number;
  defaultTitle: string;
  isDemo?: boolean;
  onCancel: () => void;
  onSave: (title: string) => Promise<void>;
}

export const CapturePreviewModal: React.FC<CapturePreviewModalProps> = ({
  open,
  dataUrl,
  width,
  height,
  defaultTitle,
  isDemo = false,
  onCancel,
  onSave,
}) => {
  const [title, setTitle] = useState(defaultTitle);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setTitle(defaultTitle);
      setCopied(false);
      setMessage(null);
      setError(null);
    }
  }, [open, defaultTitle]);

  if (!open || !dataUrl) return null;

  const handleCopy = async () => {
    setError(null);
    setMessage(null);
    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
      setMessage('Clipboard image copying is unsupported in this browser. Use Download PNG instead.');
      return;
    }
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setMessage('Clipboard image permission was blocked. Use Download PNG instead.');
    }
  };

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = dataUrl;
    const safeName = (title.trim() || 'work-session-capture')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-');
    a.download = `${safeName}.png`;
    a.click();
  };

  const handleSaveClick = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(title.trim() || defaultTitle);
    } catch (err) {
      setError((err as Error).message || 'Could not save capture to session.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="capture-preview-title"
    >
      <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="capture-preview-title" className="text-sm font-semibold text-slate-900">
              Capture Preview {isDemo ? '(DEMO)' : ''}
            </h2>
            <p className="text-xs text-slate-500">
              Shared screen + annotation layer ({width} x {height} px)
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 bg-slate-100 flex-1 overflow-auto flex items-center justify-center">
          <img
            src={dataUrl}
            alt="Captured shared screen with annotations"
            className="max-w-full max-h-[52vh] object-contain border border-slate-200 rounded-lg bg-white shadow-sm"
          />
        </div>

        <div className="p-5 border-t border-slate-200 space-y-4 bg-white">
          <div>
            <label htmlFor="capture-name-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              Capture Name
            </label>
            <input
              id="capture-name-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              className="w-full px-3.5 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {message && (
            <div className="px-3 py-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
              {message}
            </div>
          )}

          {error && (
            <div className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied Image' : 'Copy to Clipboard'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PNG</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveClick}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : isDemo ? 'Save to Demo Session' : 'Save to Session'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
