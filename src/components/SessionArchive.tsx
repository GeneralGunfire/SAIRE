import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Copy,
  Download,
  Edit3,
  Film,
  Image as ImageIcon,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  api,
  formatDateTime,
  formatDurationSeconds,
  formatSessionDuration,
  formatShortDate,
} from '../lib/api';
import type {
  NoteBlock,
  SessionCapture,
  UserProfile,
  WorkSessionDetail,
} from '../types/session';
import { SessionNotesEditor, type NotesSaveStatus } from './SessionNotesEditor';

interface SessionArchiveProps {
  session: WorkSessionDetail;
  currentUser: UserProfile;
  isDemo?: boolean;
  onBack: () => void;
}

export const SessionArchive: React.FC<SessionArchiveProps> = ({
  session: initialSession,
  currentUser,
  isDemo = false,
  onBack,
}) => {
  const [session, setSession] = useState<WorkSessionDetail>(initialSession);
  const [notesBlocks, setNotesBlocks] = useState<NoteBlock[]>(
    initialSession.notes.blocks.length > 0
      ? initialSession.notes.blocks
      : [{ id: crypto.randomUUID(), type: 'paragraph', text: '' }]
  );
  const [saveStatus, setSaveStatus] = useState<NotesSaveStatus>('saved');

  const [summaryText, setSummaryText] = useState(initialSession.summary || '');
  const [editingSummary, setEditingSummary] = useState(false);
  const [savingSummary, setSavingSummary] = useState(false);

  const [captureUrls, setCaptureUrls] = useState<Record<string, string>>({});
  const [recordingUrls, setRecordingUrls] = useState<Record<string, string>>({});
  const [lightboxCapture, setLightboxCapture] = useState<SessionCapture | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null);

  const videoPlayerRef = useRef<HTMLVideoElement | null>(null);
  const notesSaveTimerRef = useRef<number | null>(null);

  const isHost = session.ownerId === currentUser.id;
  const canEditNotes = isDemo || isHost || session.allowPartnerEditNotes;

  useEffect(() => {
    setSession(initialSession);
    setNotesBlocks(
      initialSession.notes.blocks.length > 0
        ? initialSession.notes.blocks
        : [{ id: crypto.randomUUID(), type: 'paragraph', text: '' }]
    );
    setSummaryText(initialSession.summary || '');
  }, [initialSession]);

  // Fetch protected capture images and recording videos into object URLs
  useEffect(() => {
    if (isDemo) return;
    let active = true;

    for (const cap of session.captures) {
      if (cap.imageUrl.startsWith('data:') || captureUrls[cap.id]) continue;
      api
        .fetchProtectedBlob(cap.imageUrl)
        .then((blob) => {
          if (!active) return;
          const url = URL.createObjectURL(blob);
          setCaptureUrls((prev) => ({ ...prev, [cap.id]: url }));
        })
        .catch(() => {
          // ignore
        });
    }

    for (const rec of session.recordings) {
      if (recordingUrls[rec.id]) continue;
      api
        .fetchProtectedBlob(rec.videoUrl)
        .then((blob) => {
          if (!active) return;
          const url = URL.createObjectURL(blob);
          setRecordingUrls((prev) => ({ ...prev, [rec.id]: url }));
        })
        .catch(() => {
          // ignore
        });
    }

    return () => {
      active = false;
    };
  }, [captureUrls, isDemo, recordingUrls, session.captures, session.recordings]);

  const handleNotesChange = (nextBlocks: NoteBlock[]) => {
    setNotesBlocks(nextBlocks);
    if (isDemo) {
      setSaveStatus('saved');
      return;
    }
    setSaveStatus(navigator.onLine ? 'saving' : 'offline');
    if (notesSaveTimerRef.current) window.clearTimeout(notesSaveTimerRef.current);
    notesSaveTimerRef.current = window.setTimeout(async () => {
      try {
        await api.saveNotes(session.id, nextBlocks);
        setSaveStatus('saved');
      } catch {
        setSaveStatus('error');
      }
    }, 450);
  };

  const handleSaveSummary = async () => {
    if (isDemo) {
      setSession((prev) => ({ ...prev, summary: summaryText.trim() }));
      setEditingSummary(false);
      return;
    }
    setSavingSummary(true);
    try {
      const updated = await api.updateSession(session.id, { summary: summaryText.trim() });
      setSession((prev) => ({ ...prev, summary: updated.summary }));
      setEditingSummary(false);
    } finally {
      setSavingSummary(false);
    }
  };

  const handleCopyCapture = async (cap: SessionCapture) => {
    setClipboardNotice(null);
    const src = cap.imageUrl.startsWith('data:') ? cap.imageUrl : captureUrls[cap.id];
    if (!src) return;
    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
      setClipboardNotice('Clipboard image copying is unsupported in this browser. Use Download instead.');
      return;
    }
    try {
      const res = await fetch(src);
      const blob = await res.blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopiedId(cap.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setClipboardNotice('Clipboard copy was blocked by the browser. Use Download PNG instead.');
    }
  };

  const handleRenameCapture = async (captureId: string) => {
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    if (!isDemo) {
      await api.renameCapture(session.id, captureId, trimmed);
    }
    setSession((prev) => ({
      ...prev,
      captures: prev.captures.map((c) => (c.id === captureId ? { ...c, title: trimmed } : c)),
    }));
    setRenamingId(null);
  };

  const handleDeleteCapture = async (captureId: string) => {
    if (!isDemo) {
      await api.deleteCapture(session.id, captureId);
    }
    setSession((prev) => ({
      ...prev,
      captures: prev.captures.filter((c) => c.id !== captureId),
    }));
    setConfirmDeleteId(null);
    if (lightboxCapture?.id === captureId) {
      setLightboxCapture(null);
    }
  };

  const handleSeekRecording = (sec: number) => {
    const videoEl = videoPlayerRef.current;
    if (!videoEl) return;
    videoEl.currentTime = sec;
    videoEl.play().catch(() => {
      // user can press play manually
    });
    videoEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const durationStr = formatSessionDuration(
    session.startedAt || session.createdAt,
    session.endedAt || session.createdAt
  );

  return (
    <div className="max-w-7xl mx-auto px-6 py-8 space-y-8">
      {/* Breadcrumb & Header */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Work Sessions</span>
        </button>

        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-6 border-b border-slate-200">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">{session.title}</h1>
              {isDemo ? (
                <span className="px-2 py-0.5 text-[11px] font-semibold text-amber-800 bg-amber-100 border border-amber-300 rounded">
                  DEMO ARCHIVE
                </span>
              ) : (
                <span className="text-xs font-medium text-slate-500">
                  Session Archive · Completed
                </span>
              )}
            </div>

            {session.description && (
              <p className="text-sm text-slate-600 max-w-2xl">{session.description}</p>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 pt-1">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>{formatShortDate(session.startedAt || session.createdAt)}</span>
              </span>
              <span className="text-slate-300">·</span>
              <span className="inline-flex items-center gap-1.5 font-mono">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>Duration {durationStr}</span>
              </span>
              <span className="text-slate-300">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-slate-400" />
                <span>{session.participants.map((p) => p.displayName).join(' & ')}</span>
              </span>
              {session.endedAt && (
                <>
                  <span className="text-slate-300">·</span>
                  <span>Ended {formatDateTime(session.endedAt)}</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Session Summary */}
      <section className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Session Summary</h2>
          {canEditNotes && !editingSummary && (
            <button
              type="button"
              onClick={() => setEditingSummary(true)}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{session.summary ? 'Edit summary' : 'Add summary'}</span>
            </button>
          )}
        </div>

        {editingSummary ? (
          <div className="space-y-2.5">
            <textarea
              value={summaryText}
              onChange={(e) => setSummaryText(e.target.value)}
              rows={3}
              placeholder="Summarize key decisions, outcomes, and next steps..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setSummaryText(session.summary || '');
                  setEditingSummary(false);
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingSummary}
                onClick={handleSaveSummary}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
              >
                {savingSummary ? 'Saving...' : 'Save Summary'}
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-600 leading-relaxed">
            {session.summary || 'No summary added yet. Add a brief summary for quick reference.'}
          </p>
        )}
      </section>

      {/* Main 2-column Archive Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 7 cols: Notes & Action Items + Recording */}
        <div className="lg:col-span-7 space-y-8">
          {/* Screen-Only Recording Playback (if present) */}
          {session.recordings.length > 0 && (
            <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Film className="w-4 h-4 text-slate-600" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Screen-Only Recording
                  </h2>
                </div>
                <span className="text-xs font-mono text-slate-500">
                  {formatDurationSeconds(session.recordings[0].durationSec)}
                </span>
              </div>

              <div className="p-4 space-y-4">
                {session.recordings.map((rec, idx) => {
                  const src = recordingUrls[rec.id];
                  return (
                    <div key={rec.id} className="space-y-2.5">
                      <div className="aspect-video bg-slate-900/5 border border-slate-200 rounded-lg overflow-hidden flex items-center justify-center">
                        {src ? (
                          <video
                            ref={idx === 0 ? videoPlayerRef : undefined}
                            src={src}
                            controls
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <span className="text-xs text-slate-500">Loading recording...</span>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>
                          {rec.title} · Recorded by {rec.recordedByName}
                        </span>
                        {src && (
                          <a
                            href={src}
                            download={`${rec.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.webm`}
                            className="inline-flex items-center gap-1.5 font-medium text-blue-600 hover:text-blue-700"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download WebM</span>
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Session Notes & Action Items */}
          <section className="border border-slate-200 rounded-xl bg-white overflow-hidden flex flex-col min-h-[420px]">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Session Notes & Action Items
              </h2>
              <span className="text-xs text-slate-500">
                {session.recordings.length > 0
                  ? 'Click any timestamp to jump to that moment'
                  : 'Autosaved to archive'}
              </span>
            </div>
            <div className="flex-1 min-h-[360px]">
              <SessionNotesEditor
                blocks={notesBlocks}
                canEdit={canEditNotes}
                saveStatus={saveStatus}
                isLive={false}
                hasRecording={session.recordings.length > 0}
                onChangeBlocks={handleNotesChange}
                onSeekTimestamp={handleSeekRecording}
              />
            </div>
          </section>
        </div>

        {/* Right 5 cols: Saved Captures Gallery + Session Timeline */}
        <div className="lg:col-span-5 space-y-8">
          {/* Captures Gallery */}
          <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-slate-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Saved Captures ({session.captures.length})
                </h2>
              </div>
            </div>

            {clipboardNotice && (
              <div className="mx-4 mt-3 px-3 py-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
                {clipboardNotice}
              </div>
            )}

            <div className="p-4 space-y-3">
              {session.captures.length === 0 ? (
                <div className="py-10 text-center space-y-1">
                  <p className="text-sm font-medium text-slate-700">No screenshots saved</p>
                  <p className="text-xs text-slate-500">
                    Captures taken during the session appear here with annotations preserved.
                  </p>
                </div>
              ) : (
                session.captures.map((cap) => {
                  const src = cap.imageUrl.startsWith('data:')
                    ? cap.imageUrl
                    : captureUrls[cap.id];
                  return (
                    <div
                      key={cap.id}
                      className="border border-slate-200 rounded-lg overflow-hidden bg-white"
                    >
                      <button
                        type="button"
                        onClick={() => setLightboxCapture(cap)}
                        className="w-full aspect-video bg-slate-100 flex items-center justify-center overflow-hidden cursor-zoom-in"
                      >
                        {src ? (
                          <img
                            src={src}
                            alt={cap.title}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <span className="text-xs text-slate-400">Loading...</span>
                        )}
                      </button>

                      <div className="p-3 space-y-2">
                        {renamingId === cap.id ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void handleRenameCapture(cap.id);
                                if (e.key === 'Escape') setRenamingId(null);
                              }}
                              autoFocus
                              className="flex-1 px-2.5 py-1 text-xs border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                            <button
                              type="button"
                              onClick={() => void handleRenameCapture(cap.id)}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 rounded cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold text-slate-900">{cap.title}</p>
                              <p className="text-[11px] text-slate-500 font-mono">
                                {cap.createdByName}
                                {cap.sessionTimestampSec !== null
                                  ? ` · ${formatDurationSeconds(cap.sessionTimestampSec)}`
                                  : ''}
                              </p>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => void handleCopyCapture(cap)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            {copiedId === cap.id ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedId === cap.id ? 'Copied' : 'Copy'}</span>
                          </button>

                          {src && (
                            <a
                              href={src}
                              download={`${cap.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded"
                            >
                              <Download className="w-3 h-3" />
                              <span>Download</span>
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(cap.id);
                              setRenameDraft(cap.title);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Rename</span>
                          </button>

                          {confirmDeleteId === cap.id ? (
                            <div className="ml-auto flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteCapture(cap.id)}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                              >
                                Confirm Delete
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(cap.id)}
                              className="ml-auto inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Session Timeline */}
          <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Session Timeline</h2>
            </div>
            <div className="p-4 space-y-3 max-h-[340px] overflow-y-auto">
              {session.events.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">No timeline events logged.</p>
              ) : (
                session.events.map((ev) => (
                  <div key={ev.id} className="flex items-start gap-3 text-xs">
                    <span className="font-mono text-[11px] text-slate-500 w-12 shrink-0 pt-0.5">
                      {ev.sessionTimestampSec !== null
                        ? formatDurationSeconds(ev.sessionTimestampSec)
                        : '--:--'}
                    </span>
                    <div className="min-w-0">
                      <p className="text-slate-800">{ev.message}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {formatDateTime(ev.createdAt)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Lightbox for Viewing Capture */}
      {lightboxCapture && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-6"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxCapture(null)}
        >
          <div
            className="max-w-5xl w-full bg-white rounded-xl overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{lightboxCapture.title}</h3>
                <p className="text-xs text-slate-500">
                  {lightboxCapture.width} x {lightboxCapture.height} px · Captured by{' '}
                  {lightboxCapture.createdByName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxCapture(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex items-center justify-center max-h-[78vh] overflow-auto">
              <img
                src={
                  lightboxCapture.imageUrl.startsWith('data:')
                    ? lightboxCapture.imageUrl
                    : captureUrls[lightboxCapture.id]
                }
                alt={lightboxCapture.title}
                className="max-w-full max-h-[72vh] object-contain rounded border border-slate-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
