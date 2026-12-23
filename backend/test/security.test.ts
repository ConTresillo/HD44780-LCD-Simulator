import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeModel, start } from './helpers.js';

const closers: (() => unknown)[] = [];
afterEach(async () => { for (const close of closers.splice(0)) await close(); vi.restoreAllMocks(); });
const run = async (...args: Parameters<typeof start>) => {
  const site = await start(...args);
  closers.push(site.close);
  return site;
};

/** A sign-in service that says whatever an attacker might get it to say. */
async function neon(user: { id: string; email: string }) {
  const server = createServer((_req, res) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ user })); }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  closers.push(() => { server.closeAllConnections(); server.close(); });
  return { NEON_AUTH_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}
const verify = (who: { request: Function }, email: string) => who.request('POST', '/api/auth/email/verify', { email, code: '123456' });

describe('sign-in service is not trusted blindly', () => {
  it('refuses a code that comes back for a different address', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const site = await run(await neon({ id: 'n1', email: 'boss@example.com' }));
    const attacker = site.browser();
    await verify(attacker, 'attacker@example.com');
    expect((await attacker.get('/api/me')).body).toMatchObject({ signedIn: false, isAdmin: false });
    expect((await attacker.get('/api/admin/users')).status).toBe(401);
  });
  it('does not hand over an account when the service moves its id to another address', async () => {
    const user = { id: 'same-id', email: 'ann@example.com' };
    const site = await run(await neon(user));
    const [ann, attacker, boss] = [site.browser(), site.browser(), site.browser()];
    await verify(ann, 'ann@example.com');
    await boss.signIn('boss@example.com');
    const id = (await boss.get('/api/admin/users')).body.find((u: any) => u.email === 'ann@example.com').id;
    await boss.request('PATCH', `/api/admin/users/${id}`, { role: 'admin' });
    user.email = 'attacker@example.com';
    await verify(attacker, 'attacker@example.com');
    expect((await attacker.get('/api/me')).body).toMatchObject({ email: 'attacker@example.com', isAdmin: false });
    expect((await ann.get('/api/me')).body).toMatchObject({ email: 'ann@example.com', isAdmin: true });
  });
});

describe('spending', () => {
  it('counts a failed question once the model has done paid work', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const site = await run({}, { chat: new FakeModel([{ content: '', tokens: 3000 }]) });
    const { body } = await site.browser().ask('reply with nothing at all');
    expect(body).toMatchObject({ outcome: 'failed', quota: { used: 1 } });
    expect(body.reply).not.toMatch(/did not count/);
  });
});

describe('admin access', () => {
  it('ends as soon as an address leaves ADMIN_EMAILS', async () => {
    const before = await run();
    const boss = before.browser();
    await boss.signIn('boss@example.com');
    const { Users } = await import('../src/accounts/users.js');
    const [session] = await before.db.query<{ user_id: number }>('SELECT user_id FROM sessions');
    const after = new Users(before.db, []);
    const { token } = await after.openSession(session!.user_id);
    expect((await after.bySession(token))?.role).toBe('verified');
  });
});

describe('MCP', () => {
  const hello = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'x', version: '1' } } };
  it('does not let one network take every session', async () => {
    const site = await run({ CLIENT_IP_HEADER: 'x-test-ip' });
    const open = (ip: string) => fetch(`${site.base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'x-test-ip': ip }, body: JSON.stringify(hello) }).then(async (r) => { await r.text(); return r.status; });
    const flood = [];
    for (let i = 0; i < 105; i++) flood.push(await open('10.0.0.1'));
    expect(flood).toContain(200);
    expect(await open('10.0.0.2')).toBe(200);
  });
});

describe('responses', () => {
  it('tell browsers to stay on https, and only then', async () => {
    const secure = await run({ PUBLIC_URL: 'https://lcd.example.com' });
    expect((await fetch(`${secure.base}/api/health`)).headers.get('strict-transport-security')).toMatch(/max-age=\d{7,}/);
    const plain = await run();
    expect((await fetch(`${plain.base}/api/health`)).headers.get('strict-transport-security')).toBeNull();
  });
  it('do not let another site reach the dev sign-in through its own name for this computer', async () => {
    const site = await run();
    const { port } = new URL(site.base);
    const body = JSON.stringify({ email: 'boss@example.com', verified: true });
    const status = await new Promise((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path: '/api/auth/dev', method: 'POST', headers: { Host: 'evil.example', Origin: 'http://evil.example', 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, (res) => { res.resume(); resolve(res.statusCode); });
      req.on('error', reject).end(body);
    });
    expect([403, 404]).toContain(status);
  });
});
