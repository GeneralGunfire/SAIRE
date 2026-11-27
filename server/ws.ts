import crypto from 'crypto';
import type { IncomingMessage, Server as HttpServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { parseCookies, verifySessionAccess, verifyUserToken } from './auth.ts';
import { db } from './db.ts';
import type {
  AnnotationItem,
  ParticipantRole,
  PresenceParticipant,
  UserProfile,
} from '../src/types/session.ts';

interface ClientConnection {
  ws: WebSocket;
  user: UserProfile;
  role: ParticipantRole;
  sessionId: string;
  isSharing: boolean;
  shareSurface: string | null;
  isAnnotating: boolean;
  isRecording: boolean;
}

const sessionRooms = new Map<string, Set<ClientConnection>>();

function getSessionTimestampSec(sessionId: string): number | null {
  const row = db
    .prepare('SELECT started_at, created_at FROM work_sessions WHERE id = ?')
    .get(sessionId) as { started_at: number | null; created_at: number } | undefined;
  if (!row) return null;
  const base = row.started_at || row.created_at;
  return Math.max(0, Math.floor((Date.now() - base) / 1000));
}

function logSessionEvent(
  sessionId: string,
  type: string,
  actorId: string,
  actorName: string,
  message: string
) {
  const id = crypto.randomUUID();
  const now = Date.now();
  const ts = getSessionTimestampSec(sessionId);
  db.prepare(
    `INSERT INTO session_events (id, session_id, type, actor_id, actor_name, message, session_timestamp_sec, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, sessionId, type, actorId, actorName, message, ts, now);

  broadcastToSession(sessionId, {
    type: 'timeline:event',
    event: {
      id,
      sessionId,
      type,
      actorId,
      actorName,
      message,
      sessionTimestampSec: ts,
      createdAt: now,
    },
  });
}

export function broadcastToSession(
  sessionId: string,
  payload: Record<string, unknown>,
  excludeUserId?: string
): void {
  const room = sessionRooms.get(sessionId);
  if (!room) return;
  const serialized = JSON.stringify(payload);
  for (const client of room) {
    if (excludeUserId && client.user.id === excludeUserId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

function broadcastPresence(sessionId: string): void {
  const room = sessionRooms.get(sessionId);
  const participantsDb = db
    .prepare(
      'SELECT user_id, display_name, role FROM session_participants WHERE session_id = ? ORDER BY joined_at ASC'
    )
    .all(sessionId) as Array<{ user_id: string; display_name: string; role: ParticipantRole }>;

  const liveMap = new Map<string, ClientConnection>();
  if (room) {
    for (const c of room) {
      liveMap.set(c.user.id, c);
    }
  }

  const presence: PresenceParticipant[] = participantsDb.map((p) => {
    const conn = liveMap.get(p.user_id);
    return {
      userId: p.user_id,
      displayName: p.display_name,
      role: p.role,
      online: Boolean(conn && conn.ws.readyState === WebSocket.OPEN),
      isSharing: conn ? conn.isSharing : false,
      shareSurface: conn ? conn.shareSurface : null,
      isAnnotating: conn ? conn.isAnnotating : false,
      isRecording: conn ? conn.isRecording : false,
    };
  });

  broadcastToSession(sessionId, {
    type: 'presence:state',
    participants: presence,
  });
}

function sendToUserInSession(
  sessionId: string,
  targetUserId: string,
  payload: Record<string, unknown>
): void {
  const room = sessionRooms.get(sessionId);
  if (!room) return;
  const serialized = JSON.stringify(payload);
  for (const client of room) {
    if (client.user.id === targetUserId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

function authenticateUpgrade(req: IncomingMessage): {
  user: UserProfile | null;
  sessionId: string | null;
} {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    const sessionId = url.searchParams.get('sessionId');
    const queryToken = url.searchParams.get('token');

    let user: UserProfile | null = null;
    if (queryToken) {
      user = verifyUserToken(queryToken);
    }
    if (!user) {
      const cookies = parseCookies(req.headers.cookie);
      if (cookies.ws_auth_token) {
        user = verifyUserToken(cookies.ws_auth_token);
      }
    }

    return { user, sessionId };
  } catch {
    return { user: null, sessionId: null };
  }
}

export function setupWebSocketServer(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    const urlPath = (req.url || '').split('?')[0];
    if (urlPath !== '/ws') {
      return;
    }

    const { user, sessionId } = authenticateUpgrade(req);
    if (!user || !sessionId) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const access = verifySessionAccess(sessionId, user.id);
    if (!access.exists || !access.allowed || !access.role) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, { user, sessionId, role: access.role });
    });
  });

  wss.on(
    'connection',
    (
      ws: WebSocket,
      _req: IncomingMessage,
      context: { user: UserProfile; sessionId: string; role: ParticipantRole }
    ) => {
      const { user, sessionId, role } = context;

      const conn: ClientConnection = {
        ws,
        user,
        role,
        sessionId,
        isSharing: false,
        shareSurface: null,
        isAnnotating: false,
        isRecording: false,
      };

      if (!sessionRooms.has(sessionId)) {
        sessionRooms.set(sessionId, new Set());
      }
      const room = sessionRooms.get(sessionId)!;

      // Remove stale previous sockets for same user (tab reload / reconnect)
      for (const existing of room) {
        if (existing.user.id === user.id) {
          room.delete(existing);
          try {
            existing.ws.close(1000, 'Replaced by new connection');
          } catch {
            // ignore
          }
        }
      }
      room.add(conn);

      db.prepare(
        'UPDATE session_participants SET last_seen_at = ? WHERE session_id = ? AND user_id = ?'
      ).run(Date.now(), sessionId, user.id);

      // Send authoritative annotation state on join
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

      const annotations: AnnotationItem[] = annotationRows.map((row) => {
        const parsed = JSON.parse(row.data_json);
        return {
          id: row.id,
          sessionId: row.session_id,
          authorId: row.author_id,
          authorName: row.author_name,
          type: row.type,
          color: parsed.color,
          strokeWidth: parsed.strokeWidth,
          points: parsed.points,
          start: parsed.start,
          end: parsed.end,
          text: parsed.text,
          createdAt: row.created_at,
        };
      });

      ws.send(
        JSON.stringify({
          type: 'session:sync',
          annotations,
        })
      );

      broadcastPresence(sessionId);
      // Inform existing sharers that a peer is ready to receive WebRTC offers
      broadcastToSession(
        sessionId,
        {
          type: 'peer:connected',
          userId: user.id,
          displayName: user.name,
        },
        user.id
      );

      const heartbeat = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.ping();
        }
      }, 25000);

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
          const msgType = typeof msg.type === 'string' ? msg.type : '';

          if (msgType === 'ping') {
            ws.send(JSON.stringify({ type: 'pong' }));
            return;
          }

          if (msgType === 'share:state') {
            const nextSharing = Boolean(msg.isSharing);
            const nextSurface = typeof msg.shareSurface === 'string' ? msg.shareSurface : null;
            const changed = conn.isSharing !== nextSharing;
            conn.isSharing = nextSharing;
            conn.shareSurface = nextSharing ? nextSurface : null;
            broadcastPresence(sessionId);
            if (changed) {
              logSessionEvent(
                sessionId,
                nextSharing ? 'SHARE_STARTED' : 'SHARE_STOPPED',
                user.id,
                user.name,
                nextSharing
                  ? `${user.name} started sharing ${nextSurface || 'their screen'}`
                  : `${user.name} stopped screen sharing`
              );
            }
            return;
          }

          if (msgType === 'annotate:state') {
            conn.isAnnotating = Boolean(msg.isAnnotating);
            broadcastPresence(sessionId);
            return;
          }

          if (msgType === 'recording:state') {
            const nextRecording = Boolean(msg.isRecording);
            const changed = conn.isRecording !== nextRecording;
            conn.isRecording = nextRecording;
            broadcastPresence(sessionId);
            broadcastToSession(
              sessionId,
              {
                type: 'recording:status',
                isRecording: nextRecording,
                byUserId: user.id,
                byUserName: user.name,
              },
              user.id
            );
            if (changed && nextRecording) {
              logSessionEvent(
                sessionId,
                'RECORDING_STARTED',
                user.id,
                user.name,
                `${user.name} started screen-only recording`
              );
            }
            return;
          }

          // WebRTC Signaling Relay
          if (
            msgType === 'webrtc:offer' ||
            msgType === 'webrtc:answer' ||
            msgType === 'webrtc:ice-candidate' ||
            msgType === 'webrtc:request-offer'
          ) {
            const targetUserId = typeof msg.targetUserId === 'string' ? msg.targetUserId : null;
            const envelope = {
              ...msg,
              fromUserId: user.id,
              fromUserName: user.name,
            };
            if (targetUserId) {
              sendToUserInSession(sessionId, targetUserId, envelope);
            } else {
              broadcastToSession(sessionId, envelope, user.id);
            }
            return;
          }

          // Check partner annotate permission for annotation mutations
          const sessionPerms = db
            .prepare('SELECT owner_id, allow_partner_annotate, status FROM work_sessions WHERE id = ?')
            .get(sessionId) as
            | { owner_id: string; allow_partner_annotate: number; status: string }
            | undefined;

          if (!sessionPerms || sessionPerms.status === 'COMPLETED') {
            return;
          }
          const canAnnotate =
            sessionPerms.owner_id === user.id || sessionPerms.allow_partner_annotate === 1;

          if (msgType === 'annotation:stroke-progress' && canAnnotate) {
            broadcastToSession(
              sessionId,
              {
                type: 'annotation:stroke-progress',
                annotation: msg.annotation,
                fromUserId: user.id,
              },
              user.id
            );
            return;
          }

          if (msgType === 'annotation:add' && canAnnotate) {
            const item = msg.annotation as AnnotationItem | undefined;
            if (!item || !item.id || !item.type) return;

            const existing = db
              .prepare('SELECT id FROM session_annotations WHERE id = ? AND session_id = ?')
              .get(item.id, sessionId) as { id: string } | undefined;

            const dataJson = JSON.stringify({
              color: item.color,
              strokeWidth: item.strokeWidth,
              points: item.points,
              start: item.start,
              end: item.end,
              text: item.text,
            });

            if (existing) {
              // Restore if previously undone/deleted
              db.prepare(
                'UPDATE session_annotations SET deleted = 0, data_json = ? WHERE id = ? AND session_id = ?'
              ).run(dataJson, item.id, sessionId);
            } else {
              db.prepare(
                `INSERT INTO session_annotations (id, session_id, author_id, author_name, type, data_json, created_at, deleted)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
              ).run(
                item.id,
                sessionId,
                user.id,
                user.name,
                item.type,
                dataJson,
                item.createdAt || Date.now()
              );
            }

            const sanitized: AnnotationItem = {
              ...item,
              sessionId,
              authorId: user.id,
              authorName: user.name,
            };
            broadcastToSession(
              sessionId,
              { type: 'annotation:added', annotation: sanitized },
              user.id
            );
            return;
          }

          if (msgType === 'annotation:update' && canAnnotate) {
            const item = msg.annotation as AnnotationItem | undefined;
            if (!item || !item.id) return;
            const dataJson = JSON.stringify({
              color: item.color,
              strokeWidth: item.strokeWidth,
              points: item.points,
              start: item.start,
              end: item.end,
              text: item.text,
            });
            db.prepare(
              'UPDATE session_annotations SET data_json = ? WHERE id = ? AND session_id = ?'
            ).run(dataJson, item.id, sessionId);

            broadcastToSession(
              sessionId,
              { type: 'annotation:updated', annotation: item },
              user.id
            );
            return;
          }

          if (msgType === 'annotation:delete' && canAnnotate) {
            const annotationId = typeof msg.annotationId === 'string' ? msg.annotationId : '';
            if (!annotationId) return;
            db.prepare(
              'UPDATE session_annotations SET deleted = 1 WHERE id = ? AND session_id = ?'
            ).run(annotationId, sessionId);
            broadcastToSession(
              sessionId,
              { type: 'annotation:deleted', annotationId },
              user.id
            );
            return;
          }

          if (msgType === 'annotation:clear' && canAnnotate) {
            db.prepare('UPDATE session_annotations SET deleted = 1 WHERE session_id = ?').run(
              sessionId
            );
            broadcastToSession(
              sessionId,
              { type: 'annotation:cleared', byUserId: user.id, byUserName: user.name },
              user.id
            );
            return;
          }

          if (msgType === 'notes:typing') {
            broadcastToSession(
              sessionId,
              {
                type: 'notes:typing',
                userId: user.id,
                displayName: user.name,
              },
              user.id
            );
          }
        } catch {
          // Ignore malformed ws messages safely
        }
      });

      ws.on('close', () => {
        clearInterval(heartbeat);
        const currentRoom = sessionRooms.get(sessionId);
        if (currentRoom) {
          currentRoom.delete(conn);
          if (currentRoom.size === 0) {
            sessionRooms.delete(sessionId);
          }
        }
        db.prepare(
          'UPDATE session_participants SET last_seen_at = ? WHERE session_id = ? AND user_id = ?'
        ).run(Date.now(), sessionId, user.id);

        broadcastPresence(sessionId);
        broadcastToSession(
          sessionId,
          {
            type: 'peer:disconnected',
            userId: user.id,
            displayName: user.name,
          },
          user.id
        );
      });
    }
  );
}
