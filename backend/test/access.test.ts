import { afterEach, describe, expect, it, vi } from 'vitest';
import { Quota } from '../src/accounts/quota.js';
import type { Principal } from '../src/accounts/roles.js';
import { openDatabase } from '../src/database.js';
import { FakeModel, start } from './helpers.js';

let site: Awaited<ReturnType<typeof start>>;
const chat = () => ({ chat: new FakeModel([{ content: 'ok' }]) });
afterEach(async () => { await site?.close(); vi.restoreAllMocks(); });

describe('quota', () => {
  it('counts down, stops, and shows the same number in /me', async () => {
    site = await start({ QUOTA_GUEST: '2' }, chat());
    const me = site.browser();
    expect((await me.get('/api/me')).body.quota).toMatchObject({ limit: 2, remaining: 2 });
    expect((await me.ask('a')).body.quota.remaining).toBe(1);
    await me.ask('b');
    const third = await me.ask('c');
    expect(third.status).toBe(429);
    expect((await me.get('/api/me')).body.quota).toMatchObject({ used: 2, remaining: 0 });
  });
  it('stops guests who clear cookies, but not a signed-in neighbour', async () => {
    site = await start({ QUOTA_GUEST: '1', QUOTA_GUEST_NETWORK: '2' }, chat());
    expect((await site.browser().ask('a')).status).toBe(200);
    expect((await site.browser().ask('b')).status).toBe(200);
    expect((await site.browser().ask('c')).body.error).toMatch(/network/);
    const ann = site.browser();
    await ann.signIn('ann@example.com');
    expect((await ann.ask('d')).status).toBe(200);
  });
  it('gives the question back when the model fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    site = await start({}, { chat: new FakeModel([new Error('down')]) });
    expect((await site.browser().ask('a')).body).toMatchObject({ outcome: 'failed', quota: { used: 0 } });
  });
  it('resets at midnight UTC and honours the site-wide cap', () => {
    let now = Date.parse('2026-01-01T23:59:00Z');
    const quota = new Quota(openDatabase(':memory:'), { roles: { guest: 1, member: 1, verified: 9, admin: 9, blocked: 0 }, guestNetwork: 9, site: 2 }, () => now);
    const who = (id: number, role: Principal['role'] = 'verified'): Principal => ({ subject: `user:${id}`, role, userId: id, name: null, email: null });
    expect(quota.spend(who(1), 'n').ok && quota.spend(who(2), 'n').ok).toBe(true);
    expect(quota.spend(who(3), 'n')).toEqual({ ok: false, reason: 'site' });
    expect(quota.status(who(1)).resetsAt).toBe('2026-01-02T00:00:00.000Z');
    now += 120_000;
    expect(quota.spend(who(3), 'n').ok).toBe(true);
    expect(quota.spend(who(4, 'blocked'), 'n').ok).toBe(false);
  });
});

describe('roles', () => {
  it('follows email verification and the admin list', async () => {
    site = await start({}, chat());
    const role = async (email: string, verified: boolean) => { const b = site.browser(); await b.signIn(email, verified); return (await b.get('/api/me')).body.role; };
    expect(await role('a@example.com', false)).toBe('member');
    expect(await role('b@example.com', true)).toBe('verified');
    expect(await role('boss@example.com', false)).toBe('member');
    expect(await role('Boss@example.com', true)).toBe('admin');
  });
  it('keeps everyone but admins out of the admin API', async () => {
    site = await start({}, chat());
    const [guest, user, admin] = [site.browser(), site.browser(), site.browser()];
    await user.signIn('u@example.com');
    await admin.signIn('boss@example.com');
    await user.ask('what is E for?');
    for (const path of ['summary', 'interactions', 'users']) {
      expect((await guest.get(`/api/admin/${path}`)).status).toBe(401);
      expect((await user.get(`/api/admin/${path}`)).status).toBe(403);
      expect((await admin.get(`/api/admin/${path}`)).status).toBe(200);
    }
    expect((await user.request('PATCH', '/api/admin/users/1', { role: 'admin' })).status).toBe(403);
    const [row] = (await admin.get('/api/admin/interactions?text=what%20is')).body;
    expect(row).toMatchObject({ prompt: 'what is E for?', email: 'u@example.com', outcome: 'answered' });
    expect((await admin.get('/api/admin/interactions?text=%25')).body).toEqual([]);
  });
  it('applies an admin\'s change at once, keeps it, and protects the last admin', async () => {
    site = await start({}, chat());
    const [user, admin] = [site.browser(), site.browser()];
    await user.signIn('u@example.com');
    await admin.signIn('boss@example.com');
    const users = (await admin.get('/api/admin/users')).body as { id: number; email: string }[];
    const id = (email: string) => users.find((u) => u.email === email)!.id;
    await admin.request('PATCH', `/api/admin/users/${id('u@example.com')}`, { role: 'blocked' });
    expect((await user.ask('hi')).status).toBe(403);
    await user.signIn('u@example.com');
    expect((await user.get('/api/me')).body.role).toBe('blocked');
    expect((await admin.request('PATCH', `/api/admin/users/${id('boss@example.com')}`, { role: 'member' })).status).toBe(409);
    expect((await admin.request('PATCH', `/api/admin/users/${id('u@example.com')}`, { role: 'guest' })).status).toBe(400);
  });
});

describe('request safety', () => {
  it('refuses cross-site and malformed requests', async () => {
    site = await start({}, chat());
    const me = site.browser();
    expect((await me.request('POST', '/api/auth/sign-out', {}, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await me.ask('x'.repeat(501))).status).toBe(400);
    expect((await me.ask('hi', { model: 'nope' })).status).toBe(400);
    expect((await me.ask('hi', { snapshot: { registers: {}, ddram: [], cgram: [] } })).status).toBe(400);
  });
  it('rate limits bursts', async () => {
    site = await start({ QUOTA_VERIFIED: '99' }, chat());
    const me = site.browser();
    await me.signIn('fast@example.com');
    const codes = await Promise.all(Array.from({ length: 12 }, async () => (await me.ask('hi')).status));
    expect(codes.filter((c) => c === 429)).toHaveLength(2);
  });
  it('has no dev sign-in in production or on a public address', async () => {
    site = await start({ NODE_ENV: 'production' }, chat());
    expect((await site.browser().signIn('boss@example.com')).status).toBe(404);
    await site.close();
    site = await start({ PUBLIC_URL: 'https://lcd.example.com' }, chat());
    expect((await site.browser().request('POST', '/api/auth/dev', { email: 'boss@example.com', verified: true }, { Origin: 'https://lcd.example.com' })).status).toBe(404);
  });
});

describe('Google and GitHub sign-in', () => {
  const env = { GOOGLE_CLIENT_ID: 'g', GOOGLE_CLIENT_SECRET: 's', GITHUB_CLIENT_ID: 'h', GITHUB_CLIENT_SECRET: 's' };
  const fakeProviders = () => {
    const real = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const u = String(url);
      if (u.includes('127.0.0.1')) return real(url, init);
      if (u.includes('token')) return Response.json({ access_token: 't' });
      if (u.includes('userinfo')) return Response.json({ sub: '1', email: 'g@example.com', email_verified: true, name: 'Gee' });
      if (u.endsWith('/user/emails')) return Response.json([{ email: 'h@example.com', primary: true, verified: false }]);
      return Response.json({ id: 7, login: 'hub', name: null });
    });
  };
  it.each([['google', 'verified', 'Gee'], ['github', 'member', 'hub']])('%s', async (id, role, name) => {
    fakeProviders();
    site = await start(env, chat());
    const me = site.browser();
    const to = new URL((await me.get(`/api/auth/${id}/start`)).headers.get('location')!);
    expect(to.searchParams.get('redirect_uri')).toBe(`http://localhost:5173/api/auth/${id}/callback`);
    const back = await me.get(`/api/auth/${id}/callback?code=c&state=${to.searchParams.get('state')}`);
    expect(back.headers.get('location')).toBe('/');
    expect((await me.get('/api/me')).body).toMatchObject({ role, name });
    await me.request('POST', '/api/auth/sign-out', {});
    expect((await me.get('/api/me')).body.role).toBe('guest');
  });
  it('rejects a callback this browser did not start', async () => {
    fakeProviders();
    site = await start(env, chat());
    expect((await site.browser().get('/api/auth/google/callback?code=c&state=')).headers.get('location')).toBe('/?signin=failed');
    const me = site.browser();
    await me.get('/api/auth/google/start');
    expect((await me.get('/api/auth/google/callback?code=c&state=wrong')).headers.get('location')).toBe('/?signin=failed');
  });
});
