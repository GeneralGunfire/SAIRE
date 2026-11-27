import type {
  NoteBlock,
  SessionCapture,
  SessionLookupResult,
  SessionNotesData,
  SessionRecording,
  UserProfile,
  WorkSessionDetail,
  WorkSessionSummary,
} from '../types/session';

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers || {});
  headers.set('X-Requested-With', 'WorkSessions');
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = {};
    }
  }

  if (!res.ok) {
    const msg = typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new ApiError(msg, res.status);
  }

  return data as T;
}

export const api = {
  async getMe(): Promise<{ user: UserProfile | null; token: string | null }> {
    const res = await apiFetch<{ user: UserProfile | null; token: string | null }>('/api/auth/me');
    if (res.token) setAuthToken(res.token);
    return res;
  },

  async signIn(
    name: string,
    email = '',
    newIdentity = false
  ): Promise<{ user: UserProfile; token: string }> {
    const res = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/session', {
      method: 'POST',
      body: JSON.stringify({ name, email, newIdentity }),
    });
    setAuthToken(res.token);
    return res;
  },

  async logout(): Promise<void> {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setAuthToken(null);
  },

  async listSessions(query = ''): Promise<WorkSessionSummary[]> {
    const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
    const res = await apiFetch<{ sessions: WorkSessionSummary[] }>(`/api/sessions${qs}`);
    return res.sessions;
  },

  async createSession(input: {
    title: string;
    description: string;
    allowPartnerAnnotate: boolean;
    allowPartnerRecord: boolean;
    allowPartnerEditNotes: boolean;
  }): Promise<WorkSessionSummary> {
    const res = await apiFetch<{ session: WorkSessionSummary }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.session;
  },

  async lookupSession(code: string): Promise<SessionLookupResult> {
    const res = await apiFetch<{ session: SessionLookupResult }>('/api/sessions/lookup', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    return res.session;
  },

  async joinSession(params: {
    code?: string;
    sessionId?: string;
  }): Promise<{ session: WorkSessionSummary; redirectArchive: boolean }> {
    return apiFetch<{ session: WorkSessionSummary; redirectArchive: boolean }>(
      '/api/sessions/join',
      {
        method: 'POST',
        body: JSON.stringify(params),
      }
    );
  },

  async getSession(sessionId: string): Promise<WorkSessionDetail> {
    const res = await apiFetch<{ session: WorkSessionDetail }>(`/api/sessions/${sessionId}`);
    return res.session;
  },

  async updateSession(
    sessionId: string,
    patch: { title?: string; description?: string; summary?: string }
  ): Promise<WorkSessionSummary> {
    const res = await apiFetch<{ session: WorkSessionSummary }>(`/api/sessions/${sessionId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return res.session;
  },

  async endSession(sessionId: string): Promise<WorkSessionSummary> {
    const res = await apiFetch<{ session: WorkSessionSummary }>(`/api/sessions/${sessionId}/end`, {
      method: 'POST',
    });
    return res.session;
  },

  async deleteSession(sessionId: string): Promise<void> {
    await apiFetch(`/api/sessions/${sessionId}`, { method: 'DELETE' });
  },

  async saveNotes(sessionId: string, blocks: NoteBlock[]): Promise<SessionNotesData> {
    const res = await apiFetch<{ notes: SessionNotesData }>(`/api/sessions/${sessionId}/notes`, {
      method: 'PUT',
      body: JSON.stringify({ blocks }),
    });
    return res.notes;
  },

  async uploadCapture(
    sessionId: string,
    payload: {
      title: string;
      imageDataUrl: string;
      width: number;
      height: number;
      sessionTimestampSec: number | null;
    }
  ): Promise<SessionCapture> {
    const res = await apiFetch<{ capture: SessionCapture }>(`/api/sessions/${sessionId}/captures`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.capture;
  },

  async renameCapture(sessionId: string, captureId: string, title: string): Promise<void> {
    await apiFetch(`/api/sessions/${sessionId}/captures/${captureId}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
  },

  async deleteCapture(sessionId: string, captureId: string): Promise<void> {
    await apiFetch(`/api/sessions/${sessionId}/captures/${captureId}`, {
      method: 'DELETE',
    });
  },

  async uploadRecording(
    sessionId: string,
    blob: Blob,
    title: string,
    durationSec: number
  ): Promise<SessionRecording> {
    const qs = `?title=${encodeURIComponent(title)}&durationSec=${Math.max(0, Math.round(durationSec))}`;
    const res = await apiFetch<{ recording: SessionRecording }>(
      `/api/sessions/${sessionId}/recordings${qs}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'video/webm',
        },
        body: blob,
      }
    );
    return res.recording;
  },

  async fetchProtectedBlob(url: string): Promise<Blob> {
    const headers = new Headers();
    if (inMemoryToken) {
      headers.set('Authorization', `Bearer ${inMemoryToken}`);
    }
    const res = await fetch(url, { headers, credentials: 'include' });
    if (!res.ok) {
      throw new ApiError(`Failed to load protected media (${res.status})`, res.status);
    }
    return res.blob();
  },
};

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatSessionDuration(
  startedAt: number | null,
  endedAt: number | null,
  now = Date.now()
): string {
  if (!startedAt) return '00:00';
  const end = endedAt || now;
  return formatDurationSeconds(Math.max(0, (end - startedAt) / 1000));
}

export function formatDateTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function formatShortDate(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(ts));
}
