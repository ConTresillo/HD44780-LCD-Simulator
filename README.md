# HD44780 LCD Simulator

A simulator for HD44780 character LCDs, the ones in most Arduino kits. Click the
screen and type, or flip the pins yourself and see what every bit means. Step-by-step
guides darken the page, point at what to press, and move on when you press it.
An AI assistant can answer questions, drive the same pins and start a guide of its own.
The LCD is also an MCP server that other AI apps can use.

This is a simulator. It does not talk to real hardware, and it finishes every
instruction instantly, so the busy flag always reads "ready".

## Run it

You need Node 22.13 or newer.

```
npm install
npm run dev
```

Open http://localhost:5173. Nothing needs configuring: without an AI key the assistant
runs in a small practice mode. To set up the real one, copy `backend/.env.example`
to `backend/.env` and fill in what you want.

| Setting | What it turns on |
| --- | --- |
| `LLM_API_KEY` | The assistant, using Groq or any OpenAI-compatible API (`LLM_BASE_URL`, `LLM_MODEL`) |
| `TYPESAFE_API_KEY` | A second guardrail that uses TypeSafe AI's Jev model |
| `GOOGLE_CLIENT_ID` / `GITHUB_CLIENT_ID` and their secrets | Sign-in |
| `ADMIN_EMAILS` | Who can open `/admin` |
| `AUTH_DEV_LOGIN=true` | Sign in as anyone, for testing on your own computer |

Other commands: `npm test`, `npm run typecheck`, `npm run build`, `npm start`
(serves the built site and API together), `npm run cli` (an LCD in the terminal).

## Add an LCD

Add one entry to the list in `core/src/catalog.ts`. The menu, the drawing, the
memory view, the assistant and the MCP tools all read from that list.

```ts
{ id: '24x2', name: '24 × 2', cols: 24, rows: run(24, 0x00, 0x40), functionSet: TWO_LINES,
  controller: 'hd44780', note: 'Shown in the guide.' },
```

`rows` says which memory address each row starts at. That is the only thing that
differs between HD44780 displays. For a different chip, implement `LcdController`
from `core/src/controller.ts` and register it in the same file.

Themes (`frontend/src/themes.ts`), guides (`core/src/lessons.ts`) and the control
keys (`core/src/commands.ts`) are lists too. What a byte means is written once, in
`core/src/hd44780/instructions.ts`: the chip, the explanations, the command list and
the assistant all read it.

A guide step says what to achieve, such as "send 0x48 as a character". The page works
out which pin to point at from how the pins are set now, so a wrong click never breaks
a guide. The assistant writes guides in the same form with its `start_guide` tool.

## Use it from another AI app (MCP)

Over stdio, for example in Claude Desktop's config:

```json
{ "mcpServers": { "lcd": { "command": "npm", "args": ["run", "-s", "mcp", "--prefix", "/path/to/HD44780-LCD-Simulator"] } } }
```

Or over HTTP at `http://localhost:3000/mcp`. Each connection gets its own LCD.

## How it fits together

```
core/       The LCD itself: controller, models, driver, script language, font. No dependencies.
backend/    MCP server and tools, assistant, guardrails, accounts, quota, admin API.
frontend/   The website. Runs `core` in the browser.
```

The LCD you see runs in your browser. When you ask the assistant something, the page
sends the LCD's current state. The server puts it in a temporary LCD, lets the model
call the MCP tools on it, and returns the bytes that were sent. The page replays
those bytes on your LCD, so the assistant can do nothing you could not do with the pins.

### Who can ask how much

| Role | Questions per day | How to get it |
| --- | --- | --- |
| Guest | 5 | Just open the page |
| Signed in | 15 | Sign in without a verified email |
| Verified | 50 | Sign in with a verified email |
| Admin | 500 | Verified email listed in `ADMIN_EMAILS`, or promoted by an admin |

All limits are settings. There is also a cap per network for guests and one for the
whole site. Days end at midnight UTC. A question that fails is given back; one that
the guardrails block still counts.

### Guardrails

- Questions: length and rate limits, checks for prompt injection, then Jev if it is set up.
- Tools: the model can only touch a temporary LCD, with checked arguments and a cap on steps and bytes.
- Answers: checked for leaked instructions and keys, then Jev. A blocked answer's bytes are dropped too.

No filter catches every attack. The main protection is that the model has no access
to anything except that LCD.

Questions are stored for 30 days (`LOG_RETENTION_DAYS`) and shown to admins. The page
tells people this. Network addresses are stored only as keyed hashes.

## Put it online

Run `npm run build`, then `npm start` with `NODE_ENV=production` and `PUBLIC_URL` set
to your address, on a host that runs Node and has a persistent disk. Accounts and
quotas are in an SQLite file (`DATABASE_PATH`). Set `TRUST_PROXY=1` behind a proxy.

A static host alone, such as Vercel, can serve the simulator and the guide. The assistant,
accounts and admin page need the server; forward `/api` and `/mcp` to it.

## Known gaps

- Japanese characters and some Greek letters in the font show as an outlined box.
- Instruction timing is described but not simulated.
