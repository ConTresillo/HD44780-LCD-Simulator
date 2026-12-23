import { mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export type Query = <T>(sql: string, values?: unknown[]) => Promise<T[]>;

/** Postgres, wherever it runs. Everything that stores something goes through this. */
export interface Database {
  query: Query;
  /** All of it happens, or none of it. */
  transaction<T>(work: (query: Query) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    provider TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    email TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    role_locked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at BIGINT NOT NULL,
    UNIQUE (provider, provider_id)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS usage (
    day TEXT NOT NULL, subject TEXT NOT NULL, count INTEGER NOT NULL,
    PRIMARY KEY (day, subject)
  );
  CREATE TABLE IF NOT EXISTS interactions (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    created_at BIGINT NOT NULL,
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
`;

/** A real Postgres server when there is an address, otherwise a small one inside this process. */
export async function openDatabase({ url, folder }: { url: string; folder: string }): Promise<Database> {
  const db = url ? connect(url) : await embedded(folder);
  await db.transaction(async (query) => { for (const statement of SCHEMA.split(';').filter((s) => s.trim())) await query(statement); });
  return db;
}

function connect(url: string): Database {
  const pool = new pg.Pool({
    connectionString: url, max: 5, connectionTimeoutMillis: 15_000, idleTimeoutMillis: 30_000,
    // Counts and times are far below the point where numbers lose precision.
    types: { getTypeParser: ((oid: number, format?: 'text') => (oid === pg.types.builtins.INT8 ? Number : pg.types.getTypeParser(oid, format))) as typeof pg.types.getTypeParser },
  });
  // Neon closes idle connections when it sleeps. The pool replaces them.
  pool.on('error', (error) => console.warn('[database]', error.message));
  return {
    query: async <T>(sql: string, values?: unknown[]) => (await pool.query(sql, values)).rows as T[],
    async transaction(work) {
      const client = await pool.connect();
      let broken: Error | undefined;
      try {
        await client.query('BEGIN');
        const result = await work(async <T>(sql: string, values?: unknown[]) => (await client.query(sql, values)).rows as T[]);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch((e: Error) => { broken = e; });
        throw error;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

/** For this computer and the tests: the same SQL, with nothing to install or sign up for. */
async function embedded(folder: string): Promise<Database> {
  const { PGlite: Lite } = await import('@electric-sql/pglite');
  if (!folder.startsWith('memory:')) mkdirSync(folder, { recursive: true });
  return fromLite(await Lite.create(folder));
}

export const fromLite = (lite: PGlite): Database => ({
  query: async <T>(sql: string, values?: unknown[]) => (await lite.query<T>(sql, values)).rows,
  transaction: (work) => lite.transaction((tx) => work(async <T>(sql: string, values?: unknown[]) => (await tx.query<T>(sql, values)).rows)),
  close: () => lite.close(),
});

/** A secret made once per database, so network addresses are never stored in the clear. */
export async function databaseSecret(db: Database): Promise<string> {
  await db.query("INSERT INTO meta (key, value) VALUES ('secret', $1) ON CONFLICT DO NOTHING", [randomBytes(32).toString('hex')]);
  return (await db.query<{ value: string }>("SELECT value FROM meta WHERE key = 'secret'"))[0]!.value;
}
