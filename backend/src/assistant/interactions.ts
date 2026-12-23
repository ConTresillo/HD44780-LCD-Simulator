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

  add(i: Interaction): void {
    this.db.prepare(`INSERT INTO interactions (created_at, subject, role, conversation, prompt, reply, tools, outcome, reason, tokens, millis)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(Date.now(), i.subject, i.role, i.conversation, i.prompt, i.reply, JSON.stringify(i.tools), i.outcome, i.reason, i.tokens, i.millis);
  }

  /** Earlier turns, read from here and not from the browser, so nobody can invent past replies. */
  recent(subject: string, conversation: string, turns: number): { prompt: string; reply: string }[] {
    return (this.db.prepare(`SELECT prompt, reply FROM interactions
      WHERE conversation = ? AND subject = ? AND outcome = 'answered' ORDER BY id DESC LIMIT ?`)
      .all(conversation, subject, turns) as { prompt: string; reply: string }[]).reverse();
  }

  search({ before, outcome, text, limit = 50 }: { before?: number; outcome?: Outcome; text?: string; limit?: number }): StoredInteraction[] {
    const like = text ? `%${text.replace(/[\\%_]/g, '\\$&')}%` : null;
    const rows = this.db.prepare(`
      SELECT i.*, i.created_at AS createdAt, users.email FROM interactions i
      LEFT JOIN users ON i.subject = 'user:' || users.id
      WHERE i.id < ? AND (? IS NULL OR i.outcome = ?)
        AND (? IS NULL OR i.prompt LIKE ? ESCAPE '\\' OR i.reply LIKE ? ESCAPE '\\' OR users.email LIKE ? ESCAPE '\\')
      ORDER BY i.id DESC LIMIT ?
    `).all(before ?? Number.MAX_SAFE_INTEGER, outcome ?? null, outcome ?? null, like, like, like, like, limit) as unknown as (StoredInteraction & { tools: unknown })[];
    return rows.map(({ id, createdAt, email, subject, role, conversation, prompt, reply, tools, outcome: result, reason, tokens, millis }) =>
      ({ id, createdAt, email, subject, role, conversation, prompt, reply, tools: JSON.parse(tools as unknown as string), outcome: result, reason, tokens, millis }));
  }

  summary(since: number) {
    return this.db.prepare(`
      SELECT COUNT(*) AS questions, COUNT(DISTINCT subject) AS people,
        COALESCE(SUM(outcome LIKE 'blocked%'), 0) AS blocked, COALESCE(SUM(outcome = 'failed'), 0) AS failed,
        COALESCE(SUM(tokens), 0) AS tokens
      FROM interactions WHERE created_at >= ?
    `).get(since) as Record<'questions' | 'people' | 'blocked' | 'failed' | 'tokens', number>;
  }

  forgetBefore(time: number): void {
    this.db.prepare('DELETE FROM interactions WHERE created_at < ?').run(time);
  }
}
