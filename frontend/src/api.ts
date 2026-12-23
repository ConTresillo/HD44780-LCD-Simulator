import { EventReader, type GuidePlan, type Snapshot, type Write } from '@lcd/core';

export interface Quota { limit: number; used: number; remaining: number; resetsAt: string }
export type Role = 'guest' | 'member' | 'verified' | 'admin' | 'blocked';
export interface Me {
  role: Role; name: string | null; email: string | null; signedIn: boolean; isAdmin: boolean;
  quota: Quota; maxMessage: number; practiceMode: boolean; retentionDays: number;
  providers: { id: string; label: string }[]; emailCodes: boolean; devLogin: boolean;
}
export interface Step { tool: string; model?: string; writes: Write[] }
export type Outcome = 'answered' | 'blocked-input' | 'blocked-output' | 'failed';
export interface Answer { outcome: Outcome; reply: string; steps: Step[]; guide?: GuidePlan | { lesson: string }; quota: Quota }
/** What happens on the way to an answer. `fresh` words replace the ones before them. */
export type AnswerEvent =
  | { type: 'text'; text: string; fresh?: true }
  | { type: 'preparing'; tool: string }
  | { type: 'tool'; tool: string; failed: boolean; steps: Step[] };
export interface Interaction {
  id: number; createdAt: number; email: string | null; subject: string; role: Role; conversation: string; prompt: string; reply: string;
  tools: { name: string; arguments: string; failed: boolean }[]; outcome: Outcome; reason: string; tokens: number; millis: number;
}
export type Totals = Record<'questions' | 'people' | 'blocked' | 'failed' | 'tokens', number>;
export interface Person { id: number; email: string; name: string; provider: string; role: Role; createdAt: number; today: number }

/** `usual` is the model named in the server's settings, used until an admin picks another. */
export interface AiInUse { enabled: boolean; model: string; usual: string }
export interface ModelCheck { works: boolean; verdict: string; detail: string; reply: string; screen: string[]; tools: string[]; tokens: number; millis: number }

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly body: { quota?: Quota } = {}) { super(message); }
}

async function send(method: string, path: string, body?: unknown, accept = 'application/json'): Promise<Response> {
  try {
    return await fetch(`/api${path}`, {
      method, headers: { Accept: accept, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError('The server is not reachable. Check your connection and try again.', 0);
  }
}

async function read<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null) as (T & { error?: string; quota?: Quota }) | null;
  if (!response.ok || data === null) throw new ApiError(data?.error ?? 'The server is not reachable. Try again in a moment.', response.status, data ?? {});
  return data;
}

const request = async <T>(method: string, path: string, body?: unknown): Promise<T> => read<T>(await send(method, path, body));

/** Asks a question and reports each word and tool call as it comes. */
async function ask(body: { message: string; conversation: string; model: string; snapshot: Snapshot }, onEvent: (event: AnswerEvent) => void): Promise<Answer> {
  const response = await send('POST', '/assistant', body, 'text/event-stream');
  // Refusals, such as no questions left, come as plain JSON.
  if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream')) return read<Answer>(response);
  const events = new EventReader();
  const decoder = new TextDecoder();
  const reader = response.body!.getReader();
  for (;;) {
    const { done, value } = await reader.read().catch(() => ({ done: true, value: undefined }));
    if (done) throw new ApiError('The connection dropped before the answer was finished. Try again.', 0);
    for (const data of events.push(decoder.decode(value, { stream: true }))) {
      const event = JSON.parse(data) as AnswerEvent | ({ type: 'done' } & Answer) | { type: 'error'; error: string };
      if (event.type === 'done') return event;
      if (event.type === 'error') throw new ApiError(event.error, 500);
      onEvent(event);
    }
  }
}

export const api = {
  me: () => request<Me>('GET', '/me'),
  ask,
  signOut: () => request('POST', '/auth/sign-out', {}),
  sendCode: (email: string) => request('POST', '/auth/email', { email }),
  signInWithCode: (email: string, code: string) => request('POST', '/auth/email/verify', { email, code }),
  devSignIn: (email: string, verified: boolean) => request('POST', '/auth/dev', { email, verified }),
  admin: {
    summary: () => request<{ today: Totals; week: Totals }>('GET', '/admin/summary'),
    interactions: (query: Record<string, string>) => request<Interaction[]>('GET', `/admin/interactions?${new URLSearchParams(query)}`),
    ai: () => request<AiInUse>('GET', '/admin/ai'),
    useAi: (model: string) => request<AiInUse>('PUT', '/admin/ai', { model }),
    checkAi: (model: string) => request<ModelCheck>('POST', '/admin/ai/check', { model }),
    users: () => request<Person[]>('GET', '/admin/users'),
    setRole: (id: number, role: Role) => request('PATCH', `/admin/users/${id}`, { role }),
  },
};
