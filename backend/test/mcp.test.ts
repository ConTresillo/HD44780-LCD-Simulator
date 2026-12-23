import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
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
    expect((await a.listTools()).tools.length).toBe(12);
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
