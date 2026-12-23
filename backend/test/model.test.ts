import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { start } from './helpers.js';

const closers: (() => unknown)[] = [];
afterEach(async () => { for (const close of closers.splice(0)) await close(); });

/** Plays a provider: gives the scripted replies in turn and keeps what it was sent. */
async function provider(replies: object[]) {
  const got: { body: any; key: string | undefined }[] = [];
  const server = createServer((req, res) => {
    let text = '';
    req.on('data', (d) => { text += d; }).on('end', () => {
      got.push({ body: JSON.parse(text), key: req.headers.authorization });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(replies[Math.min(got.length, replies.length) - 1]));
    });
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  const site = await start({ LLM_BASE_URL: url, LLM_MODEL: 'some/model' });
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
    ['as an empty answer', says({ content: '' })],
  ])('does not charge for an error sent %s with status 200', async (_, reply) => {
    const { site } = await provider([reply]);
    const { body } = await site.browser().ask('hello');
    expect(body).toMatchObject({ outcome: 'failed', quota: { used: 0 } });
  });
  it('uses OpenRouter unless told otherwise', () => {
    expect(loadConfig({}).llm.enabled).toBe(false);
    expect(loadConfig({ LLM_API_KEY: 'k' }).llm).toMatchObject({ enabled: true, baseUrl: 'https://openrouter.ai/api/v1' });
    expect(loadConfig({ LLM_API_KEY: 'k', LLM_MODEL: 'a/b' }).llm.model).toBe('a/b');
    expect(() => loadConfig({ LLM_BASE_URL: 'http://localhost:11434/v1' })).toThrow(/LLM_MODEL/);
  });
});
