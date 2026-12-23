import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { start } from './helpers.js';

const closers: (() => unknown)[] = [];
afterEach(async () => { for (const close of closers.splice(0)) await close(); vi.restoreAllMocks(); });

/** Plays a provider: gives the scripted replies in turn and keeps what it was sent. */
async function provider(replies: object[], LLM_MODEL = 'some/model') {
  const got: { body: any; key: string | undefined }[] = [];
  const server = createServer((req, res) => {
    let text = '';
    req.on('data', (d) => { text += d; }).on('end', () => {
      got.push({ body: JSON.parse(text), key: req.headers.authorization });
      res.setHeader('Content-Type', 'application/json');
      const reply = replies[Math.min(got.length, replies.length) - 1] as { status?: number };
      res.statusCode = reply.status ?? 200;
      res.end(JSON.stringify(reply));
    });
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  const site = await start({ LLM_BASE_URL: url, LLM_MODEL });
  closers.push(site.close, () => { server.closeAllConnections(); server.close(); });
  return { got, site };
}
const says = (message: object) => ({ choices: [{ message }], usage: { total_tokens: 5 } });
const start_display = { id: 'a', type: 'function', function: { name: 'start_display', arguments: '{}' } };

describe('AI provider', () => {
  it('hands thoughts and signatures back after a tool call, with the tools', async () => {
    const reasoning_details = [{ type: 'reasoning.encrypted', data: 'xyz' }];
    const extra_content = { google: { thought_signature: 'sig' } };
    const { got, site } = await provider([
      says({ content: null, reasoning_details, reasoning_content: 'hmm', reasoning: 'hmm', refusal: null, tool_calls: [{ ...start_display, extra_content }] }),
      says({ content: 'It is on.' }),
    ]);
    expect((await site.browser().ask('turn it on')).body).toMatchObject({ outcome: 'answered', reply: 'It is on.' });
    expect(got[1]!.body.messages.at(-2)).toEqual({
      role: 'assistant', content: '', reasoning_details, reasoning_content: 'hmm', tool_calls: [{ ...start_display, extra_content }],
    });
    expect(got[1]!.body.tools).toEqual(got[0]!.body.tools);
    expect(got[0]!.body).not.toHaveProperty('temperature');
    expect(got[0]!.key).toBeUndefined();
  });
  it.each([
    ['in the reply', { error: { code: 429, message: 'Rate limited' } }],
    ['in the choice', { choices: [{ error: { code: 502, message: 'Provider down' }, message: { content: '' } }] }],
  ])('does not charge for an error sent %s with status 200', async (_, reply) => {
    const { site } = await provider([reply]);
    const { body } = await site.browser().ask('hello');
    expect(body).toMatchObject({ outcome: 'failed', quota: { used: 0 } });
  });
  it('moves to the next model when one is busy, and stays with it for the question', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { got, site } = await provider([
      { status: 429, error: { message: 'busy' } },
      says({ content: null, reasoning_details: ['b thought this'], tool_calls: [start_display] }),
      { status: 503, error: { message: 'down' } },
      says({ content: 'It is on.' }),
    ], 'a/one, b/two');
    expect((await site.browser().ask('turn it on')).body).toMatchObject({ outcome: 'answered', reply: 'It is on.' });
    expect(got.map((g) => g.body.model)).toEqual(['a/one', 'b/two', 'b/two', 'a/one']);
    // One model's private thoughts mean nothing to another, and could be refused.
    expect(got[2]!.body.messages.at(-2)).toHaveProperty('reasoning_details');
    expect(got[3]!.body.messages.at(-2)).not.toHaveProperty('reasoning_details');
  });
  it('does not hammer a provider that refuses the key', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { got, site } = await provider([{ status: 401, error: { message: 'no' } }], 'a/one,b/two');
    expect((await site.browser().ask('hi')).body.outcome).toBe('failed');
    expect(got).toHaveLength(1);
  });
  it('lets an admin, and nobody else, test a model by name', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const steps = JSON.stringify({ steps: [{ do: 'start' }, { do: 'print', text: 'HELLO', row: 1, col: 0 }] });
    const { got, site } = await provider([
      says({ content: null, tool_calls: [{ id: 'a', type: 'function', function: { name: 'run_steps', arguments: steps } }] }),
      says({ content: 'HELLO is on line 2.' }),
      says({ content: 'I wrote HELLO.' }),
      { error: { code: 429, message: 'Rate limit exceeded: free-models-per-day' } },
    ]);
    const [guest, user, boss] = [site.browser(), site.browser(), site.browser()];
    await user.signIn('u@example.com');
    await boss.signIn('boss@example.com');
    const check = (who: typeof boss, model: string) => who.request('POST', '/api/admin/ai/check', { model });
    expect([(await check(guest, 'a/b')).status, (await check(user, 'a/b')).status, got.length]).toEqual([401, 403, 0]);
    expect((await boss.get('/api/admin/ai')).body).toEqual({ model: 'some/model', enabled: true });
    expect((await check(boss, 'other/model:free')).body).toMatchObject({ works: true, screen: [' '.repeat(16), 'HELLO'.padEnd(16)], tools: ['run_steps'], tokens: 10 });
    expect(got[0]!.body.model).toBe('other/model:free');
    expect((await check(boss, 'all/talk')).body).toMatchObject({ works: false, verdict: expect.stringMatching(/not on line 2/) });
    expect((await check(boss, 'busy/one')).body).toMatchObject({ works: false, verdict: expect.stringMatching(/Too many requests/), detail: expect.stringMatching(/per-day/) });
    expect((await check(boss, 'http://evil.example/?x')).status).toBe(400);
    expect((await boss.get('/api/me')).body.quota.used).toBe(0);
    expect((await boss.get('/api/admin/interactions')).body).toEqual([]);
  });
  it('uses OpenRouter unless told otherwise', () => {
    expect(loadConfig({}).llm.enabled).toBe(false);
    expect(loadConfig({ LLM_API_KEY: 'k' }).llm).toMatchObject({ enabled: true, baseUrl: 'https://openrouter.ai/api/v1' });
    expect(loadConfig({ LLM_API_KEY: 'k', LLM_MODEL: 'a/b' }).llm).toMatchObject({ model: 'a/b', fallbacks: [] });
    expect(loadConfig({ LLM_API_KEY: 'k', LLM_MODEL: 'a/b:free, c/d' }).llm).toMatchObject({ model: 'a/b:free', fallbacks: ['c/d', 'openrouter/free'] });
    expect(() => loadConfig({ LLM_BASE_URL: 'http://localhost:11434/v1' })).toThrow(/LLM_MODEL/);
  });
});
