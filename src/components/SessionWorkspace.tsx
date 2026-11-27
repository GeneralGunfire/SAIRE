import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Camera,
  Check,
  CircleDot,
  Copy,
  FileText,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Monitor,
  MonitorOff,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  PenTool,
  Play,
  Square,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useSessionRealtime } from '../hooks/useSessionRealtime';
import { api, formatDateTime, formatDurationSeconds, formatSessionDuration } from '../lib/api';
import { ANNOTATION_COLORS, STROKE_WEIGHTS, renderAnnotationsToContext } from '../lib/renderAnnotations';
import type {
  AnnotationItem,
  AnnotationTool,
  NoteBlock,
  SessionCapture,
  SessionEvent,
  SessionRecording,
  UserProfile,
  WorkSessionDetail,
  WorkSessionSummary,
} from '../types/session';
import { AnnotationLayer } from './AnnotationLayer';
import { AnnotationToolbar } from './AnnotationToolbar';
import { CapturePreviewModal } from './CapturePreviewModal';
import { DemoSampleScreen, type DemoSlideId } from './DemoSampleScreen';
import { SessionNotesEditor, type NotesSaveStatus } from './SessionNotesEditor';

interface SessionWorkspaceProps {
  mode: 'live' | 'demo';
  initialSession: WorkSessionDetail;
  currentUser: UserProfile;
  onExitToOverview: () => void;
  onSessionCompleted: (sessionId: string) => void;
}

type SideTab = 'notes' | 'captures' | 'activity';

export const SessionWorkspace: React.FC<SessionWorkspaceProps> = ({
  mode,
  initialSession,
  currentUser,
  onExitToOverview,
  onSessionCompleted,
}) => {
  const isDemo = mode === 'demo';
  const [session, setSession] = useState<WorkSessionDetail>(initialSession);
  const [notesBlocks, setNotesBlocks] = useState<NoteBlock[]>(
    initialSession.notes.blocks.length > 0
      ? initialSession.notes.blocks
      : [{ id: crypto.randomUUID(), type: 'paragraph', text: '' }]
  );
  const [saveStatus, setSaveStatus] = useState<NotesSaveStatus>('saved');

  // Annotations + local undo/redo history
  const [annotations, setAnnotations] = useState<AnnotationItem[]>(initialSession.annotations || []);
  const [remoteStroke, setRemoteStroke] = useState<AnnotationItem | null>(null);
  const [undoStack, setUndoStack] = useState<
    Array<{ action: 'add' | 'delete'; item: AnnotationItem }>
  >([]);
  const [redoStack, setRedoStack] = useState<
    Array<{ action: 'add' | 'delete'; item: AnnotationItem }>
  >([]);

  const [annotating, setAnnotating] = useState(false);
  const [activeTool, setActiveTool] = useState<AnnotationTool>('pen');
  const [annotationColor, setAnnotationColor] = useState<string>(ANNOTATION_COLORS[0].hex);
  const [strokeWidth, setStrokeWidth] = useState<number>(STROKE_WEIGHTS[1].value);

  // Side panel & layout state
  const [sideOpen, setSideOpen] = useState(true);
  const [sideTab, setSideTab] = useState<SideTab>('notes');
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Timer tick
  const [nowTick, setNowTick] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Video dimensions & aspect ratio
  const [mediaSize, setMediaSize] = useState<{ w: number; h: number }>({ w: 16, h: 9 });
  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const demoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [demoSlide, setDemoSlide] = useState<DemoSlideId>('architecture');

  // Capture preview modal
  const [capturePreview, setCapturePreview] = useState<{
    dataUrl: string;
    width: number;
    height: number;
    defaultTitle: string;
  } | null>(null);

  // Recording state (Screen-only, zero audio/mic/camera)
  const [recordingConsentOpen, setRecordingConsentOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isRecordingPaused, setIsRecordingPaused] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [savingRecording, setSavingRecording] = useState(false);
  const [partnerRecordingName, setPartnerRecordingName] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recordingRafRef = useRef<number | null>(null);
  const recordingStartTsRef = useRef<number>(0);

  // End Session dialog
  const [endDialogOpen, setEndDialogOpen] = useState(false);
  const [endingSession, setEndingSession] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  // Protected capture blob URL cache for thumbnails in sidebar
  const [captureBlobUrls, setCaptureBlobUrls] = useState<Record<string, string>>({});

  const notesRef = useRef(notesBlocks);
  notesRef.current = notesBlocks;
  const annotationsRef = useRef(annotations);
  annotationsRef.current = annotations;
  const saveTimerRef = useRef<number | null>(null);
  const isRemoteNotesUpdateRef = useRef(false);

  const realtime = useSessionRealtime({
    sessionId: session.id,
    currentUserId: currentUser.id,
    enabled: !isDemo,
    onSyncAnnotations: useCallback((items: AnnotationItem[]) => {
      setAnnotations(items);
    }, []),
    onAnnotationAdded: useCallback((item: AnnotationItem) => {
      setAnnotations((prev) => (prev.some((a) => a.id === item.id) ? prev : [...prev, item]));
    }, []),
    onAnnotationUpdated: useCallback((item: AnnotationItem) => {
      setAnnotations((prev) => prev.map((a) => (a.id === item.id ? item : a)));
    }, []),
    onAnnotationDeleted: useCallback((id: string) => {
      setAnnotations((prev) => prev.filter((a) => a.id !== id));
    }, []),
    onAnnotationsCleared: useCallback(() => {
      setAnnotations([]);
      setUndoStack([]);
      setRedoStack([]);
    }, []),
    onRemoteStrokeProgress: useCallback((item: AnnotationItem | null) => {
      setRemoteStroke(item);
    }, []),
    onNotesUpdated: useCallback((nextNotes) => {
      isRemoteNotesUpdateRef.current = true;
      setNotesBlocks(nextNotes.blocks);
      setSaveStatus('saved');
    }, []),
    onCaptureAdded: useCallback((cap: SessionCapture) => {
      setSession((prev) => ({
        ...prev,
        captures: prev.captures.some((c) => c.id === cap.id)
          ? prev.captures
          : [cap, ...prev.captures],
      }));
    }, []),
    onCaptureRenamed: useCallback((captureId: string, title: string) => {
      setSession((prev) => ({
        ...prev,
        captures: prev.captures.map((c) => (c.id === captureId ? { ...c, title } : c)),
      }));
    }, []),
    onCaptureDeleted: useCallback((captureId: string) => {
      setSession((prev) => ({
        ...prev,
        captures: prev.captures.filter((c) => c.id !== captureId),
      }));
    }, []),
    onRecordingStatus: useCallback((active: boolean, byUserName: string) => {
      setPartnerRecordingName(active ? byUserName : null);
    }, []),
    onRecordingSaved: useCallback((rec: SessionRecording) => {
      setSession((prev) => ({
        ...prev,
        recordings: prev.recordings.some((r) => r.id === rec.id)
          ? prev.recordings
          : [rec, ...prev.recordings],
      }));
    }, []),
    onTimelineEvent: useCallback((evt: SessionEvent) => {
      setSession((prev) => ({
        ...prev,
        events: prev.events.some((e) => e.id === evt.id) ? prev.events : [...prev.events, evt],
      }));
    }, []),
    onSessionUpdated: useCallback((summary: WorkSessionSummary) => {
      setSession((prev) => ({ ...prev, ...summary }));
    }, []),
    onSessionEnded: useCallback(
      (summary: WorkSessionSummary) => {
        onSessionCompleted(summary.id);
      },
      [onSessionCompleted]
    ),
  });

  // Load authenticated image blobs for live captures
  useEffect(() => {
    if (isDemo) return;
    let active = true;
    for (const cap of session.captures) {
      if (cap.imageUrl.startsWith('data:') || captureBlobUrls[cap.id]) continue;
      api
        .fetchProtectedBlob(cap.imageUrl)
        .then((blob) => {
          if (!active) return;
          const url = URL.createObjectURL(blob);
          setCaptureBlobUrls((prev) => ({ ...prev, [cap.id]: url }));
        })
        .catch(() => {
          // ignore
        });
    }
    return () => {
      active = false;
    };
  }, [session.captures, isDemo, captureBlobUrls]);

  // Attach active MediaStream (remote partner's screen or local preview) to <video>
  const activeStream = realtime.remoteStream || realtime.localStream;
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (activeStream) {
      videoEl.srcObject = activeStream;
      videoEl.play().catch(() => {
        // autoplay policy fallback
      });
    } else {
      videoEl.srcObject = null;
      setMediaSize({ w: 16, h: 9 });
    }
  }, [activeStream]);

  // Sync annotating state over WebSocket
  useEffect(() => {
    if (!isDemo) {
      realtime.sendWs({ type: 'annotate:state', isAnnotating: annotating });
    }
  }, [annotating, isDemo, realtime]);

  // Permissions check
  const isHost = session.ownerId === currentUser.id;
  const canAnnotate = isDemo || isHost || session.allowPartnerAnnotate;
  const canEditNotes = isDemo || isHost || session.allowPartnerEditNotes;
  const canRecord = isDemo ? false : isHost || session.allowPartnerRecord;

  const elapsedSec = useMemo(() => {
    const start = session.startedAt || session.createdAt;
    return Math.max(0, Math.floor((nowTick - start) / 1000));
  }, [nowTick, session.createdAt, session.startedAt]);

  // Recording elapsed timer
  useEffect(() => {
    if (!isRecording || isRecordingPaused) return;
    const t = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(t);
  }, [isRecording, isRecordingPaused]);

  // Autosave notes with debounce
  const handleNotesChange = useCallback(
    (nextBlocks: NoteBlock[]) => {
      setNotesBlocks(nextBlocks);
      if (isRemoteNotesUpdateRef.current) {
        isRemoteNotesUpdateRef.current = false;
        return;
      }
      if (isDemo) {
        setSaveStatus('saved');
        return;
      }
      setSaveStatus(navigator.onLine ? 'saving' : 'offline');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(async () => {
        if (!navigator.onLine) {
          setSaveStatus('offline');
          return;
        }
        try {
          await api.saveNotes(session.id, nextBlocks);
          setSaveStatus('saved');
        } catch {
          setSaveStatus('error');
        }
      }, 450);
    },
    [isDemo, session.id]
  );

  // Annotation handlers
  const handleAddAnnotation = useCallback(
    (item: AnnotationItem) => {
      setAnnotations((prev) => [...prev, item]);
      setUndoStack((prev) => [...prev, { action: 'add', item }]);
      setRedoStack([]);
      if (!isDemo) {
        realtime.sendWs({ type: 'annotation:add', annotation: item });
      }
    },
    [isDemo, realtime]
  );

  const handleUpdateAnnotation = useCallback(
    (item: AnnotationItem) => {
      setAnnotations((prev) => prev.map((a) => (a.id === item.id ? item : a)));
      if (!isDemo) {
        realtime.sendWs({ type: 'annotation:update', annotation: item });
      }
    },
    [isDemo, realtime]
  );

  const handleDeleteAnnotation = useCallback(
    (id: string) => {
      const target = annotationsRef.current.find((a) => a.id === id);
      if (!target) return;
      setAnnotations((prev) => prev.filter((a) => a.id !== id));
      setUndoStack((prev) => [...prev, { action: 'delete', item: target }]);
      setRedoStack([]);
      if (!isDemo) {
        realtime.sendWs({ type: 'annotation:delete', annotationId: id });
      }
    },
    [isDemo, realtime]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, last]);

    if (last.action === 'add') {
      setAnnotations((prev) => prev.filter((a) => a.id !== last.item.id));
      if (!isDemo) realtime.sendWs({ type: 'annotation:delete', annotationId: last.item.id });
    } else {
      setAnnotations((prev) => [...prev, last.item]);
      if (!isDemo) realtime.sendWs({ type: 'annotation:add', annotation: last.item });
    }
  }, [isDemo, realtime, undoStack]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const last = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, last]);

    if (last.action === 'add') {
      setAnnotations((prev) => [...prev, last.item]);
      if (!isDemo) realtime.sendWs({ type: 'annotation:add', annotation: last.item });
    } else {
      setAnnotations((prev) => prev.filter((a) => a.id !== last.item.id));
      if (!isDemo) realtime.sendWs({ type: 'annotation:delete', annotationId: last.item.id });
    }
  }, [isDemo, realtime, redoStack]);

  const handleClearAll = useCallback(() => {
    setAnnotations([]);
    setUndoStack([]);
    setRedoStack([]);
    if (!isDemo) {
      realtime.sendWs({ type: 'annotation:clear' });
    }
  }, [isDemo, realtime]);

  // Composite Shared Screen + Annotation Layer into high-res PNG for Capture
  const handleCapture = useCallback(() => {
    const videoEl = videoRef.current;
    const demoEl = demoCanvasRef.current;

    let srcWidth = 1600;
    let srcHeight = 900;
    let drawSource: CanvasImageSource | null = null;

    if (!isDemo && videoEl && activeStream && videoEl.videoWidth > 0) {
      srcWidth = videoEl.videoWidth;
      srcHeight = videoEl.videoHeight;
      drawSource = videoEl;
    } else if (isDemo && demoEl) {
      srcWidth = demoEl.width || 1600;
      srcHeight = demoEl.height || 900;
      drawSource = demoEl;
    } else {
      setWorkspaceError('Start sharing a screen before taking a capture.');
      return;
    }

    const offscreen = document.createElement('canvas');
    offscreen.width = srcWidth;
    offscreen.height = srcHeight;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, srcWidth, srcHeight);
    ctx.drawImage(drawSource, 0, 0, srcWidth, srcHeight);

    // Composite all annotations including text boxes, excluding UI chrome
    renderAnnotationsToContext(ctx, srcWidth, srcHeight, annotationsRef.current, {
      includeTextBoxes: true,
    });

    const dataUrl = offscreen.toDataURL('image/png');
    setCapturePreview({
      dataUrl,
      width: srcWidth,
      height: srcHeight,
      defaultTitle: `Capture at ${formatDurationSeconds(elapsedSec)}`,
    });
  }, [activeStream, elapsedSec, isDemo]);

  const handleSaveCapture = async (title: string) => {
    if (!capturePreview) return;
    if (isDemo) {
      const demoCapture: SessionCapture = {
        id: crypto.randomUUID(),
        sessionId: session.id,
        title,
        mimeType: 'image/png',
        width: capturePreview.width,
        height: capturePreview.height,
        createdBy: currentUser.id,
        createdByName: currentUser.name,
        sessionTimestampSec: elapsedSec,
        createdAt: Date.now(),
        imageUrl: capturePreview.dataUrl,
      };
      setSession((prev) => ({
        ...prev,
        captures: [demoCapture, ...prev.captures],
      }));
      setCapturePreview(null);
      setSideOpen(true);
      setSideTab('captures');
      return;
    }

    const saved = await api.uploadCapture(session.id, {
      title,
      imageDataUrl: capturePreview.dataUrl,
      width: capturePreview.width,
      height: capturePreview.height,
      sessionTimestampSec: elapsedSec,
    });
    setSession((prev) => ({
      ...prev,
      captures: prev.captures.some((c) => c.id === saved.id)
        ? prev.captures
        : [saved, ...prev.captures],
    }));
    setCapturePreview(null);
    setSideOpen(true);
    setSideTab('captures');
  };

  // Screen-Only Recording (Shared Screen + Annotations composited on offscreen canvas, ZERO audio)
  const stopAndSaveRecording = useCallback(async (): Promise<void> => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;

    return new Promise<void>((resolve) => {
      recorder.onstop = async () => {
        if (recordingRafRef.current) {
          cancelAnimationFrame(recordingRafRef.current);
          recordingRafRef.current = null;
        }
        const blob = new Blob(recordingChunksRef.current, { type: 'video/webm' });
        recordingChunksRef.current = [];
        mediaRecorderRef.current = null;

        const dur = Math.max(1, Math.round((Date.now() - recordingStartTsRef.current) / 1000));
        setIsRecording(false);
        setIsRecordingPaused(false);
        setRecordingSeconds(0);
        realtime.sendWs({ type: 'recording:state', isRecording: false });

        if (blob.size > 0 && !isDemo) {
          setSavingRecording(true);
          try {
            const rec = await api.uploadRecording(
              session.id,
              blob,
              `Recording (${formatDurationSeconds(dur)})`,
              dur
            );
            setSession((prev) => ({
              ...prev,
              recordings: prev.recordings.some((r) => r.id === rec.id)
                ? prev.recordings
                : [rec, ...prev.recordings],
            }));
          } catch (err) {
            setWorkspaceError((err as Error).message || 'Could not save screen recording.');
          } finally {
            setSavingRecording(false);
          }
        }
        resolve();
      };
      recorder.stop();
    });
  }, [isDemo, realtime, session.id]);

  const startScreenRecording = () => {
    if (isDemo || !activeStream || !videoRef.current) {
      setWorkspaceError('Start sharing a screen before starting a screen-only recording.');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setWorkspaceError('Screen recording is not supported in this browser.');
      return;
    }

    const videoEl = videoRef.current;
    const width = videoEl.videoWidth || 1280;
    const height = videoEl.videoHeight || 720;

    const recCanvas = document.createElement('canvas');
    recCanvas.width = width;
    recCanvas.height = height;
    recordingCanvasRef.current = recCanvas;
    const ctx = recCanvas.getContext('2d');
    if (!ctx) return;

    const drawFrame = () => {
      if (!recordingCanvasRef.current || !videoRef.current) return;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      if (videoRef.current.readyState >= 2) {
        ctx.drawImage(videoRef.current, 0, 0, width, height);
      }
      renderAnnotationsToContext(ctx, width, height, annotationsRef.current, {
        includeTextBoxes: true,
      });
      recordingRafRef.current = requestAnimationFrame(drawFrame);
    };
    drawFrame();

    const stream = recCanvas.captureStream(24);
    // Guarantee zero audio tracks
    stream.getAudioTracks().forEach((t) => {
      t.stop();
      stream.removeTrack(t);
    });

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';

    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 2_500_000,
    });
    recordingChunksRef.current = [];
    recorder.ondataavailable = (evt) => {
      if (evt.data && evt.data.size > 0) {
        recordingChunksRef.current.push(evt.data);
      }
    };

    mediaRecorderRef.current = recorder;
    recordingStartTsRef.current = Date.now();
    setRecordingSeconds(0);
    setIsRecording(true);
    setIsRecordingPaused(false);
    setRecordingConsentOpen(false);
    recorder.start(1000);
    realtime.sendWs({ type: 'recording:state', isRecording: true });
  };

  // Keyboard shortcuts (ignoring inputs/textareas so normal typing in Notes is never interrupted)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === 'Escape' && annotating && !isTyping) {
        setAnnotating(false);
        return;
      }

      if (isTyping) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && annotating) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [annotating, handleRedo, handleUndo]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    const el = stageWrapperRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore if fullscreen denied
    }
  };

  const handleConfirmEndSession = async () => {
    setEndingSession(true);
    try {
      if (isRecording) {
        await stopAndSaveRecording();
      }
      if (realtime.shareState === 'sharing') {
        realtime.stopScreenShare('idle');
      }
      if (!isDemo) {
        await api.saveNotes(session.id, notesRef.current);
        await api.endSession(session.id);
      }
      setEndDialogOpen(false);
      onSessionCompleted(session.id);
    } catch (err) {
      setWorkspaceError((err as Error).message || 'Failed to end session.');
    } finally {
      setEndingSession(false);
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(session.sessionCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore
    }
  };

  const partnerPresence = realtime.presence.find((p) => p.userId !== currentUser.id);
  const partnerDb = session.participants.find((p) => p.userId !== currentUser.id);
  const partnerName = partnerPresence?.displayName || partnerDb?.displayName || null;
  const partnerOnline = Boolean(partnerPresence?.online);
  const partnerSharing = Boolean(partnerPresence?.isSharing);
  const isUserSharing = realtime.shareState === 'sharing';
  const someoneSharing = isDemo || isUserSharing || Boolean(realtime.remoteStream);

  return (
    <div className="h-screen flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      {/* Compact Workspace Top Bar */}
      <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-4 shrink-0 z-20">
        {/* Left: Back + Session Title + Status + Timer */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onExitToOverview}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
            title="Back to Work Sessions"
            aria-label="Back to Work Sessions"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="text-sm font-semibold text-slate-900 truncate max-w-[240px]">
                {session.title}
              </h1>
              {isDemo ? (
                <span className="px-2 py-0.5 text-[11px] font-semibold tracking-wide text-amber-800 bg-amber-100 border border-amber-300 rounded whitespace-nowrap shrink-0">
                  DEMO
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      realtime.wsState === 'connected'
                        ? 'bg-emerald-600'
                        : realtime.wsState === 'reconnecting'
                        ? 'bg-amber-500'
                        : 'bg-slate-400'
                    }`}
                  />
                  <span>
                    {realtime.wsState === 'reconnecting'
                      ? 'Reconnecting'
                      : partnerOnline
                      ? 'Live'
                      : 'Waiting'}
                  </span>
                </span>
              )}
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="font-mono text-xs text-slate-600 whitespace-nowrap shrink-0">
                {formatDurationSeconds(elapsedSec)}
              </span>
            </div>
          </div>
        </div>

        {/* Center: Participants & Prominent Sharing / Recording Status */}
        <div className="hidden lg:flex items-center gap-3 shrink-0">
          {/* Participant connection readout */}
          <div className="flex items-center gap-2 px-3 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 whitespace-nowrap">
            <span>{currentUser.name} (You)</span>
            <span className="text-slate-300">/</span>
            {isDemo ? (
              <span className="text-slate-500">Local Preview Only</span>
            ) : partnerName ? (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    partnerOnline ? 'bg-emerald-600' : 'bg-slate-400'
                  }`}
                />
                <span className={partnerOnline ? 'text-slate-900 font-medium' : 'text-slate-500'}>
                  {partnerName} {partnerOnline ? '' : '(Offline)'}
                </span>
              </span>
            ) : (
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 text-blue-700 hover:underline font-mono cursor-pointer"
                title="Copy session invite code"
              >
                <span>Code: {session.sessionCode}</span>
                {copiedCode ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              </button>
            )}
          </div>

          {/* Mandatory visible screen-sharing indicator */}
          {isUserSharing && (
            <div className="flex items-center gap-2 px-3 py-1 bg-red-50 border border-red-200 rounded-lg text-xs font-semibold text-red-700 whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-red-600 shrink-0" />
              <span>YOU ARE SHARING YOUR SCREEN ({realtime.shareSurface || 'Screen'})</span>
            </div>
          )}

          {!isUserSharing && partnerSharing && (
            <div className="flex items-center gap-2 px-3 py-1 bg-blue-50 border border-blue-200 rounded-lg text-xs font-medium text-blue-800 whitespace-nowrap">
              <Monitor className="w-3.5 h-3.5" />
              <span>Viewing {partnerName}&apos;s screen</span>
            </div>
          )}

          {(isRecording || partnerRecordingName) && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-red-50 border border-red-200 rounded-lg text-xs font-semibold text-red-700 whitespace-nowrap">
              <CircleDot className="w-3.5 h-3.5 text-red-600" />
              <span className="font-mono">
                {isRecording
                  ? `REC ${formatDurationSeconds(recordingSeconds)}`
                  : `${partnerRecordingName} RECORDING`}
              </span>
            </div>
          )}
        </div>

        {/* Right: Primary Workspace Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {!isDemo && (
            isUserSharing ? (
              <button
                type="button"
                onClick={() => realtime.stopScreenShare('stopped')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <MonitorOff className="w-3.5 h-3.5" />
                <span>Stop Sharing</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={realtime.shareState === 'requesting' || realtime.shareState === 'starting'}
                onClick={realtime.startScreenShare}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>
                  {realtime.shareState === 'requesting' ? 'Selecting...' : 'Share Screen'}
                </span>
              </button>
            )
          )}

          <button
            type="button"
            disabled={!someoneSharing || !canAnnotate}
            onClick={() => setAnnotating((v) => !v)}
            aria-pressed={annotating}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:pointer-events-none ${
              annotating
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>{annotating ? 'Annotating' : 'Annotate'}</span>
          </button>

          <button
            type="button"
            disabled={!someoneSharing}
            onClick={handleCapture}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-45 disabled:pointer-events-none rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            title="Capture screenshot of shared screen and annotations"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Capture</span>
          </button>

          {/* Optional Screen-Only Recording */}
          {!isDemo && canRecord && (
            isRecording ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const rec = mediaRecorderRef.current;
                    if (!rec) return;
                    if (rec.state === 'recording') {
                      rec.pause();
                      setIsRecordingPaused(true);
                    } else if (rec.state === 'paused') {
                      rec.resume();
                      setIsRecordingPaused(false);
                    }
                  }}
                  title={isRecordingPaused ? 'Resume recording' : 'Pause recording'}
                  className="p-1.5 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  {isRecordingPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => void stopAndSaveRecording()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Stop Rec</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!activeStream || savingRecording}
                onClick={() => setRecordingConsentOpen(true)}
                title={
                  activeStream
                    ? 'Start screen-only recording (no audio or camera)'
                    : 'Share a screen first to record'
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-45 disabled:pointer-events-none rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <CircleDot className="w-3.5 h-3.5 text-red-600" />
                <span>{savingRecording ? 'Saving...' : 'Record'}</span>
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => {
              setSideOpen(true);
              setSideTab('notes');
            }}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Notes</span>
          </button>

          <button
            type="button"
            onClick={() => setEndDialogOpen(true)}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-red-700 bg-slate-100 hover:bg-red-50 border border-slate-200 hover:border-red-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            End Session
          </button>

          <button
            type="button"
            onClick={() => setSideOpen((v) => !v)}
            title={sideOpen ? 'Collapse side panel' : 'Expand side panel'}
            aria-label={sideOpen ? 'Collapse side panel' : 'Expand side panel'}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            {sideOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Error / Sharing banner on smaller screens */}
      {(workspaceError || realtime.shareError) && (
        <div className="px-4 py-2 bg-red-50 border-b border-red-200 flex items-center justify-between text-xs text-red-700 shrink-0">
          <span>{workspaceError || realtime.shareError}</span>
          <button
            type="button"
            onClick={() => setWorkspaceError(null)}
            className="font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Central Shared Screen Stage */}
        <main
          ref={stageWrapperRef}
          className="flex-1 min-w-0 flex flex-col bg-slate-100 relative overflow-hidden"
        >
          {/* Stage sub-bar (Demo slides OR zoom/fullscreen controls) */}
          <div className="h-10 px-4 bg-white/80 backdrop-blur-sm border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-2 text-xs text-slate-600 min-w-0">
              {isDemo ? (
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'architecture', label: 'Architecture Diagram' },
                      { id: 'spec', label: 'Product Spec' },
                      { id: 'checklist', label: 'Release Checklist' },
                    ] as Array<{ id: DemoSlideId; label: string }>
                  ).map((slide) => (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={() => setDemoSlide(slide.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        demoSlide === slide.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {slide.label}
                    </button>
                  ))}
                </div>
              ) : isUserSharing ? (
                <span className="truncate font-medium text-slate-700">
                  Local Preview · Sharing {realtime.shareSurface || 'Screen'} (Screen-only, no audio)
                </span>
              ) : realtime.remoteStream ? (
                <span className="truncate font-medium text-slate-700">
                  Shared Screen · {partnerName || 'Partner'}
                </span>
              ) : (
                <span className="truncate text-slate-500">
                  No screen currently shared · Use Share Screen to present
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {annotating && (
                <span className="hidden sm:inline-block text-[11px] font-medium text-blue-700 bg-blue-50 px-2 py-0.5 rounded mr-2">
                  Annotation overlay active
                </span>
              )}

              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.max(75, z - 25))}
                disabled={zoomPct <= 75}
                title="Zoom out"
                className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-40 rounded cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomPct(100)}
                title="Reset to Fit"
                className="px-2 py-0.5 text-xs font-mono text-slate-700 hover:bg-slate-100 rounded cursor-pointer"
              >
                {zoomPct === 100 ? 'Fit' : `${zoomPct}%`}
              </button>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.min(175, z + 25))}
                disabled={zoomPct >= 175}
                title="Zoom in"
                className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-40 rounded cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>

              <span className="w-px h-4 bg-slate-200 mx-1" />

              <button
                type="button"
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen shared view'}
                className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Shared Screen Viewport */}
          <div className="flex-1 min-h-0 overflow-auto p-4 flex items-center justify-center">
            {someoneSharing ? (
              <div
                style={{
                  aspectRatio: `${mediaSize.w} / ${mediaSize.h}`,
                  width: zoomPct === 100 ? '100%' : `${zoomPct}%`,
                  maxWidth: zoomPct === 100 ? '100%' : 'none',
                  maxHeight: zoomPct === 100 ? '100%' : 'none',
                }}
                className={`relative bg-white border rounded-lg shadow-sm overflow-hidden flex items-center justify-center ${
                  annotating ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200'
                }`}
              >
                {isDemo ? (
                  <DemoSampleScreen canvasRef={demoCanvasRef} activeSlide={demoSlide} />
                ) : (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      if (v.videoWidth > 0 && v.videoHeight > 0) {
                        setMediaSize({ w: v.videoWidth, h: v.videoHeight });
                      }
                    }}
                    className="w-full h-full object-contain block bg-slate-900/5"
                  />
                )}

                {/* Exact-fit Normalized Annotation Overlay */}
                <AnnotationLayer
                  sessionId={session.id}
                  currentUserId={currentUser.id}
                  currentUserName={currentUser.name}
                  enabled={annotating}
                  canAnnotate={canAnnotate}
                  activeTool={activeTool}
                  color={annotationColor}
                  strokeWidth={strokeWidth}
                  annotations={annotations}
                  remoteStroke={remoteStroke}
                  onAddAnnotation={handleAddAnnotation}
                  onUpdateAnnotation={handleUpdateAnnotation}
                  onDeleteAnnotation={handleDeleteAnnotation}
                  onStrokeProgress={(item) => {
                    if (!isDemo) {
                      realtime.sendWs({ type: 'annotation:stroke-progress', annotation: item });
                    }
                  }}
                />
              </div>
            ) : (
              /* Empty Stage when nobody is sharing yet */
              <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center shadow-xs space-y-5">
                <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                  <Monitor className="w-6 h-6" />
                </div>
                <div className="space-y-2">
                  <h2 className="text-base font-semibold text-slate-900">
                    Ready to Share a Screen
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Share a display, application window, or browser tab. Neither camera nor microphone is ever accessed.
                  </p>
                </div>

                {!partnerOnline && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 flex items-center justify-between gap-2">
                    <span>
                      Share code <span className="font-mono font-semibold text-slate-900">{session.sessionCode}</span> with your partner
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-100 rounded text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap"
                    >
                      {copiedCode ? 'Copied' : 'Copy Code'}
                    </button>
                  </div>
                )}

                <div className="pt-1 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={realtime.startScreenShare}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
                  >
                    <Monitor className="w-4 h-4" />
                    <span>Share Screen</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Floating Annotation Toolbar + Honest Technical Clarification */}
          {annotating && someoneSharing && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 max-w-[96%]">
              <AnnotationToolbar
                activeTool={activeTool}
                color={annotationColor}
                strokeWidth={strokeWidth}
                canUndo={undoStack.length > 0}
                canRedo={redoStack.length > 0}
                annotationCount={annotations.length}
                onSelectTool={setActiveTool}
                onSelectColor={setAnnotationColor}
                onSelectStrokeWidth={setStrokeWidth}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onClearAll={handleClearAll}
                onCapture={handleCapture}
                onExit={() => setAnnotating(false)}
              />
              <span className="px-2.5 py-0.5 text-[11px] text-slate-500 bg-white/90 border border-slate-200 rounded-md">
                Annotations overlay the shared preview only and never alter your underlying files.
              </span>
            </div>
          )}
        </main>

        {/* Collapsible Right Side Panel */}
        {sideOpen && (
          <aside className="w-80 xl:w-96 bg-white border-l border-slate-200 flex flex-col shrink-0 min-h-0">
            <div className="p-2 border-b border-slate-200 bg-slate-50">
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSideTab('notes')}
                  className={`flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    sideTab === 'notes'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Notes</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSideTab('captures')}
                  className={`flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    sideTab === 'captures'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Captures ({session.captures.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSideTab('activity')}
                  className={`flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    sideTab === 'activity'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>Activity</span>
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
              {sideTab === 'notes' && (
                <SessionNotesEditor
                  blocks={notesBlocks}
                  canEdit={canEditNotes}
                  saveStatus={saveStatus}
                  partnerTypingName={realtime.partnerTypingName}
                  currentSessionSeconds={elapsedSec}
                  isLive={true}
                  hasRecording={false}
                  onChangeBlocks={handleNotesChange}
                  onTyping={() => {
                    if (!isDemo) realtime.sendWs({ type: 'notes:typing' });
                  }}
                />
              )}

              {sideTab === 'captures' && (
                <div className="h-full overflow-y-auto p-3.5 space-y-3">
                  {session.captures.length === 0 ? (
                    <div className="py-12 px-4 text-center space-y-2">
                      <Camera className="w-7 h-7 text-slate-300 mx-auto" />
                      <p className="text-sm font-medium text-slate-700">No captures saved yet</p>
                      <p className="text-xs text-slate-500">
                        Use Capture to save a snapshot of the shared screen and its annotations.
                      </p>
                    </div>
                  ) : (
                    session.captures.map((cap) => {
                      const imgSrc = cap.imageUrl.startsWith('data:')
                        ? cap.imageUrl
                        : captureBlobUrls[cap.id];
                      return (
                        <div
                          key={cap.id}
                          className="border border-slate-200 rounded-lg overflow-hidden bg-white"
                        >
                          <div className="aspect-video bg-slate-100 flex items-center justify-center overflow-hidden">
                            {imgSrc ? (
                              <img
                                src={imgSrc}
                                alt={cap.title}
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <span className="text-xs text-slate-400">Loading image...</span>
                            )}
                          </div>
                          <div className="p-2.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                {cap.title}
                              </p>
                              <p className="text-[11px] text-slate-500 font-mono">
                                {cap.createdByName}
                                {cap.sessionTimestampSec !== null
                                  ? ` · ${formatDurationSeconds(cap.sessionTimestampSec)}`
                                  : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {imgSrc && (
                                <a
                                  href={imgSrc}
                                  download={`${cap.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`}
                                  className="px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 rounded"
                                >
                                  Download
                                </a>
                              )}
                              {!isDemo && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await api.deleteCapture(session.id, cap.id);
                                    setSession((prev) => ({
                                      ...prev,
                                      captures: prev.captures.filter((c) => c.id !== cap.id),
                                    }));
                                  }}
                                  title="Delete capture"
                                  className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {sideTab === 'activity' && (
                <div className="h-full overflow-y-auto p-4 space-y-3">
                  {session.events.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-8">
                      Session activity will appear here.
                    </p>
                  ) : (
                    session.events.map((ev) => (
                      <div key={ev.id} className="flex items-start gap-2.5 text-xs">
                        <span className="font-mono text-[11px] text-slate-400 pt-0.5 shrink-0">
                          {ev.sessionTimestampSec !== null
                            ? formatDurationSeconds(ev.sessionTimestampSec)
                            : '--:--'}
                        </span>
                        <div className="min-w-0">
                          <p className="text-slate-700 leading-snug">{ev.message}</p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {formatDateTime(ev.createdAt)}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Screen-Only Recording Consent Dialog */}
      {recordingConsentOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Start Screen-Only Recording?</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              This records only the shared screen and collaborative annotations inside the workspace. No microphone, audio, or camera is ever recorded. Your partner will see an active recording indicator.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setRecordingConsentOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={startScreenRecording}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                Start Screen Recording
              </button>
            </div>
          </div>
        </div>
      )}

      {/* End Session Confirmation Dialog */}
      {endDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">End Work Session?</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isDemo
                ? 'Ending this local demo will open a sample Session Archive preview.'
                : 'Ending this session will stop live screen sharing and move the session to Completed. All session notes, action items, captures, and recordings remain preserved in the Session Archive.'}
            </p>
            {isRecording && (
              <div className="px-3 py-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
                Your active screen-only recording will be stopped and saved automatically before ending.
              </div>
            )}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={endingSession}
                onClick={() => setEndDialogOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Keep Working
              </button>
              <button
                type="button"
                disabled={endingSession}
                onClick={handleConfirmEndSession}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {endingSession ? 'Ending & Archiving...' : 'End Session & Archive'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Capture Preview Modal */}
      <CapturePreviewModal
        open={Boolean(capturePreview)}
        dataUrl={capturePreview?.dataUrl || null}
        width={capturePreview?.width || 1280}
        height={capturePreview?.height || 720}
        defaultTitle={capturePreview?.defaultTitle || 'Capture'}
        isDemo={isDemo}
        onCancel={() => setCapturePreview(null)}
        onSave={handleSaveCapture}
      />
    </div>
  );
};
