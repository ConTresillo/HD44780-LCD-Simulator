import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export type Database = DatabaseSync;

export function openDatabase(file: string): Database {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      provider TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      email TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      role_locked INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      UNIQUE (provider, provider_id)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS usage (
      day TEXT NOT NULL, subject TEXT NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY (day, subject)
    );
    CREATE TABLE IF NOT EXISTS interactions (
      id INTEGER PRIMARY KEY,
      created_at INTEGER NOT NULL,
      subject TEXT NOT NULL,
      role TEXT NOT NULL,
      conversation TEXT NOT NULL,
      prompt TEXT NOT NULL,
      reply TEXT NOT NULL,
      tools TEXT NOT NULL,
      outcome TEXT NOT NULL,
      reason TEXT NOT NULL,
      tokens INTEGER NOT NULL,
      millis INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS interactions_conversation ON interactions (conversation, subject, id);
  `);
  return db;
}

/** A secret made once per database, so network addresses are never stored in the clear. */
export function databaseSecret(db: Database): string {
  db.prepare('INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)').run('secret', randomBytes(32).toString('hex'));
  return (db.prepare('SELECT value FROM meta WHERE key = ?').get('secret') as { value: string }).value;
}

export function transaction<T>(db: Database, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
