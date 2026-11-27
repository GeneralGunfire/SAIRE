import { DatabaseSync } from 'node:sqlite';
import fs from 'fs';
import path from 'path';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const CAPTURES_DIR = path.resolve(DATA_DIR, 'uploads', 'captures');
export const RECORDINGS_DIR = path.resolve(DATA_DIR, 'uploads', 'recordings');
const DB_PATH = path.resolve(DATA_DIR, 'work-sessions.db');

fs.mkdirSync(CAPTURES_DIR, { recursive: true });
fs.mkdirSync(RECORDINGS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS work_sessions (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    status TEXT NOT NULL CHECK(status IN ('WAITING', 'LIVE', 'COMPLETED')),
    session_code TEXT UNIQUE NOT NULL,
    allow_partner_annotate INTEGER NOT NULL DEFAULT 1,
    allow_partner_record INTEGER NOT NULL DEFAULT 1,
    allow_partner_edit_notes INTEGER NOT NULL DEFAULT 1,
    max_participants INTEGER NOT NULL DEFAULT 2,
    created_at INTEGER NOT NULL,
    started_at INTEGER,
    ended_at INTEGER,
    summary TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS session_participants (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('HOST', 'PARTNER')),
    joined_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    UNIQUE(session_id, user_id),
    FOREIGN KEY(session_id) REFERENCES work_sessions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS session_notes (
    session_id TEXT PRIMARY KEY,
    blocks_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    updated_by TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY(session_id) REFERENCES work_sessions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS session_annotations (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    type TEXT NOT NULL,
    data_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY(session_id) REFERENCES work_sessions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS session_captures (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    title TEXT NOT NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    created_by TEXT NOT NULL,
    created_by_name TEXT NOT NULL,
    session_timestamp_sec INTEGER,
    created_at INTEGER NOT NULL,
    FOREIGN KEY(session_id) REFERENCES work_sessions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS session_recordings (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    title TEXT NOT NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    duration_sec INTEGER NOT NULL,
    size_bytes INTEGER NOT NULL,
    recorded_by TEXT NOT NULL,
    recorded_by_name TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY(session_id) REFERENCES work_sessions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS session_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    type TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    message TEXT NOT NULL,
    session_timestamp_sec INTEGER,
    created_at INTEGER NOT NULL,
    FOREIGN KEY(session_id) REFERENCES work_sessions(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_participants_user ON session_participants(user_id);
  CREATE INDEX IF NOT EXISTS idx_annotations_session ON session_annotations(session_id, deleted);
  CREATE INDEX IF NOT EXISTS idx_captures_session ON session_captures(session_id);
  CREATE INDEX IF NOT EXISTS idx_events_session ON session_events(session_id, created_at);
`);
