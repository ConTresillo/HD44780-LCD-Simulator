import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SKILLS } from '../src/mcp/skills.js';
import { start } from './helpers.js';

let close: (() => Promise<unknown>) | undefined;
afterEach(async () => { await close?.(); close = undefined; });
const text = (r: any) => JSON.parse(r.content[0].text);

describe('MCP server', () => {
  it('gives each HTTP client its own LCD', async () => {
    const site = await start();
    close = site.close;
    const connect = async () => {
      const client = new Client({ name: 't', version: '1' });
      await client.connect(new StreamableHTTPClientTransport(new URL(`${site.base}/mcp`)));
      return client;
    };
    const [a, b] = await Promise.all([connect(), connect()]);
    expect((await a.listTools()).tools.length).toBe(14);
    await a.callTool({ name: 'change_display', arguments: { model: '20x4' } });
    await a.callTool({ name: 'start_display' });
    const printed = text(await a.callTool({ name: 'print_text', arguments: { text: 'row four', row: 3 } }));
    expect(printed.now.screen[3].trim()).toBe('row four');
    expect(printed.sent[0]).toContain('0xD4');
    // The byte budget is per call, so a long session keeps working.
    for (let i = 0; i < 8; i++) expect((await a.callTool({ name: 'print_text', arguments: { text: 'x'.repeat(160) } })).isError).toBe(false);
    expect(text(await b.callTool({ name: 'read_display' }))).toMatchObject({ model: '16x2', display: 'off' });
    await Promise.all([a.close(), b.close()]);
  });
  it('does a whole job in one call, and offers every skill both ways', async () => {
    const site = await start();
    close = site.close;
    const client = new Client({ name: 't', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${site.base}/mcp`)));
    const job = (steps: unknown[]) => client.callTool({ name: 'run_steps', arguments: { steps } });
    const done = text(await job([
      { do: 'start' }, { do: 'character', slot: 0, rows: [0, 10, 31, 31, 14, 4, 0, 0] },
      { do: 'print', text: 'I \u0000 LCDs', row: 0, col: 4 }, { do: 'print', text: '65%', row: 1, col: 0 }, { do: 'byte', rs: true, byte: 0x21 },
      { do: 'display', cursor: true },
    ]));
    expect(done.now.screen).toEqual(['    I ① LCDs    ', '65%!            ']);
    // The way a model can write it, and what it hears when it sends garbage instead.
    expect(text(await job([{ do: 'print', text: '{0}{7}{8}', row: 0, col: 0 }])).now.screen[0]).toBe('①⑧{8} ① LCDs    ');
    const garbled = await job([{ do: 'print', text: '\u007f', row: 0, col: 0 }]) as { isError: boolean; content: { text: string }[] };
    expect([garbled.isError, garbled.content[0]!.text]).toEqual([true, expect.stringMatching(/\{0\} to \{7\}/)]);
    expect(done.now.cursor).toBe('on');
    const failed = await job([{ do: 'clear' }, { do: 'print', text: 'x', row: 3, col: 0 }]);
    expect(failed.isError).toBe(true);
    expect((failed.content as { text: string }[])[0]!.text).toMatch(/Step 2 \(print\).*2 rows/);
    const { prompts } = await client.listPrompts();
    expect(prompts.length).toBe(SKILLS.length);
    for (const { id, how } of SKILLS) {
      expect(((await client.callTool({ name: 'use_skill', arguments: { skill: id } })).content as { text: string }[])[0]!.text).toContain(how);
      expect(JSON.stringify((await client.getPrompt({ name: id })).messages)).toContain(how.slice(0, 40));
    }
    await client.close();
  });
  it('refuses other websites', async () => {
    const site = await start();
    close = site.close;
    expect((await fetch(`${site.base}/mcp`, { method: 'POST', headers: { Origin: 'https://evil.example' } })).status).toBe(403);
  });
  it('runs over stdio', async () => {
    const client = new Client({ name: 't', version: '1' });
    close = () => client.close();
    await client.connect(new StdioClientTransport({ command: process.execPath, args: ['--import', 'tsx', path.join(import.meta.dirname, '../src/mcp/stdio.ts')] }));
    expect(text(await client.callTool({ name: 'explain_byte', arguments: { byte: 0x0e } })).name).toBe('Display control');
  }, 20_000);
});
