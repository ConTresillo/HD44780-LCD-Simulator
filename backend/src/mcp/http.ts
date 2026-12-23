import { randomUUID } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { Router, type Request } from 'express';
import { createLcdMcpServer } from './server.js';
import { LcdSession } from './session.js';

const MAX_SESSIONS = 100;
const MAX_PER_NETWORK = 10;
const IDLE_MS = 30 * 60 * 1000;

/** MCP over Streamable HTTP. Each client gets its own LCD, and no call here costs AI credit. */
export function mcpRouter(network: (req: Request) => string): Router {
  const open = new Map<string, { transport: StreamableHTTPServerTransport; seen: number; from: string }>();
  const router = Router();

  const dropIdle = () => {
    for (const { transport, seen } of open.values()) if (Date.now() - seen > IDLE_MS) void transport.close();
  };

  /** Closes the longest unused of these when there are too many, so new people can always connect. */
  const makeRoom = async (max: number, from?: string) => {
    const mine = [...open.values()].filter((s) => from === undefined || s.from === from).sort((a, b) => a.seen - b.seen);
    if (mine.length >= max) await mine[0]!.transport.close();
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
    const from = network(req);
    await makeRoom(MAX_PER_NETWORK, from);
    await makeRoom(MAX_SESSIONS);

    const transport: StreamableHTTPServerTransport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (sessionId) => void open.set(sessionId, { transport, seen: Date.now(), from }),
    });
    transport.onclose = () => { if (transport.sessionId) open.delete(transport.sessionId); };
    await createLcdMcpServer(new LcdSession(), { longLived: true }).connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  return router;
}
