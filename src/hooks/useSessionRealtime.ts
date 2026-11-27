import { useCallback, useEffect, useRef, useState } from 'react';
import { getAuthToken } from '../lib/api';
import type {
  AnnotationItem,
  PresenceParticipant,
  SessionCapture,
  SessionEvent,
  SessionNotesData,
  SessionRecording,
  WorkSessionSummary,
} from '../types/session';

export type WsConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
export type ScreenShareState =
  | 'idle'
  | 'requesting'
  | 'starting'
  | 'sharing'
  | 'stopped'
  | 'error';

interface UseSessionRealtimeOptions {
  sessionId: string;
  currentUserId: string;
  enabled: boolean;
  onSyncAnnotations: (items: AnnotationItem[]) => void;
  onAnnotationAdded: (item: AnnotationItem) => void;
  onAnnotationUpdated: (item: AnnotationItem) => void;
  onAnnotationDeleted: (id: string) => void;
  onAnnotationsCleared: () => void;
  onRemoteStrokeProgress: (item: AnnotationItem | null) => void;
  onNotesUpdated: (notes: SessionNotesData, byUserName: string) => void;
  onCaptureAdded: (capture: SessionCapture) => void;
  onCaptureRenamed: (captureId: string, title: string) => void;
  onCaptureDeleted: (captureId: string) => void;
  onRecordingStatus: (isRecording: boolean, byUserName: string) => void;
  onRecordingSaved: (recording: SessionRecording) => void;
  onTimelineEvent: (event: SessionEvent) => void;
  onSessionUpdated: (session: WorkSessionSummary) => void;
  onSessionEnded: (session: WorkSessionSummary) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function mapDisplaySurface(surface?: string): string {
  if (surface === 'monitor') return 'Entire Display';
  if (surface === 'window') return 'Application Window';
  if (surface === 'browser') return 'Browser Tab';
  return 'Screen';
}

export function useSessionRealtime(options: UseSessionRealtimeOptions) {
  const { sessionId, currentUserId, enabled } = options;

  const [wsState, setWsState] = useState<WsConnectionState>('connecting');
  const [presence, setPresence] = useState<PresenceParticipant[]>([]);
  const [shareState, setShareState] = useState<ScreenShareState>('idle');
  const [shareError, setShareError] = useState<string | null>(null);
  const [shareSurface, setShareSurface] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [partnerTypingName, setPartnerTypingName] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const shareStateRef = useRef<ScreenShareState>('idle');
  const shareSurfaceRef = useRef<string | null>(null);
  const senderPcRef = useRef<RTCPeerConnection | null>(null);
  const receiverPcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceSenderRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingIceReceiverRef = useRef<RTCIceCandidateInit[]>([]);
  const presenceRef = useRef<PresenceParticipant[]>([]);
  const typingTimerRef = useRef<number | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const closeSenderPc = useCallback(() => {
    if (senderPcRef.current) {
      try {
        senderPcRef.current.close();
      } catch {
        // ignore
      }
      senderPcRef.current = null;
    }
    pendingIceSenderRef.current = [];
  }, []);

  const closeReceiverPc = useCallback(() => {
    if (receiverPcRef.current) {
      try {
        receiverPcRef.current.close();
      } catch {
        // ignore
      }
      receiverPcRef.current = null;
    }
    pendingIceReceiverRef.current = [];
    setRemoteStream(null);
  }, []);

  const initiateOfferToPeer = useCallback(
    async (targetUserId: string) => {
      const stream = localStreamRef.current;
      if (!stream) return;
      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack || videoTrack.readyState !== 'live') return;

      closeSenderPc();
      const pc = new RTCPeerConnection(RTC_CONFIG);
      senderPcRef.current = pc;

      pc.addTrack(videoTrack, stream);

      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          sendWs({
            type: 'webrtc:ice-candidate',
            targetUserId,
            role: 'sender',
            candidate: evt.candidate.toJSON(),
          });
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed') {
          setShareError('Screen connection interrupted. Trying to reconnect...');
        } else if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          setShareError(null);
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendWs({
          type: 'webrtc:offer',
          targetUserId,
          sdp: pc.localDescription,
        });
      } catch {
        setShareError('Unable to negotiate peer screen stream.');
      }
    },
    [closeSenderPc, sendWs]
  );

  const stopScreenShare = useCallback(
    (reason: 'stopped' | 'idle' = 'stopped') => {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop());
        localStreamRef.current = null;
      }
      closeSenderPc();
      setLocalStream(null);
      setShareSurface(null);
      shareSurfaceRef.current = null;
      shareStateRef.current = reason;
      setShareState(reason);
      sendWs({ type: 'share:state', isSharing: false, shareSurface: null });
    },
    [closeSenderPc, sendWs]
  );

  const startScreenShare = useCallback(async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      setShareState('error');
      setShareError('Screen sharing is not supported in this browser.');
      return;
    }

    setShareError(null);
    setShareState('requesting');
    shareStateRef.current = 'requesting';

    try {
      // Strictly screen video only — NO audio, NO camera, NO microphone
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 30, max: 30 },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });

      // Defensive safeguard: ensure zero audio tracks ever remain attached
      stream.getAudioTracks().forEach((track) => {
        track.stop();
        stream.removeTrack(track);
      });

      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack) {
        throw new Error('No video track selected.');
      }

      setShareState('starting');
      shareStateRef.current = 'starting';

      const settings = videoTrack.getSettings() as MediaTrackSettings & { displaySurface?: string };
      const surfaceLabel = mapDisplaySurface(settings.displaySurface);

      localStreamRef.current = stream;
      setLocalStream(stream);
      setShareSurface(surfaceLabel);
      shareSurfaceRef.current = surfaceLabel;
      shareStateRef.current = 'sharing';
      setShareState('sharing');

      videoTrack.addEventListener('ended', () => {
        stopScreenShare('stopped');
      });

      sendWs({
        type: 'share:state',
        isSharing: true,
        shareSurface: surfaceLabel,
      });

      const onlinePartner = presenceRef.current.find(
        (p) => p.userId !== currentUserId && p.online
      );
      if (onlinePartner) {
        await initiateOfferToPeer(onlinePartner.userId);
      }
    } catch (err) {
      const e = err as Error;
      if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') {
        setShareState('idle');
        shareStateRef.current = 'idle';
        setShareError(null);
      } else {
        setShareState('error');
        shareStateRef.current = 'error';
        setShareError(e?.message || 'Unable to start screen sharing.');
      }
    }
  }, [currentUserId, initiateOfferToPeer, sendWs, stopScreenShare]);

  useEffect(() => {
    if (!enabled || !sessionId) return;

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let attempts = 0;

    const connect = () => {
      if (cancelled) return;
      setWsState(attempts === 0 ? 'connecting' : 'reconnecting');

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = getAuthToken();
      const qs = new URLSearchParams({ sessionId });
      if (token) qs.set('token', token);
      const ws = new WebSocket(`${proto}//${window.location.host}/ws?${qs.toString()}`);
      wsRef.current = ws;

      ws.onopen = () => {
        attempts = 0;
        setWsState('connected');
        if (shareStateRef.current === 'sharing' && localStreamRef.current) {
          sendWs({
            type: 'share:state',
            isSharing: true,
            shareSurface: shareSurfaceRef.current,
          });
        }
      };

      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(event.data as string) as Record<string, unknown>;
          const type = msg.type as string;
          const opts = optionsRef.current;

          if (type === 'session:sync') {
            opts.onSyncAnnotations((msg.annotations as AnnotationItem[]) || []);
            return;
          }

          if (type === 'presence:state') {
            const list = (msg.participants as PresenceParticipant[]) || [];
            presenceRef.current = list;
            setPresence(list);

            const sharingPartner = list.find(
              (p) => p.userId !== currentUserId && p.online && p.isSharing
            );
            if (!sharingPartner) {
              closeReceiverPc();
            } else if (!receiverPcRef.current) {
              sendWs({
                type: 'webrtc:request-offer',
                targetUserId: sharingPartner.userId,
              });
            }
            return;
          }

          if (type === 'peer:connected') {
            const targetUserId = msg.userId as string;
            if (targetUserId && localStreamRef.current && shareStateRef.current === 'sharing') {
              await initiateOfferToPeer(targetUserId);
            }
            return;
          }

          if (type === 'peer:disconnected') {
            const leftId = msg.userId as string;
            const wasSharer = presenceRef.current.find((p) => p.userId === leftId)?.isSharing;
            if (wasSharer) {
              closeReceiverPc();
            }
            return;
          }

          if (type === 'webrtc:request-offer') {
            const fromUserId = msg.fromUserId as string;
            if (fromUserId && localStreamRef.current && shareStateRef.current === 'sharing') {
              await initiateOfferToPeer(fromUserId);
            }
            return;
          }

          if (type === 'webrtc:offer') {
            const fromUserId = msg.fromUserId as string;
            const sdp = msg.sdp as RTCSessionDescriptionInit;
            if (!fromUserId || !sdp) return;

            closeReceiverPc();
            const pc = new RTCPeerConnection(RTC_CONFIG);
            receiverPcRef.current = pc;

            pc.ontrack = (trackEvt) => {
              const stream = trackEvt.streams[0] || new MediaStream([trackEvt.track]);
              setRemoteStream(stream);
            };

            pc.onicecandidate = (iceEvt) => {
              if (iceEvt.candidate) {
                sendWs({
                  type: 'webrtc:ice-candidate',
                  targetUserId: fromUserId,
                  role: 'receiver',
                  candidate: iceEvt.candidate.toJSON(),
                });
              }
            };

            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            for (const cand of pendingIceReceiverRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(cand));
            }
            pendingIceReceiverRef.current = [];

            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWs({
              type: 'webrtc:answer',
              targetUserId: fromUserId,
              sdp: pc.localDescription,
            });
            return;
          }

          if (type === 'webrtc:answer') {
            const sdp = msg.sdp as RTCSessionDescriptionInit;
            const pc = senderPcRef.current;
            if (pc && sdp) {
              await pc.setRemoteDescription(new RTCSessionDescription(sdp));
              for (const cand of pendingIceSenderRef.current) {
                await pc.addIceCandidate(new RTCIceCandidate(cand));
              }
              pendingIceSenderRef.current = [];
            }
            return;
          }

          if (type === 'webrtc:ice-candidate') {
            const role = msg.role as string;
            const cand = msg.candidate as RTCIceCandidateInit;
            if (!cand) return;

            if (role === 'sender') {
              const pc = receiverPcRef.current;
              if (pc && pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(cand));
              } else {
                pendingIceReceiverRef.current.push(cand);
              }
            } else {
              const pc = senderPcRef.current;
              if (pc && pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(cand));
              } else {
                pendingIceSenderRef.current.push(cand);
              }
            }
            return;
          }

          if (type === 'annotation:stroke-progress') {
            opts.onRemoteStrokeProgress((msg.annotation as AnnotationItem) || null);
            return;
          }
          if (type === 'annotation:added') {
            opts.onRemoteStrokeProgress(null);
            opts.onAnnotationAdded(msg.annotation as AnnotationItem);
            return;
          }
          if (type === 'annotation:updated') {
            opts.onAnnotationUpdated(msg.annotation as AnnotationItem);
            return;
          }
          if (type === 'annotation:deleted') {
            opts.onAnnotationDeleted(msg.annotationId as string);
            return;
          }
          if (type === 'annotation:cleared') {
            opts.onRemoteStrokeProgress(null);
            opts.onAnnotationsCleared();
            return;
          }
          if (type === 'notes:updated') {
            opts.onNotesUpdated(msg.notes as SessionNotesData, (msg.byUserName as string) || '');
            return;
          }
          if (type === 'notes:typing') {
            setPartnerTypingName((msg.displayName as string) || 'Partner');
            if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
            typingTimerRef.current = window.setTimeout(() => setPartnerTypingName(null), 2000);
            return;
          }
          if (type === 'capture:added') {
            opts.onCaptureAdded(msg.capture as SessionCapture);
            return;
          }
          if (type === 'capture:renamed') {
            opts.onCaptureRenamed(msg.captureId as string, msg.title as string);
            return;
          }
          if (type === 'capture:deleted') {
            opts.onCaptureDeleted(msg.captureId as string);
            return;
          }
          if (type === 'recording:status') {
            opts.onRecordingStatus(Boolean(msg.isRecording), (msg.byUserName as string) || '');
            return;
          }
          if (type === 'recording:saved') {
            opts.onRecordingSaved(msg.recording as SessionRecording);
            return;
          }
          if (type === 'timeline:event') {
            opts.onTimelineEvent(msg.event as SessionEvent);
            return;
          }
          if (type === 'session:updated') {
            opts.onSessionUpdated(msg.session as WorkSessionSummary);
            return;
          }
          if (type === 'session:ended') {
            opts.onSessionEnded(msg.session as WorkSessionSummary);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (cancelled) {
          setWsState('disconnected');
          return;
        }
        attempts += 1;
        setWsState('reconnecting');
        const delay = Math.min(8000, 1000 * 2 ** Math.min(attempts - 1, 3));
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      if (wsRef.current) {
        try {
          wsRef.current.close(1000, 'Unmount');
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      closeSenderPc();
      closeReceiverPc();
    };
  }, [closeReceiverPc, closeSenderPc, currentUserId, enabled, initiateOfferToPeer, sendWs, sessionId]);

  return {
    wsState,
    presence,
    shareState,
    shareError,
    shareSurface,
    localStream,
    remoteStream,
    partnerTypingName,
    startScreenShare,
    stopScreenShare,
    sendWs,
  };
}
