import { randomUUID } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { Router } from 'express';
import { createLcdMcpServer } from './server.js';
import { LcdSession } from './session.js';

const MAX_SESSIONS = 100;
const IDLE_MS = 30 * 60 * 1000;

/** MCP over Streamable HTTP. Each client gets its own LCD, and no call here costs AI credit. */
export function mcpRouter(): Router {
  const open = new Map<string, { transport: StreamableHTTPServerTransport; seen: number }>();
  const router = Router();

  const dropIdle = () => {
    for (const { transport, seen } of open.values()) if (Date.now() - seen > IDLE_MS) void transport.close();
  };

  router.all('/', async (req, res) => {
    const fail = (status: number, message: string) => void res.status(status).json({ jsonrpc: '2.0', error: { code: -32000, message }, id: null });
    const id = req.get('mcp-session-id');
    if (id) {
      const session = open.get(id);
      if (!session) return fail(404, 'Session expired. Start a new one.');
      session.seen = Date.now();
      return session.transport.handleRequest(req, res, req.body);
    }
    if (req.method !== 'POST' || !isInitializeRequest(req.body)) return fail(400, 'Send an initialize request first.');
    dropIdle();
    if (open.size >= MAX_SESSIONS) return fail(503, 'Too many open sessions. Try again later.');

    const transport: StreamableHTTPServerTransport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (sessionId) => void open.set(sessionId, { transport, seen: Date.now() }),
    });
    transport.onclose = () => { if (transport.sessionId) open.delete(transport.sessionId); };
    await createLcdMcpServer(new LcdSession(), { longLived: true }).connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  return router;
}
