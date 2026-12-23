import type { Database } from '../database.js';

export const OUTCOMES = ['answered', 'blocked-input', 'blocked-output', 'failed'] as const;
export type Outcome = (typeof OUTCOMES)[number];

export interface Interaction {
  subject: string;
  role: string;
  conversation: string;
  prompt: string;
  reply: string;
  tools: { name: string; arguments: string; failed: boolean }[];
  outcome: Outcome;
  reason: string;
  tokens: number;
  millis: number;
}

export interface StoredInteraction extends Interaction { id: number; createdAt: number; email: string | null }

/** The record of what people asked, for memory within a chat and for the admin page. */
export class Interactions {
  constructor(private readonly db: Database) {}

  async add(i: Interaction): Promise<void> {
    await this.db.query(`INSERT INTO interactions (created_at, subject, role, conversation, prompt, reply, tools, outcome, reason, tokens, millis)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [Date.now(), i.subject, i.role, i.conversation, i.prompt, i.reply, JSON.stringify(i.tools), i.outcome, i.reason, i.tokens, i.millis]);
  }

  /** Earlier turns, read from here and not from the browser, so nobody can invent past replies. */
  async recent(subject: string, conversation: string, turns: number): Promise<{ prompt: string; reply: string }[]> {
    return (await this.db.query<{ prompt: string; reply: string }>(`SELECT prompt, reply FROM interactions
      WHERE conversation = $1 AND subject = $2 AND outcome = 'answered' ORDER BY id DESC LIMIT $3`, [conversation, subject, turns])).reverse();
  }

  async search({ before, outcome, text, limit = 50 }: { before?: number; outcome?: Outcome; text?: string; limit?: number }): Promise<StoredInteraction[]> {
    const like = text ? `%${text.replace(/[\\%_]/g, '\\$&')}%` : null;
    const rows = await this.db.query<Omit<StoredInteraction, 'tools'> & { tools: string }>(`
      SELECT i.id, i.created_at AS "createdAt", users.email, i.subject, i.role, i.conversation, i.prompt, i.reply, i.tools, i.outcome, i.reason, i.tokens, i.millis
      FROM interactions i LEFT JOIN users ON i.subject = 'user:' || users.id
      WHERE ($1::int IS NULL OR i.id < $1) AND ($2::text IS NULL OR i.outcome = $2)
        AND ($3::text IS NULL OR i.prompt ILIKE $3 OR i.reply ILIKE $3 OR users.email ILIKE $3)
      ORDER BY i.id DESC LIMIT $4
    `, [before ?? null, outcome ?? null, like, limit]);
    return rows.map((row) => ({ ...row, tools: JSON.parse(row.tools) as Interaction['tools'] }));
  }

  async summary(since: number) {
    return (await this.db.query<Record<'questions' | 'people' | 'blocked' | 'failed' | 'tokens', number>>(`
      SELECT COUNT(*) AS questions, COUNT(DISTINCT subject) AS people,
        COUNT(*) FILTER (WHERE outcome LIKE 'blocked%') AS blocked, COUNT(*) FILTER (WHERE outcome = 'failed') AS failed,
        COALESCE(SUM(tokens), 0) AS tokens
      FROM interactions WHERE created_at >= $1
    `, [since]))[0]!;
  }

  async forgetBefore(time: number): Promise<void> {
    await this.db.query('DELETE FROM interactions WHERE created_at < $1', [time]);
  }
}
