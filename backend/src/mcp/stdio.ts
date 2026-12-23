/** MCP over stdio, for desktop clients that start the server themselves. */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createLcdMcpServer } from './server.js';
import { LcdSession } from './session.js';

await createLcdMcpServer(new LcdSession(), { longLived: true }).connect(new StdioServerTransport());
