import type { GuidePlan, Snapshot, Write } from '@lcd/core';

export interface Quota { limit: number; used: number; remaining: number; resetsAt: string }
export type Role = 'guest' | 'member' | 'verified' | 'admin' | 'blocked';
export interface Me {
  role: Role; name: string | null; email: string | null; signedIn: boolean; isAdmin: boolean;
  quota: Quota; roleLimits: Record<Role, number>; maxMessage: number; practiceMode: boolean; retentionDays: number;
  providers: { id: string; label: string }[]; emailCodes: boolean; devLogin: boolean;
}
export interface Step { tool: string; model?: string; writes: Write[] }
export type Outcome = 'answered' | 'blocked-input' | 'blocked-output' | 'failed';
export interface Answer { outcome: Outcome; reply: string; steps: Step[]; guide?: GuidePlan | { lesson: string }; quota: Quota }
export interface Interaction {
  id: number; createdAt: number; email: string | null; subject: string; role: Role; conversation: string; prompt: string; reply: string;
  tools: { name: string; arguments: string; failed: boolean }[]; outcome: Outcome; reason: string; tokens: number; millis: number;
}
export type Totals = Record<'questions' | 'people' | 'blocked' | 'failed' | 'tokens', number>;
export interface Person { id: number; email: string; name: string; provider: string; role: Role; createdAt: number; today: number }

export interface ModelCheck { works: boolean; verdict: string; detail: string; reply: string; screen: string[]; tools: string[]; tokens: number; millis: number }

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly body: { quota?: Quota } = {}) { super(message); }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
    });
  } catch {
    throw new ApiError('The server is not reachable. Check your connection and try again.', 0);
  }
  const data = await response.json().catch(() => null) as (T & { error?: string; quota?: Quota }) | null;
  if (!response.ok || data === null) throw new ApiError(data?.error ?? 'The server is not reachable. Try again in a moment.', response.status, data ?? {});
  return data;
}

export const api = {
  me: () => request<Me>('GET', '/me'),
  ask: (body: { message: string; conversation: string; model: string; snapshot: Snapshot }) => request<Answer>('POST', '/assistant', body),
  signOut: () => request('POST', '/auth/sign-out', {}),
  sendCode: (email: string) => request('POST', '/auth/email', { email }),
  signInWithCode: (email: string, code: string) => request('POST', '/auth/email/verify', { email, code }),
  devSignIn: (email: string, verified: boolean) => request('POST', '/auth/dev', { email, verified }),
  admin: {
    summary: () => request<{ today: Totals; week: Totals }>('GET', '/admin/summary'),
    interactions: (query: Record<string, string>) => request<Interaction[]>('GET', `/admin/interactions?${new URLSearchParams(query)}`),
    ai: () => request<{ model: string; enabled: boolean }>('GET', '/admin/ai'),
    checkAi: (model: string) => request<ModelCheck>('POST', '/admin/ai/check', { model }),
    users: () => request<Person[]>('GET', '/admin/users'),
    setRole: (id: number, role: Role) => request('PATCH', `/admin/users/${id}`, { role }),
  },
};
