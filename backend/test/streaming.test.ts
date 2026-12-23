import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { EventReader } from '@lcd/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AnswerEvent } from '../src/assistant/live-answer.js';
import type { Guard } from '../src/guards/guard.js';
import { start } from './helpers.js';

const closers: (() => unknown)[] = [];
afterEach(async () => { for (const close of closers.splice(0)) await close(); vi.restoreAllMocks(); });

type Script = { status?: number; deltas?: object[]; error?: object; cut?: true; usage?: false };
/** Plays a provider that streams, cutting its text at awkward places. */
async function provider(scripts: Script[], LLM_MODEL = 'some/model', guards?: Guard[]) {
  const got: any[] = [];
  const server = createServer((req, res) => {
    let text = '';
    req.on('data', (d) => { text += d; }).on('end', async () => {
      got.push(JSON.parse(text));
      const { status = 200, deltas = [], error, cut, usage } = scripts[Math.min(got.length, scripts.length) - 1]!;
      if (status !== 200) return void res.writeHead(status).end('{}');
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const chunks: object[] = deltas.map((delta) => ({ choices: [{ delta }] }));
      if (error) chunks.push({ error, choices: [{ delta: { content: '' }, finish_reason: 'error' }] });
      else if (!cut) chunks.push({ choices: [{ delta: {}, finish_reason: 'stop' }], ...(usage === false ? {} : { usage: { total_tokens: 5 } }) });
      const bytes = Buffer.from(`: OPENROUTER PROCESSING\n\n${chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('')}${error || cut ? '' : 'data: [DONE]\n\n'}`);
      for (let i = 0; i < bytes.length; i += 37) { res.write(bytes.subarray(i, i + 37)); await new Promise((r) => setImmediate(r)); }
      res.end();
    });
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const site = await start({ LLM_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, LLM_MODEL }, guards ? { guards } : {});
  closers.push(site.close, () => { server.closeAllConnections(); server.close(); });
  const watch = async (message: string) => {
    const person = site.browser();
    const { createLcd } = await import('@lcd/core');
    const { body, headers } = await person.request('POST', '/api/assistant',
      { message, conversation: person.conversation, model: '16x2', snapshot: createLcd('16x2').snapshot() }, { Accept: 'text/event-stream' });
    const events = new EventReader().push(String(body)).map((d) => JSON.parse(d)) as (AnswerEvent & Record<string, any>)[];
    const shown = events.reduce((all, e) => (e.type === 'text' ? (e.fresh ? e.text : all + e.text) : all), '');
    return { events, shown, done: events.at(-1) as any, headers };
  };
  return { got, watch, site };
}
const words = (text: string) => text.split(/(?<= )/).map((content) => ({ content }));
const quiet = () => { vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {}); };

describe('streaming', () => {
  it('sends words as they are written, and the full answer last', async () => {
    const { watch, got } = await provider([{ deltas: words('Pin RS picks data – or a command. Nice') }]);
    const { events, shown, done, headers } = await watch('what is RS?');
    expect(headers.get('content-type')).toMatch(/^text\/event-stream/);
    expect(events.filter((e) => e.type === 'text').length).toBeGreaterThan(4);
    expect(done).toMatchObject({ type: 'done', outcome: 'answered', reply: 'Pin RS picks data – or a command. Nice', quota: { used: 1 } });
    expect(done.reply.startsWith(shown)).toBe(true);
    expect(got[0]).toMatchObject({ stream: true, stream_options: { include_usage: true } });
  });
  it('puts tool calls together from pieces, reports each at once, and returns thoughts whole', async () => {
    const thought = (part: object) => ({ reasoning_details: [{ type: 'reasoning.text', index: 0, ...part }] });
    const { watch, got } = await provider([
      { deltas: [
        thought({ text: 'Start, ' }), thought({ text: 'then print.' }), thought({ signature: 'sig' }), { content: 'Let me try. ' },
        { tool_calls: [{ index: 0, id: 'a', type: 'function', function: { name: 'start_display', arguments: '' } }] },
        { tool_calls: [{ index: 0, function: { arguments: '{}' } }] },
        { tool_calls: [{ index: 1, id: 'b', type: 'function', function: { name: 'print_text', arguments: '{"text"' } }] },
        { tool_calls: [{ index: 1, function: { arguments: ':"HI"}' } }] },
      ] },
      { deltas: words('It says HI now.') },
    ]);
    const { events, shown, done } = await watch('write HI');
    expect(events.map((e) => e.type).filter((t, i, all) => t !== all[i - 1])).toEqual(['text', 'preparing', 'tool', 'text', 'done']);
    const tools = events.filter((e) => e.type === 'tool') as any[];
    expect(tools.map((t) => [t.tool, t.failed])).toEqual([['start_display', false], ['print_text', false]]);
    expect(tools[1].steps[0].writes).toEqual([{ rs: true, byte: 0x48 }, { rs: true, byte: 0x49 }]);
    expect(tools.flatMap((t) => t.steps)).toEqual(done.steps);
    expect(shown).toBe('It says HI');
    const sentBack = got[1].messages.at(-3);
    expect(sentBack.reasoning_details).toEqual([{ type: 'reasoning.text', index: 0, text: 'Start, then print.', signature: 'sig' }]);
    expect(sentBack.tool_calls.map((c: any) => [c.id, c.function.arguments])).toEqual([['a', '{}'], ['b', '{"text":"HI"}']]);
  });
  it('starts the words again when a model breaks off and another takes over', async () => {
    quiet();
    const { watch } = await provider([{ deltas: words('The first model said '), cut: true }, { deltas: words('The second one answers.') }], 'a/one,b/two');
    const { shown, done } = await watch('hi');
    expect(shown).toBe('The second one');
    expect(done).toMatchObject({ outcome: 'answered', reply: 'The second one answers.' });
  });
  it.each([
    ['gives the question back when nothing was written', [], 0],
    ['charges once the model has written something', words('Well, you '), 1],
  ])('%s', async (_, deltas, used) => {
    quiet();
    const { watch } = await provider([{ deltas, error: { code: 502, message: 'Provider down' } }]);
    expect((await watch('hi')).done).toMatchObject({ outcome: 'failed', quota: { used } });
  });
  it('never shows a key, not even the start of one', async () => {
    const { watch } = await provider([{ deltas: ['Sure: ', 'sk-or', '-v1-abcdef', '0123456789abcdef', ' there'].map((content) => ({ content })) }]);
    const { events, done } = await watch('hi');
    expect(JSON.stringify(events)).not.toContain('sk-or');
    expect(done.outcome).toBe('blocked-output');
  });
  it('waits with the words when a guard has to see them all first', async () => {
    const slow: Guard = { name: 'slow', stages: ['output'], inspect: async () => null };
    const { watch } = await provider([{ deltas: words('One two three.') }], 'some/model', [slow]);
    expect((await watch('hi')).events.map((e) => e.type)).toEqual(['done']);
  });
  it('counts tokens itself when the provider does not', async () => {
    const { watch, site } = await provider([{ deltas: words('Hello there.'), usage: false }]);
    await watch('hi');
    expect(Number((await site.db.query('SELECT tokens FROM interactions') as { tokens: number }[])[0]!.tokens)).toBeGreaterThan(100);
  });
});
