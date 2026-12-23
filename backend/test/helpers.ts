import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { createLcd } from '@lcd/core';
import { loadConfig } from '../src/config.js';
import { openDatabase, type Database } from '../src/database.js';
import { createApp } from '../src/http/app.js';
import type { ChatModel, Completion, Message, ToolSpec } from '../src/assistant/model.js';
import type { Guard } from '../src/guards/guard.js';

/** A model that plays back a script and remembers what it was sent. */
export class FakeModel implements ChatModel {
  readonly practice = false;
  readonly seen: { messages: Message[]; tools: string[]; wrapUp: boolean }[] = [];
  constructor(private readonly turns: (Partial<Completion> | Error)[]) {}
  async complete(messages: readonly Message[], tools: readonly ToolSpec[], _signal?: AbortSignal, wrapUp = false): Promise<Completion> {
    this.seen.push({ messages: structuredClone([...messages]), tools: tools.map((t) => t.name), wrapUp });
    const turn = this.turns.length > 1 ? this.turns.shift()! : this.turns[0]!;
    if (turn instanceof Error) throw turn;
    return { content: '', toolCalls: [], tokens: 10, ...turn };
  }
}

export const call = (name: string, args: unknown, id = 'c1') =>
  ({ toolCalls: [{ id, name, arguments: typeof args === 'string' ? args : JSON.stringify(args) }] });

/** Starting Postgres takes a moment, so each test file shares one and empties it between tests. */
let shared: Promise<Database> | undefined;
export async function emptyDatabase(): Promise<Database> {
  const db = await (shared ??= openDatabase({ url: '', folder: 'memory://' }));
  await db.query('TRUNCATE meta, users, sessions, usage, interactions RESTART IDENTITY');
  return db;
}

export async function start(env: Record<string, string> = {}, overrides: { chat?: ChatModel; guards?: Guard[] } = {}) {
  const db = await emptyDatabase();
  const app = await createApp(loadConfig({ PUBLIC_URL: 'http://localhost:5173', AUTH_DEV_LOGIN: 'true', ADMIN_EMAILS: 'boss@example.com', ...env }), db, overrides);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { db, base, browser: () => new Browser(base), close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

/** Keeps cookies, like one person's browser. */
export class Browser {
  private cookies = new Map<string, string>();
  readonly conversation = randomUUID();
  constructor(private readonly base: string) {}

  async request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(this.base + path, {
      method, redirect: 'manual',
      headers: {
        Origin: 'http://localhost:5173', Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
      if (value) this.cookies.set(name!, value); else this.cookies.delete(name!);
    }
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: (/^[[{]/.test(text) ? JSON.parse(text) : text) as any };
  }
  get = (path: string) => this.request('GET', path);
  signIn = (email: string, verified = true) => this.request('POST', '/api/auth/dev', { email, verified });
  ask = (message: string, extra: object = {}) =>
    this.request('POST', '/api/assistant', { message, conversation: this.conversation, model: '16x2', snapshot: createLcd('16x2').snapshot(), ...extra });
}
