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
| `LLM_API_KEY` | The assistant, through [OpenRouter](https://openrouter.ai/keys) |
| `LLM_MODEL` | Which model it uses. Pick [one that supports tools](https://openrouter.ai/models?supported_parameters=tools). Several, separated by commas, are tried in turn when one is busy; after a `:free` model, other free ones are |
| `LLM_BASE_URL` | Another provider with an OpenAI-style API, or one on your computer such as Ollama |
| `TYPESAFE_API_KEY` | A second guardrail that uses TypeSafe AI's Jev model |
| `GOOGLE_CLIENT_ID` / `GITHUB_CLIENT_ID` and their secrets | Sign-in with Google or GitHub |
| `ADMIN_EMAILS` | Who can open `/admin` |
| `DATABASE_URL` | Keep accounts, quotas and questions in a Postgres database |
| `NEON_AUTH_URL` | Sign-in with a code sent by email |
| `AUTH_DEV_LOGIN=true` | Sign in as anyone, for testing on your own computer |

After setting the key, `npm run check-ai` asks the model to write on an LCD and says whether
it worked. Add a name to try another model: `npm run check-ai google/gemma-4-31b-it:free`.
Admins can do the same on a running site, under **AI model** on `/admin`, and switch the site to another model there. That choice is kept in the database and wins over `LLM_MODEL`.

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

Themes (`frontend/src/themes.ts`), guides (`core/src/lessons.ts`), the control
keys (`core/src/commands.ts`) and demos (`core/src/demos.ts`) are lists too. What a byte means is written once, in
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

Besides single tools there is `run_steps`, which does a whole job in one call, and skills:
short playbooks for layout, drawing, scrolling, bars, 4-bit wiring and blank screens. An
AI loads one with `use_skill`; apps with a prompt menu list them there too. They are
entries in `backend/src/mcp/skills.ts`.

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

### Panels and views

On a laptop or desktop every section is a panel. Drag its header to move it (or Alt + arrow
keys on its title), click the title to minimise it, × to hide it. **Panels** in the top bar
brings it back, and the arrows beside the columns push a whole side away. **Learn**,
**Write** and **Full bench** are starting layouts; each remembers your changes in the
browser. In a small window only one side is open at a time.
Phones and smaller tablets use tabs instead, with the display always in view.

To add a panel, list it in `PANELS` (and any view that should open with it) in
`frontend/src/state/arrangement.ts`, then give it a component in
`frontend/src/panels/registry.tsx`. In a component, `useSimulator('view')` redraws only
when the parts you name change, which keeps hovering fast.

### Who can ask how much

| Role | Questions per day | How to get it |
| --- | --- | --- |
| Guest | 20 | Just open the page |
| Signed in | 30 | Sign in without a verified email |
| Verified | 50 | Sign in with a verified email |
| Admin | 500 | Verified email listed in `ADMIN_EMAILS`, or promoted by an admin |

One message counts once, however many times the AI thinks or uses a tool for it. Inside
a question it is held to 6 rounds, 12 tool calls, 40,000 tokens and a minute.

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

## Sign-in

People type their email, get a code, and are in. No passwords. [Neon Auth](https://neon.com/docs/auth/overview)
makes, emails and checks the codes; after that the server uses its own session cookie.

1. In a Neon project, turn on Better Auth (Settings) with sign-up and sign-in by email.
2. Copy its Auth URL into `NEON_AUTH_URL`.
3. Put your own address in `ADMIN_EMAILS` to get the admin page at `/admin`.

Neon's shared email sender is meant for testing and is rate limited. Before many people
use the site, add your own SMTP sender in the same settings page. Google and GitHub
buttons appear if you set their keys (`backend/.env.example`).

## Put it online

One server runs the website, the API and MCP. Data lives in Postgres, so the server
itself can be thrown away and restarted at any time. Free on [Render](https://render.com)
and [Neon](https://neon.com):

1. In Neon, create a project and turn on sign-in as above.
2. In Render, choose New, Blueprint, and pick this repository. `render.yaml` has the setup.
3. Render asks for `DATABASE_URL` (Neon, Connect), `NEON_AUTH_URL`, `ADMIN_EMAILS` and
   `LLM_API_KEY` and `LLM_MODEL`.
4. In Neon, add the site's address, with `https://`, as a trusted domain.

A free Render server sleeps after 15 quiet minutes and takes about a minute to wake.
On other hosts also set `PUBLIC_URL`, and `TRUST_PROXY=1` if there is a proxy in front.
Without `DATABASE_URL` the server keeps a small Postgres in `backend/data`, which is meant
for your own computer; with `NODE_ENV=production` it refuses to start that way.

## Known gaps

- Japanese characters and some Greek letters in the font show as an outlined box.
- Instruction timing is described but not simulated.
