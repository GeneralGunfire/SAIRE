export type SessionStatus = 'WAITING' | 'LIVE' | 'COMPLETED';
export type ParticipantRole = 'HOST' | 'PARTNER';

export interface UserProfile {
  id: string;
  name: string;
  email?: string;
}

export interface SessionParticipant {
  id: string;
  sessionId: string;
  userId: string;
  displayName: string;
  role: ParticipantRole;
  joinedAt: number;
  lastSeenAt: number;
}

export interface PresenceParticipant {
  userId: string;
  displayName: string;
  role: ParticipantRole;
  online: boolean;
  isSharing: boolean;
  shareSurface?: string | null;
  isAnnotating: boolean;
  isRecording: boolean;
}

export type NoteBlockType = 'h1' | 'h2' | 'paragraph' | 'bullet' | 'numbered' | 'checklist';

export interface NoteBlock {
  id: string;
  type: NoteBlockType;
  text: string;
  checked?: boolean;
  timestampSec?: number | null;
}

export interface SessionNotesData {
  sessionId: string;
  blocks: NoteBlock[];
  updatedAt: number;
  updatedBy: string;
  version: number;
}

export type AnnotationTool =
  | 'select'
  | 'pen'
  | 'highlighter'
  | 'arrow'
  | 'circle'
  | 'rect'
  | 'text'
  | 'eraser';

export type AnnotationShapeType = 'pen' | 'highlighter' | 'arrow' | 'circle' | 'rect' | 'text';

export interface NormalizedPoint {
  x: number;
  y: number;
}

export interface AnnotationItem {
  id: string;
  sessionId: string;
  authorId: string;
  authorName: string;
  type: AnnotationShapeType;
  color: string;
  strokeWidth: number;
  points?: NormalizedPoint[];
  start?: NormalizedPoint;
  end?: NormalizedPoint;
  text?: string;
  createdAt: number;
}

export interface SessionCapture {
  id: string;
  sessionId: string;
  title: string;
  mimeType: string;
  width: number;
  height: number;
  createdBy: string;
  createdByName: string;
  sessionTimestampSec: number | null;
  createdAt: number;
  imageUrl: string;
}

export interface SessionRecording {
  id: string;
  sessionId: string;
  title: string;
  mimeType: string;
  durationSec: number;
  sizeBytes: number;
  recordedBy: string;
  recordedByName: string;
  createdAt: number;
  videoUrl: string;
}

export interface SessionEvent {
  id: string;
  sessionId: string;
  type: string;
  actorId: string;
  actorName: string;
  message: string;
  sessionTimestampSec: number | null;
  createdAt: number;
}

export interface WorkSessionSummary {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  status: SessionStatus;
  sessionCode: string;
  allowPartnerAnnotate: boolean;
  allowPartnerRecord: boolean;
  allowPartnerEditNotes: boolean;
  createdAt: number;
  startedAt: number | null;
  endedAt: number | null;
  summary: string;
  participants: SessionParticipant[];
  noteCount: number;
  checklistTotal: number;
  checklistCompleted: number;
  captureCount: number;
  hasRecording: boolean;
}

export interface WorkSessionDetail extends WorkSessionSummary {
  notes: SessionNotesData;
  annotations: AnnotationItem[];
  captures: SessionCapture[];
  recordings: SessionRecording[];
  events: SessionEvent[];
}

export interface SessionLookupResult {
  id: string;
  title: string;
  description: string;
  status: SessionStatus;
  hostName: string;
  participantCount: number;
  maxParticipants: number;
  alreadyMember: boolean;
}
