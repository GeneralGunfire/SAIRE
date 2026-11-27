import crypto from 'crypto';
import express, { Router } from 'express';
import fs from 'fs';
import path from 'path';
import {
  clearAuthCookie,
  extractAuthFromRequest,
  requireAuth,
  setAuthCookie,
  signUserToken,
  verifySessionAccess,
  type AuthenticatedRequest,
} from './auth.ts';
import { CAPTURES_DIR, RECORDINGS_DIR, db } from './db.ts';
import { broadcastToSession } from './ws.ts';
import type {
  AnnotationItem,
  NoteBlock,
  SessionCapture,
  SessionEvent,
  SessionLookupResult,
  SessionParticipant,
  SessionRecording,
  UserProfile,
  WorkSessionDetail,
  WorkSessionSummary,
} from '../src/types/session.ts';

export const apiRouter = Router();

function generateSessionCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (len: number) => {
    const bytes = crypto.randomBytes(len);
    let out = '';
    for (let i = 0; i < len; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  };
  return `${pick(3)}-${pick(3)}`;
}

function getSessionTimestampSec(sessionId: string): number | null {
  const row = db
    .prepare('SELECT started_at, created_at FROM work_sessions WHERE id = ?')
    .get(sessionId) as { started_at: number | null; created_at: number } | undefined;
  if (!row) return null;
  const base = row.started_at || row.created_at;
  return Math.max(0, Math.floor((Date.now() - base) / 1000));
}

function addSessionEvent(
  sessionId: string,
  type: string,
  actorId: string,
  actorName: string,
  message: string
): SessionEvent {
  const id = crypto.randomUUID();
  const now = Date.now();
  const ts = getSessionTimestampSec(sessionId);
  db.prepare(
    `INSERT INTO session_events (id, session_id, type, actor_id, actor_name, message, session_timestamp_sec, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, sessionId, type, actorId, actorName, message, ts, now);

  const event: SessionEvent = {
    id,
    sessionId,
    type,
    actorId,
    actorName,
    message,
    sessionTimestampSec: ts,
    createdAt: now,
  };
  broadcastToSession(sessionId, { type: 'timeline:event', event });
  return event;
}

function safePathInside(baseDir: string, ...segments: string[]): string | null {
  const resolved = path.resolve(baseDir, ...segments);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

function buildSessionSummary(row: {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  status: 'WAITING' | 'LIVE' | 'COMPLETED';
  session_code: string;
  allow_partner_annotate: number;
  allow_partner_record: number;
  allow_partner_edit_notes: number;
  created_at: number;
  started_at: number | null;
  ended_at: number | null;
  summary: string;
}): WorkSessionSummary {
  const participants = (
    db
      .prepare(
        'SELECT id, session_id, user_id, display_name, role, joined_at, last_seen_at FROM session_participants WHERE session_id = ? ORDER BY joined_at ASC'
      )
      .all(row.id) as Array<{
      id: string;
      session_id: string;
      user_id: string;
      display_name: string;
      role: 'HOST' | 'PARTNER';
      joined_at: number;
      last_seen_at: number;
    }>
  ).map((p) => ({
    id: p.id,
    sessionId: p.session_id,
    userId: p.user_id,
    displayName: p.display_name,
    role: p.role,
    joinedAt: p.joined_at,
    lastSeenAt: p.last_seen_at,
  })) satisfies SessionParticipant[];

  const noteRow = db
    .prepare('SELECT blocks_json FROM session_notes WHERE session_id = ?')
    .get(row.id) as { blocks_json: string } | undefined;

  let blocks: NoteBlock[] = [];
  if (noteRow) {
    try {
      blocks = JSON.parse(noteRow.blocks_json) as NoteBlock[];
    } catch {
      blocks = [];
    }
  }
  const nonEmptyNotes = blocks.filter((b) => b.text.trim().length > 0);
  const checklistItems = blocks.filter((b) => b.type === 'checklist' && b.text.trim().length > 0);
  const checklistCompleted = checklistItems.filter((b) => b.checked).length;

  const captureCountRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM session_captures WHERE session_id = ?')
    .get(row.id) as { cnt: number };
  const recCountRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM session_recordings WHERE session_id = ?')
    .get(row.id) as { cnt: number };

  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    description: row.description || '',
    status: row.status,
    sessionCode: row.session_code,
    allowPartnerAnnotate: row.allow_partner_annotate === 1,
    allowPartnerRecord: row.allow_partner_record === 1,
    allowPartnerEditNotes: row.allow_partner_edit_notes === 1,
    createdAt: row.created_at,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    summary: row.summary || '',
    participants,
    noteCount: nonEmptyNotes.length,
    checklistTotal: checklistItems.length,
    checklistCompleted,
    captureCount: captureCountRow.cnt,
    hasRecording: recCountRow.cnt > 0,
  };
}

// --- Auth Routes ---

apiRouter.get('/auth/me', (req, res) => {
  const { user } = extractAuthFromRequest(req);
  if (!user) {
    res.json({ user: null, token: null });
    return;
  }
  const token = signUserToken(user);
  res.json({ user, token });
});

apiRouter.post('/auth/session', (req, res) => {
  const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const switchNew = Boolean(req.body?.newIdentity);

  if (rawName.length < 2 || rawName.length > 60) {
    res.status(400).json({ error: 'Display name must be between 2 and 60 characters.' });
    return;
  }

  const { user: existingUser } = extractAuthFromRequest(req);
  let user: UserProfile;

  if (existingUser && !switchNew) {
    db.prepare('UPDATE users SET name = ?, email = ? WHERE id = ?').run(
      rawName,
      rawEmail.slice(0, 120),
      existingUser.id
    );
    db.prepare('UPDATE session_participants SET display_name = ? WHERE user_id = ?').run(
      rawName,
      existingUser.id
    );
    user = { id: existingUser.id, name: rawName, email: rawEmail.slice(0, 120) };
  } else {
    const id = crypto.randomUUID();
    const now = Date.now();
    db.prepare('INSERT INTO users (id, name, email, created_at) VALUES (?, ?, ?, ?)').run(
      id,
      rawName,
      rawEmail.slice(0, 120),
      now
    );
    user = { id, name: rawName, email: rawEmail.slice(0, 120) };
  }

  const token = signUserToken(user);
  if (!switchNew) {
    setAuthCookie(req, res, token);
  }
  res.json({ user, token });
});

apiRouter.post('/auth/logout', (req, res) => {
  clearAuthCookie(req, res);
  res.json({ ok: true });
});

// --- Session Listing & Creation ---

apiRouter.get('/sessions', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

  const rows = db
    .prepare(
      `SELECT DISTINCT ws.*
       FROM work_sessions ws
       LEFT JOIN session_participants sp ON sp.session_id = ws.id
       WHERE ws.owner_id = ? OR sp.user_id = ?
       ORDER BY ws.created_at DESC`
    )
    .all(userId, userId) as Array<{
    id: string;
    owner_id: string;
    title: string;
    description: string;
    status: 'WAITING' | 'LIVE' | 'COMPLETED';
    session_code: string;
    allow_partner_annotate: number;
    allow_partner_record: number;
    allow_partner_edit_notes: number;
    created_at: number;
    started_at: number | null;
    ended_at: number | null;
    summary: string;
  }>;

  let summaries = rows.map(buildSessionSummary);

  if (query) {
    summaries = summaries.filter((s) => {
      const inTitle = s.title.toLowerCase().includes(query);
      const inDesc = s.description.toLowerCase().includes(query);
      const inParticipants = s.participants.some((p) =>
        p.displayName.toLowerCase().includes(query)
      );
      const inCode = s.sessionCode.toLowerCase().includes(query);
      if (inTitle || inDesc || inParticipants || inCode) return true;

      const noteRow = db
        .prepare('SELECT blocks_json FROM session_notes WHERE session_id = ?')
        .get(s.id) as { blocks_json: string } | undefined;
      if (noteRow && noteRow.blocks_json.toLowerCase().includes(query)) return true;
      return false;
    });
  }

  res.json({ sessions: summaries });
});

apiRouter.post('/sessions', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const description =
    typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 500) : '';
  const allowPartnerAnnotate = req.body?.allowPartnerAnnotate !== false;
  const allowPartnerRecord = req.body?.allowPartnerRecord !== false;
  const allowPartnerEditNotes = req.body?.allowPartnerEditNotes !== false;

  if (title.length < 2 || title.length > 120) {
    res.status(400).json({ error: 'Session title must be between 2 and 120 characters.' });
    return;
  }

  const sessionId = crypto.randomUUID();
  let code = generateSessionCode();
  for (let i = 0; i < 6; i++) {
    const exists = db
      .prepare('SELECT id FROM work_sessions WHERE session_code = ?')
      .get(code);
    if (!exists) break;
    code = generateSessionCode();
  }

  const now = Date.now();
  db.prepare(
    `INSERT INTO work_sessions (
      id, owner_id, title, description, status, session_code,
      allow_partner_annotate, allow_partner_record, allow_partner_edit_notes,
      max_participants, created_at, started_at
    ) VALUES (?, ?, ?, ?, 'WAITING', ?, ?, ?, ?, 2, ?, ?)`
  ).run(
    sessionId,
    user.id,
    title,
    description,
    code,
    allowPartnerAnnotate ? 1 : 0,
    allowPartnerRecord ? 1 : 0,
    allowPartnerEditNotes ? 1 : 0,
    now,
    now
  );

  db.prepare(
    `INSERT INTO session_participants (id, session_id, user_id, display_name, role, joined_at, last_seen_at)
     VALUES (?, ?, ?, ?, 'HOST', ?, ?)`
  ).run(crypto.randomUUID(), sessionId, user.id, user.name, now, now);

  const initialBlocks: NoteBlock[] = [
    {
      id: crypto.randomUUID(),
      type: 'h2',
      text: title,
    },
    {
      id: crypto.randomUUID(),
      type: 'paragraph',
      text: '',
    },
  ];

  db.prepare(
    `INSERT INTO session_notes (session_id, blocks_json, updated_at, updated_by, version)
     VALUES (?, ?, ?, ?, 1)`
  ).run(sessionId, JSON.stringify(initialBlocks), now, user.id);

  addSessionEvent(sessionId, 'SESSION_CREATED', user.id, user.name, `${user.name} created the session`);

  const row = db.prepare('SELECT * FROM work_sessions WHERE id = ?').get(sessionId) as Parameters<
    typeof buildSessionSummary
  >[0];
  res.status(201).json({ session: buildSessionSummary(row) });
});

// Lookup a session by invite code without exposing private notes/captures
apiRouter.post('/sessions/lookup', (req, res) => {
  const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
  if (!rawCode || rawCode.length < 4) {
    res.status(400).json({ error: 'Please enter a valid session code.' });
    return;
  }

  const row = db
    .prepare('SELECT id, owner_id, title, description, status, max_participants FROM work_sessions WHERE session_code = ?')
    .get(rawCode) as
    | {
        id: string;
        owner_id: string;
        title: string;
        description: string;
        status: 'WAITING' | 'LIVE' | 'COMPLETED';
        max_participants: number;
      }
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'No work session matched that code. Check the code and try again.' });
    return;
  }

  const participants = db
    .prepare('SELECT user_id, display_name, role FROM session_participants WHERE session_id = ?')
    .all(row.id) as Array<{ user_id: string; display_name: string; role: string }>;

  const host = participants.find((p) => p.role === 'HOST');
  const { user } = extractAuthFromRequest(req);
  const alreadyMember = user
    ? participants.some((p) => p.user_id === user.id) || row.owner_id === user.id
    : false;

  const lookup: SessionLookupResult = {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    hostName: host ? host.display_name : 'Host',
    participantCount: participants.length,
    maxParticipants: row.max_participants,
    alreadyMember,
  };

  res.json({ session: lookup });
});

apiRouter.post('/sessions/join', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
  const rawId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';

  if (!rawCode && !rawId) {
    res.status(400).json({ error: 'Provide a session code or session link.' });
    return;
  }

  const row = rawCode
    ? (db.prepare('SELECT * FROM work_sessions WHERE session_code = ?').get(rawCode) as
        | (Parameters<typeof buildSessionSummary>[0] & { max_participants: number })
        | undefined)
    : (db.prepare('SELECT * FROM work_sessions WHERE id = ?').get(rawId) as
        | (Parameters<typeof buildSessionSummary>[0] & { max_participants: number })
        | undefined);

  if (!row) {
    res.status(404).json({ error: 'Session not found. The code may be invalid or cancelled.' });
    return;
  }

  const existingMember = db
    .prepare('SELECT id, role FROM session_participants WHERE session_id = ? AND user_id = ?')
    .get(row.id, user.id) as { id: string; role: 'HOST' | 'PARTNER' } | undefined;

  if (row.status === 'COMPLETED') {
    if (existingMember || row.owner_id === user.id) {
      res.json({ session: buildSessionSummary(row), redirectArchive: true });
      return;
    }
    res.status(410).json({
      error: 'This work session has already ended and its archive is private to participants.',
    });
    return;
  }

  const now = Date.now();
  if (existingMember) {
    db.prepare(
      'UPDATE session_participants SET display_name = ?, last_seen_at = ? WHERE id = ?'
    ).run(user.name, now, existingMember.id);
    res.json({ session: buildSessionSummary(row), redirectArchive: false });
    return;
  }

  const countRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM session_participants WHERE session_id = ?')
    .get(row.id) as { cnt: number };

  if (countRow.cnt >= row.max_participants) {
    res.status(409).json({
      error: 'This work session already has the maximum of 2 participants.',
    });
    return;
  }

  db.prepare(
    `INSERT INTO session_participants (id, session_id, user_id, display_name, role, joined_at, last_seen_at)
     VALUES (?, ?, ?, ?, 'PARTNER', ?, ?)`
  ).run(crypto.randomUUID(), row.id, user.id, user.name, now, now);

  if (row.status === 'WAITING') {
    db.prepare(
      'UPDATE work_sessions SET status = ?, started_at = COALESCE(started_at, ?) WHERE id = ?'
    ).run('LIVE', now, row.id);
  }

  addSessionEvent(
    row.id,
    'PARTICIPANT_JOINED',
    user.id,
    user.name,
    `${user.name} joined the session`
  );

  const updatedRow = db.prepare('SELECT * FROM work_sessions WHERE id = ?').get(row.id) as Parameters<
    typeof buildSessionSummary
  >[0];
  const summary = buildSessionSummary(updatedRow);
  broadcastToSession(row.id, { type: 'session:updated', session: summary });

  res.json({ session: summary, redirectArchive: false });
});

// --- Session Detail & Lifecycle ---

apiRouter.get('/sessions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const sessionId = req.params.id;
  const userId = req.user!.id;

  const access = verifySessionAccess(sessionId, userId);
  if (!access.exists) {
    res.status(404).json({ error: 'Work session not found.' });
    return;
  }
  if (!access.allowed) {
    res.status(403).json({ error: 'You do not have access to this work session.' });
    return;
  }

  const row = db.prepare('SELECT * FROM work_sessions WHERE id = ?').get(sessionId) as Parameters<
    typeof buildSessionSummary
  >[0];
  const summary = buildSessionSummary(row);

  const noteRow = db
    .prepare('SELECT blocks_json, updated_at, updated_by, version FROM session_notes WHERE session_id = ?')
    .get(sessionId) as
    | { blocks_json: string; updated_at: number; updated_by: string; version: number }
    | undefined;

  const notes = noteRow
    ? {
        sessionId,
        blocks: JSON.parse(noteRow.blocks_json) as NoteBlock[],
        updatedAt: noteRow.updated_at,
        updatedBy: noteRow.updated_by,
        version: noteRow.version,
      }
    : {
        sessionId,
        blocks: [],
        updatedAt: row.created_at,
        updatedBy: row.owner_id,
        version: 1,
      };

  const annotationRows = db
    .prepare(
      'SELECT id, session_id, author_id, author_name, type, data_json, created_at FROM session_annotations WHERE session_id = ? AND deleted = 0 ORDER BY created_at ASC'
    )
    .all(sessionId) as Array<{
    id: string;
    session_id: string;
    author_id: string;
    author_name: string;
    type: AnnotationItem['type'];
    data_json: string;
    created_at: number;
  }>;

  const annotations: AnnotationItem[] = annotationRows.map((a) => {
    const parsed = JSON.parse(a.data_json);
    return {
      id: a.id,
      sessionId: a.session_id,
      authorId: a.author_id,
      authorName: a.author_name,
      type: a.type,
      color: parsed.color,
      strokeWidth: parsed.strokeWidth,
      points: parsed.points,
      start: parsed.start,
      end: parsed.end,
      text: parsed.text,
      createdAt: a.created_at,
    };
  });

  const captureRows = db
    .prepare(
      'SELECT id, session_id, title, mime_type, width, height, created_by, created_by_name, session_timestamp_sec, created_at FROM session_captures WHERE session_id = ? ORDER BY created_at DESC'
    )
    .all(sessionId) as Array<{
    id: string;
    session_id: string;
    title: string;
    mime_type: string;
    width: number;
    height: number;
    created_by: string;
    created_by_name: string;
    session_timestamp_sec: number | null;
    created_at: number;
  }>;

  const captures: SessionCapture[] = captureRows.map((c) => ({
    id: c.id,
    sessionId: c.session_id,
    title: c.title,
    mimeType: c.mime_type,
    width: c.width,
    height: c.height,
    createdBy: c.created_by,
    createdByName: c.created_by_name,
    sessionTimestampSec: c.session_timestamp_sec,
    createdAt: c.created_at,
    imageUrl: `/api/sessions/${c.session_id}/captures/${c.id}/image`,
  }));

  const recordingRows = db
    .prepare(
      'SELECT id, session_id, title, mime_type, duration_sec, size_bytes, recorded_by, recorded_by_name, created_at FROM session_recordings WHERE session_id = ? ORDER BY created_at DESC'
    )
    .all(sessionId) as Array<{
    id: string;
    session_id: string;
    title: string;
    mime_type: string;
    duration_sec: number;
    size_bytes: number;
    recorded_by: string;
    recorded_by_name: string;
    created_at: number;
  }>;

  const recordings: SessionRecording[] = recordingRows.map((r) => ({
    id: r.id,
    sessionId: r.session_id,
    title: r.title,
    mimeType: r.mime_type,
    durationSec: r.duration_sec,
    sizeBytes: r.size_bytes,
    recordedBy: r.recorded_by,
    recordedByName: r.recorded_by_name,
    createdAt: r.created_at,
    videoUrl: `/api/sessions/${r.session_id}/recordings/${r.id}/video`,
  }));

  const eventRows = db
    .prepare(
      'SELECT id, session_id, type, actor_id, actor_name, message, session_timestamp_sec, created_at FROM session_events WHERE session_id = ? ORDER BY created_at ASC'
    )
    .all(sessionId) as Array<{
    id: string;
    session_id: string;
    type: string;
    actor_id: string;
    actor_name: string;
    message: string;
    session_timestamp_sec: number | null;
    created_at: number;
  }>;

  const events: SessionEvent[] = eventRows.map((e) => ({
    id: e.id,
    sessionId: e.session_id,
    type: e.type,
    actorId: e.actor_id,
    actorName: e.actor_name,
    message: e.message,
    sessionTimestampSec: e.session_timestamp_sec,
    createdAt: e.created_at,
  }));

  const detail: WorkSessionDetail = {
    ...summary,
    notes,
    annotations,
    captures,
    recordings,
    events,
  };

  res.json({ session: detail });
});

apiRouter.patch('/sessions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const sessionId = req.params.id;
  const user = req.user!;
  const access = verifySessionAccess(sessionId, user.id);

  if (!access.exists) {
    res.status(404).json({ error: 'Work session not found.' });
    return;
  }
  if (!access.allowed) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const updates: string[] = [];
  const params: Array<string | number> = [];

  if (typeof req.body?.title === 'string') {
    const t = req.body.title.trim();
    if (t.length >= 2 && t.length <= 120) {
      updates.push('title = ?');
      params.push(t);
    }
  }
  if (typeof req.body?.description === 'string') {
    updates.push('description = ?');
    params.push(req.body.description.trim().slice(0, 500));
  }
  if (typeof req.body?.summary === 'string') {
    updates.push('summary = ?');
    params.push(req.body.summary.trim().slice(0, 2000));
  }

  if (updates.length > 0) {
    params.push(sessionId);
    db.prepare(`UPDATE work_sessions SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  }

  const row = db.prepare('SELECT * FROM work_sessions WHERE id = ?').get(sessionId) as Parameters<
    typeof buildSessionSummary
  >[0];
  const summary = buildSessionSummary(row);
  broadcastToSession(sessionId, { type: 'session:updated', session: summary });
  res.json({ session: summary });
});

apiRouter.post('/sessions/:id/end', requireAuth, (req: AuthenticatedRequest, res) => {
  const sessionId = req.params.id;
  const user = req.user!;
  const access = verifySessionAccess(sessionId, user.id);

  if (!access.exists) {
    res.status(404).json({ error: 'Work session not found.' });
    return;
  }
  if (!access.allowed) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const current = db
    .prepare('SELECT status, started_at, created_at FROM work_sessions WHERE id = ?')
    .get(sessionId) as { status: string; started_at: number | null; created_at: number };

  if (current.status === 'COMPLETED') {
    const row = db.prepare('SELECT * FROM work_sessions WHERE id = ?').get(sessionId) as Parameters<
      typeof buildSessionSummary
    >[0];
    res.json({ session: buildSessionSummary(row) });
    return;
  }

  const now = Date.now();
  const startedAt = current.started_at || current.created_at;
  db.prepare(
    'UPDATE work_sessions SET status = ?, started_at = ?, ended_at = ? WHERE id = ?'
  ).run('COMPLETED', startedAt, now, sessionId);

  addSessionEvent(
    sessionId,
    'SESSION_ENDED',
    user.id,
    user.name,
    `${user.name} ended the session and archived all saved work`
  );

  const row = db.prepare('SELECT * FROM work_sessions WHERE id = ?').get(sessionId) as Parameters<
    typeof buildSessionSummary
  >[0];
  const summary = buildSessionSummary(row);
  broadcastToSession(sessionId, { type: 'session:ended', session: summary });
  res.json({ session: summary });
});

apiRouter.delete('/sessions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const sessionId = req.params.id;
  const user = req.user!;
  const row = db
    .prepare('SELECT id, owner_id, status FROM work_sessions WHERE id = ?')
    .get(sessionId) as { id: string; owner_id: string; status: string } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Work session not found.' });
    return;
  }
  if (row.owner_id !== user.id) {
    res.status(403).json({ error: 'Only the session host can cancel or delete this session.' });
    return;
  }

  db.prepare('DELETE FROM work_sessions WHERE id = ?').run(sessionId);

  const capDir = safePathInside(CAPTURES_DIR, sessionId);
  if (capDir && fs.existsSync(capDir)) {
    fs.rmSync(capDir, { recursive: true, force: true });
  }
  const recDir = safePathInside(RECORDINGS_DIR, sessionId);
  if (recDir && fs.existsSync(recDir)) {
    fs.rmSync(recDir, { recursive: true, force: true });
  }

  broadcastToSession(sessionId, { type: 'session:cancelled', sessionId });
  res.json({ ok: true });
});

// --- Session Notes ---

apiRouter.put('/sessions/:id/notes', requireAuth, (req: AuthenticatedRequest, res) => {
  const sessionId = req.params.id;
  const user = req.user!;
  const access = verifySessionAccess(sessionId, user.id);

  if (!access.exists) {
    res.status(404).json({ error: 'Work session not found.' });
    return;
  }
  if (!access.allowed) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const sessionMeta = db
    .prepare('SELECT owner_id, allow_partner_edit_notes FROM work_sessions WHERE id = ?')
    .get(sessionId) as { owner_id: string; allow_partner_edit_notes: number };

  if (sessionMeta.owner_id !== user.id && sessionMeta.allow_partner_edit_notes !== 1) {
    res.status(403).json({ error: 'The host has restricted note editing in this session.' });
    return;
  }

  const rawBlocks = req.body?.blocks;
  if (!Array.isArray(rawBlocks) || rawBlocks.length > 500) {
    res.status(400).json({ error: 'Invalid notes payload.' });
    return;
  }

  const sanitizedBlocks: NoteBlock[] = rawBlocks.map((b) => ({
    id: typeof b.id === 'string' && b.id ? b.id : crypto.randomUUID(),
    type: ['h1', 'h2', 'paragraph', 'bullet', 'numbered', 'checklist'].includes(b.type)
      ? b.type
      : 'paragraph',
    text: typeof b.text === 'string' ? b.text.slice(0, 5000) : '',
    checked: typeof b.checked === 'boolean' ? b.checked : undefined,
    timestampSec:
      typeof b.timestampSec === 'number' && Number.isFinite(b.timestampSec) && b.timestampSec >= 0
        ? Math.floor(b.timestampSec)
        : null,
  }));

  const now = Date.now();
  const existing = db
    .prepare('SELECT version FROM session_notes WHERE session_id = ?')
    .get(sessionId) as { version: number } | undefined;

  const nextVersion = existing ? existing.version + 1 : 1;

  if (existing) {
    db.prepare(
      'UPDATE session_notes SET blocks_json = ?, updated_at = ?, updated_by = ?, version = ? WHERE session_id = ?'
    ).run(JSON.stringify(sanitizedBlocks), now, user.id, nextVersion, sessionId);
  } else {
    db.prepare(
      'INSERT INTO session_notes (session_id, blocks_json, updated_at, updated_by, version) VALUES (?, ?, ?, ?, ?)'
    ).run(sessionId, JSON.stringify(sanitizedBlocks), now, user.id, nextVersion);
  }

  const notesPayload = {
    sessionId,
    blocks: sanitizedBlocks,
    updatedAt: now,
    updatedBy: user.id,
    version: nextVersion,
  };

  broadcastToSession(
    sessionId,
    {
      type: 'notes:updated',
      notes: notesPayload,
      byUserId: user.id,
      byUserName: user.name,
    },
    user.id
  );

  res.json({ notes: notesPayload });
});

// --- Captures (Screenshots) ---

apiRouter.post('/sessions/:id/captures', requireAuth, (req: AuthenticatedRequest, res) => {
  const sessionId = req.params.id;
  const user = req.user!;
  const access = verifySessionAccess(sessionId, user.id);

  if (!access.exists) {
    res.status(404).json({ error: 'Work session not found.' });
    return;
  }
  if (!access.allowed) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const title =
    typeof req.body?.title === 'string' && req.body.title.trim()
      ? req.body.title.trim().slice(0, 120)
      : 'Screen Capture';
  const dataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : '';
  const width = Number(req.body?.width) || 1280;
  const height = Number(req.body?.height) || 720;
  const sessionTimestampSec =
    typeof req.body?.sessionTimestampSec === 'number' && req.body.sessionTimestampSec >= 0
      ? Math.floor(req.body.sessionTimestampSec)
      : getSessionTimestampSec(sessionId);

  const prefix = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefix)) {
    res.status(400).json({ error: 'Capture must be a PNG image.' });
    return;
  }

  const base64Body = dataUrl.slice(prefix.length);
  const buffer = Buffer.from(base64Body, 'base64');

  if (buffer.length < 64 || buffer.length > 20 * 1024 * 1024) {
    res.status(400).json({ error: 'Capture size is out of allowed bounds (max 20MB).' });
    return;
  }

  // Verify PNG magic header bytes
  if (
    buffer[0] !== 0x89 ||
    buffer[1] !== 0x50 ||
    buffer[2] !== 0x4e ||
    buffer[3] !== 0x47
  ) {
    res.status(400).json({ error: 'Invalid PNG image data.' });
    return;
  }

  const captureId = crypto.randomUUID();
  const sessionCaptureDir = safePathInside(CAPTURES_DIR, sessionId);
  if (!sessionCaptureDir) {
    res.status(400).json({ error: 'Invalid session path.' });
    return;
  }
  fs.mkdirSync(sessionCaptureDir, { recursive: true });

  const fileName = `${captureId}.png`;
  const targetFile = safePathInside(sessionCaptureDir, fileName);
  if (!targetFile) {
    res.status(400).json({ error: 'Invalid file path.' });
    return;
  }

  fs.writeFileSync(targetFile, buffer);

  const now = Date.now();
  db.prepare(
    `INSERT INTO session_captures (
      id, session_id, title, file_name, mime_type, width, height,
      created_by, created_by_name, session_timestamp_sec, created_at
    ) VALUES (?, ?, ?, ?, 'image/png', ?, ?, ?, ?, ?, ?)`
  ).run(
    captureId,
    sessionId,
    title,
    fileName,
    Math.round(width),
    Math.round(height),
    user.id,
    user.name,
    sessionTimestampSec,
    now
  );

  const capture: SessionCapture = {
    id: captureId,
    sessionId,
    title,
    mimeType: 'image/png',
    width: Math.round(width),
    height: Math.round(height),
    createdBy: user.id,
    createdByName: user.name,
    sessionTimestampSec,
    createdAt: now,
    imageUrl: `/api/sessions/${sessionId}/captures/${captureId}/image`,
  };

  addSessionEvent(
    sessionId,
    'CAPTURE_SAVED',
    user.id,
    user.name,
    `${user.name} saved capture "${title}"`
  );
  broadcastToSession(sessionId, { type: 'capture:added', capture });

  res.status(201).json({ capture });
});

apiRouter.get(
  '/sessions/:id/captures/:captureId/image',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const { id: sessionId, captureId } = req.params;
    const access = verifySessionAccess(sessionId, req.user!.id);
    if (!access.exists || !access.allowed) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const row = db
      .prepare('SELECT file_name, mime_type, title FROM session_captures WHERE id = ? AND session_id = ?')
      .get(captureId, sessionId) as
      | { file_name: string; mime_type: string; title: string }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Capture not found.' });
      return;
    }

    const filePath = safePathInside(CAPTURES_DIR, sessionId, path.basename(row.file_name));
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Capture image file missing.' });
      return;
    }

    res.setHeader('Content-Type', row.mime_type);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(filePath);
  }
);

apiRouter.patch(
  '/sessions/:id/captures/:captureId',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const { id: sessionId, captureId } = req.params;
    const access = verifySessionAccess(sessionId, req.user!.id);
    if (!access.exists || !access.allowed) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
    if (!title) {
      res.status(400).json({ error: 'Capture title cannot be empty.' });
      return;
    }

    db.prepare('UPDATE session_captures SET title = ? WHERE id = ? AND session_id = ?').run(
      title,
      captureId,
      sessionId
    );
    broadcastToSession(sessionId, { type: 'capture:renamed', captureId, title });
    res.json({ ok: true, title });
  }
);

apiRouter.delete(
  '/sessions/:id/captures/:captureId',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const { id: sessionId, captureId } = req.params;
    const access = verifySessionAccess(sessionId, req.user!.id);
    if (!access.exists || !access.allowed) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const row = db
      .prepare('SELECT file_name FROM session_captures WHERE id = ? AND session_id = ?')
      .get(captureId, sessionId) as { file_name: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'Capture not found.' });
      return;
    }

    db.prepare('DELETE FROM session_captures WHERE id = ? AND session_id = ?').run(
      captureId,
      sessionId
    );

    const filePath = safePathInside(CAPTURES_DIR, sessionId, path.basename(row.file_name));
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    broadcastToSession(sessionId, { type: 'capture:deleted', captureId });
    res.json({ ok: true });
  }
);

// --- Screen-Only Recordings ---

apiRouter.post(
  '/sessions/:id/recordings',
  requireAuth,
  express.raw({ type: ['video/webm', 'application/octet-stream'], limit: '250mb' }),
  (req: AuthenticatedRequest, res) => {
    const sessionId = req.params.id;
    const user = req.user!;
    const access = verifySessionAccess(sessionId, user.id);

    if (!access.exists || !access.allowed) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const sessionMeta = db
      .prepare('SELECT owner_id, allow_partner_record FROM work_sessions WHERE id = ?')
      .get(sessionId) as { owner_id: string; allow_partner_record: number };

    if (sessionMeta.owner_id !== user.id && sessionMeta.allow_partner_record !== 1) {
      res.status(403).json({ error: 'Recording is restricted to the session host.' });
      return;
    }

    const bodyBuffer = req.body as Buffer;
    if (!Buffer.isBuffer(bodyBuffer) || bodyBuffer.length === 0) {
      res.status(400).json({ error: 'Empty recording payload.' });
      return;
    }

    const rawTitle =
      typeof req.query.title === 'string' && req.query.title.trim()
        ? req.query.title.trim().slice(0, 120)
        : 'Screen-Only Recording';
    const durationSec = Math.max(0, Math.floor(Number(req.query.durationSec) || 0));

    const recordingId = crypto.randomUUID();
    const sessionRecDir = safePathInside(RECORDINGS_DIR, sessionId);
    if (!sessionRecDir) {
      res.status(400).json({ error: 'Invalid session directory.' });
      return;
    }
    fs.mkdirSync(sessionRecDir, { recursive: true });

    const fileName = `${recordingId}.webm`;
    const filePath = safePathInside(sessionRecDir, fileName);
    if (!filePath) {
      res.status(400).json({ error: 'Invalid recording path.' });
      return;
    }

    fs.writeFileSync(filePath, bodyBuffer);
    const now = Date.now();

    db.prepare(
      `INSERT INTO session_recordings (
        id, session_id, title, file_name, mime_type, duration_sec, size_bytes,
        recorded_by, recorded_by_name, created_at
      ) VALUES (?, ?, ?, ?, 'video/webm', ?, ?, ?, ?, ?)`
    ).run(
      recordingId,
      sessionId,
      rawTitle,
      fileName,
      durationSec,
      bodyBuffer.length,
      user.id,
      user.name,
      now
    );

    const recording: SessionRecording = {
      id: recordingId,
      sessionId,
      title: rawTitle,
      mimeType: 'video/webm',
      durationSec,
      sizeBytes: bodyBuffer.length,
      recordedBy: user.id,
      recordedByName: user.name,
      createdAt: now,
      videoUrl: `/api/sessions/${sessionId}/recordings/${recordingId}/video`,
    };

    addSessionEvent(
      sessionId,
      'RECORDING_STOPPED',
      user.id,
      user.name,
      `${user.name} saved screen-only recording "${rawTitle}"`
    );
    broadcastToSession(sessionId, { type: 'recording:saved', recording });

    res.status(201).json({ recording });
  }
);

apiRouter.get(
  '/sessions/:id/recordings/:recordingId/video',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const { id: sessionId, recordingId } = req.params;
    const access = verifySessionAccess(sessionId, req.user!.id);
    if (!access.exists || !access.allowed) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const row = db
      .prepare('SELECT file_name, mime_type FROM session_recordings WHERE id = ? AND session_id = ?')
      .get(recordingId, sessionId) as { file_name: string; mime_type: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'Recording not found.' });
      return;
    }

    const filePath = safePathInside(RECORDINGS_DIR, sessionId, path.basename(row.file_name));
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Recording file missing.' });
      return;
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      if (isNaN(start) || isNaN(end) || start >= fileSize || end >= fileSize || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': row.mime_type,
        'Cache-Control': 'private, max-age=3600',
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': row.mime_type,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'private, max-age=3600',
      });
      fs.createReadStream(filePath).pipe(res);
    }
  }
);
