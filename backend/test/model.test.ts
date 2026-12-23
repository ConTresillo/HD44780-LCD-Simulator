import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OpenAiCompatibleModel } from '../src/assistant/model.js';
import { ModelChoice } from '../src/assistant/model-choice.js';
import { loadConfig, withModels } from '../src/config.js';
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
  it('gives up on a stalled model, and asks it last next time', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const asked: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      const { model } = JSON.parse(String(init!.body));
      asked.push(model);
      if (model !== 'slow/one') return Promise.resolve(Response.json(says({ content: 'hi' })));
      return new Promise((_, no) => init!.signal!.addEventListener('abort', () => no(init!.signal!.reason)));
    });
    const chat = new OpenAiCompatibleModel({ apiKey: 'k', baseUrl: 'https://x.test', model: 'slow/one', fallbacks: ['b/two'], patience: 50 });
    const ask = () => chat.complete([{ role: 'user', content: 'x' }], [], AbortSignal.timeout(3000));
    expect((await ask()).content + (await ask()).content).toBe('hihi');
    expect(asked).toEqual(['slow/one', 'b/two', 'b/two']);
  });
  it('says so when every model is busy, and gives the question back', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { site } = await provider([{ status: 429, error: { message: 'busy' } }], 'a/one,b/two');
    const { body } = await site.browser().ask('hi');
    expect(body.reply).toMatch(/busy right now.*did not count/);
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
    expect((await boss.get('/api/admin/ai')).body).toEqual({ model: 'some/model', usual: 'some/model', enabled: true });
    expect((await check(boss, 'other/model:free')).body).toMatchObject({ works: true, screen: [' '.repeat(16), 'HELLO'.padEnd(16)], tools: ['run_steps'], tokens: 10 });
    expect(got[0]!.body.model).toBe('other/model:free');
    expect((await check(boss, 'all/talk')).body).toMatchObject({ works: false, verdict: expect.stringMatching(/not on line 2/) });
    expect((await check(boss, 'busy/one')).body).toMatchObject({ works: false, verdict: expect.stringMatching(/Too many requests/), detail: expect.stringMatching(/per-day/) });
    expect((await check(boss, 'http://evil.example/?x')).status).toBe(400);
    expect((await boss.get('/api/me')).body.quota.used).toBe(0);
    expect((await boss.get('/api/admin/interactions')).body).toEqual([]);
  });
  it('lets an admin, and nobody else, change the model for everyone, and remembers it', async () => {
    const { got, site } = await provider([says({ content: 'Hi.' })]);
    const [guest, user, boss] = [site.browser(), site.browser(), site.browser()];
    await user.signIn('u@example.com');
    await boss.signIn('boss@example.com');
    const pick = (who: typeof boss, model: string) => who.request('PUT', '/api/admin/ai', { model });
    expect([(await pick(guest, 'a/b')).status, (await pick(user, 'a/b')).status, (await pick(boss, 'a b')).status, (await pick(boss, 'a/b,c/d')).status]).toEqual([401, 403, 400, 400]);
    expect((await pick(boss, 'new/one')).body).toEqual({ model: 'new/one', usual: 'some/model', enabled: true });
    await guest.ask('hi');
    expect(got.at(-1)!.body.model).toBe('new/one');
    // A restarted server reads the pick from the database.
    const restarted = await ModelChoice.load(site.db, loadConfig({ LLM_API_KEY: 'k', LLM_MODEL: 'some/model' }).llm);
    expect([restarted.model, restarted.usual]).toEqual(['new/one', 'some/model']);
    await pick(boss, 'some/model');
    await guest.ask('hi');
    expect(got.at(-1)!.body.model).toBe('some/model');
    expect(await site.db.query("SELECT 1 FROM meta WHERE key = 'llm_model'")).toEqual([]);
  });
  it('gives stand-ins to a free pick only', () => {
    const { llm } = loadConfig({ LLM_API_KEY: 'k', LLM_MODEL: 'a/b:free' });
    expect(withModels(llm, ['c/paid']).fallbacks).toEqual([]);
    expect(withModels(llm, ['openrouter/x:free']).fallbacks).toContain('openrouter/free');
  });
  it('uses OpenRouter unless told otherwise', () => {
    expect(loadConfig({}).llm.enabled).toBe(false);
    expect(loadConfig({ LLM_API_KEY: 'k' }).llm).toMatchObject({ enabled: true, baseUrl: 'https://openrouter.ai/api/v1' });
    expect(loadConfig({ LLM_API_KEY: 'k', LLM_MODEL: 'a/b' }).llm).toMatchObject({ model: 'a/b', fallbacks: [] });
    expect(loadConfig({ LLM_API_KEY: 'k', LLM_MODEL: 'a/b:free, c/d' }).llm).toMatchObject({ model: 'a/b:free', fallbacks: ['c/d', 'prime-intellect/intellect-4:free', 'nvidia/nemotron-3.5-lightning:free', 'openrouter/free'] });
    expect(() => loadConfig({ LLM_BASE_URL: 'http://localhost:11434/v1' })).toThrow(/LLM_MODEL/);
  });
});
