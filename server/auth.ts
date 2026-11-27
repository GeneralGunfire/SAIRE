import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';
import type { UserProfile } from '../src/types/session.ts';

const AUTH_COOKIE_NAME = 'ws_auth_token';
const SIGNING_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface TokenPayload {
  uid: string;
  name: string;
  email: string;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  authSource?: 'bearer' | 'cookie';
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64').toString('utf8');
}

export function signUserToken(user: UserProfile): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = {
    uid: user.id,
    name: user.name,
    email: user.email || '',
    iat: now,
    exp: now + 60 * 60 * 24 * 14, // 14 days
  };
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', SIGNING_SECRET).update(encoded).digest()
  );
  return `${encoded}.${sig}`;
}

export function verifyUserToken(token: string): UserProfile | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', SIGNING_SECRET).update(encoded).digest()
  );

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encoded)) as TokenPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed.uid || !parsed.name || parsed.exp < now) {
      return null;
    }
    const row = db
      .prepare('SELECT id, name, email FROM users WHERE id = ?')
      .get(parsed.uid) as { id: string; name: string; email: string } | undefined;
    if (!row) {
      return null;
    }
    return { id: row.id, name: row.name, email: row.email || '' };
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function setAuthCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${60 * 60 * 24 * 14}`,
  ];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearAuthCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${AUTH_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
  ];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function extractAuthFromRequest(req: Request): {
  user: UserProfile | null;
  source: 'bearer' | 'cookie' | null;
} {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const user = verifyUserToken(token);
    if (user) {
      return { user, source: 'bearer' };
    }
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[AUTH_COOKIE_NAME];
  if (cookieToken) {
    const user = verifyUserToken(cookieToken);
    if (user) {
      return { user, source: 'cookie' };
    }
  }

  return { user: null, source: null };
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const { user, source } = extractAuthFromRequest(req);
  if (!user || !source) {
    res.status(401).json({ error: 'Authentication required. Please enter your workspace name.' });
    return;
  }

  // CSRF check for mutating requests authenticated solely via cookie
  const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
  if (isMutating && source === 'cookie') {
    const hasCustomHeader = req.headers['x-requested-with'] === 'WorkSessions';
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
    let originMatches = false;
    if (origin && host) {
      try {
        originMatches = new URL(origin).host === host;
      } catch {
        originMatches = false;
      }
    }
    if (!hasCustomHeader && !originMatches) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
  }

  req.user = user;
  req.authSource = source;
  next();
}

export function verifySessionAccess(
  sessionId: string,
  userId: string
): { allowed: boolean; role: 'HOST' | 'PARTNER' | null; exists: boolean } {
  const session = db
    .prepare('SELECT id, owner_id FROM work_sessions WHERE id = ?')
    .get(sessionId) as { id: string; owner_id: string } | undefined;

  if (!session) {
    return { allowed: false, role: null, exists: false };
  }

  const participant = db
    .prepare('SELECT role FROM session_participants WHERE session_id = ? AND user_id = ?')
    .get(sessionId, userId) as { role: 'HOST' | 'PARTNER' } | undefined;

  if (participant) {
    return { allowed: true, role: participant.role, exists: true };
  }

  if (session.owner_id === userId) {
    return { allowed: true, role: 'HOST', exists: true };
  }

  return { allowed: false, role: null, exists: true };
}
