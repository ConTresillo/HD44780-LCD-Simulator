import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type Answer, type Outcome, type Step } from '../api';
import { QuotaMeter } from '../components/QuotaMeter';
import { Feed } from '../state/feed';
import { useGuide, useSession, useSimulator } from '../state/app-state';
import { setUi, useUi } from '../state/ui';

interface ToolUse { name: string; failed: boolean; bytes: number }
interface Turn {
  id: number; from: 'you' | 'assistant'; text: string; outcome?: Outcome | 'refused'; guide?: Answer['guide']; tools?: ToolUse[];
  /** Set while the answer is being written: what the assistant is busy with. */
  live?: string;
}

/** What each tool looks like to someone who has never heard of tools. */
const TOOL_NAMES: Record<string, string> = {
  read_display: 'Looked at the LCD', explain_byte: 'Looked up a byte', use_skill: 'Read a playbook', run_steps: 'Ran steps on the LCD',
  list_displays: 'Looked at the LCD models', change_display: 'Swapped the LCD', start_display: 'Started the LCD', print_text: 'Printed text',
  move_cursor: 'Moved the cursor', clear_display: 'Cleared the LCD', set_display: 'Set display and cursor', shift: 'Shifted the LCD',
  define_character: 'Drew a character', send_byte: 'Sent a byte', start_guide: 'Prepared a guide',
};
const bytesIn = (steps: Step[]) => steps.reduce((n, s) => n + s.writes.length, 0);
const IDEAS = ['Show me how to write my name', 'Write hello on line 2', 'What does 0x38 do?', 'Draw a heart', 'Why is nothing on my screen?'];

/** The floating assistant, bottom right. The chat stays mounted so closing it keeps the conversation. */
export function AssistantWidget({ onSignIn, onLog }: { onSignIn(): void; onLog(): void }) {
  const { chat: open } = useUi();
  const setOpen = (chat: boolean) => setUi({ chat });
  const { me } = useSession();
  const toggle = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); toggle.current?.focus(); };
  return (
    <>
      <section className="chat-window" data-open={open || undefined} inert={!open} aria-label="LCD Assistant" onKeyDown={(e) => { if (e.key === 'Escape') close(); }}>
        <header>
          <span className="avatar" aria-hidden="true">✦</span>
          <div><h2>LCD Assistant</h2><p data-online={!!me || undefined}>{me ? (me.practiceMode ? 'Practice mode' : 'Online') : 'Offline'}</p></div>
          <button className="key square" onClick={close} aria-label="Close assistant">×</button>
        </header>
        <Chat open={open} onSignIn={onSignIn} onLog={() => { setOpen(false); onLog(); }} />
      </section>
      <button ref={toggle} className="fab" aria-expanded={open} aria-label={open ? 'Close assistant' : 'Open LCD Assistant'} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {open ? <path d="M18 6 6 18M6 6l12 12" /> : <><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /><path d="M8 10h.01M12 10h.01M16 10h.01" strokeWidth="3" /></>}
        </svg>
      </button>
    </>
  );
}

function Chat({ open, onSignIn, onLog }: { open: boolean; onSignIn(): void; onLog(): void }) {
  const { sim, model } = useSimulator('model');
  const { me, offline, refresh, setQuota } = useSession();
  const guide = useGuide();
  const begin = (g: NonNullable<Answer['guide']>) => guide.start('lesson' in g ? g.lesson : g);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [message, setMessage] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [conversation, setConversation] = useState(newId);
  const stream = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // Follow the answer, unless the reader has scrolled up to look at something.
  const following = useRef(true);
  useEffect(() => { if (stream.current && following.current) stream.current.scrollTop = turns.length ? stream.current.scrollHeight : 0; }, [turns]);
  useEffect(() => { if (open && matchMedia('(hover: hover)').matches) input.current?.focus(); }, [open]);

  const nextId = useRef(0);
  const ask = async (text: string) => {
    if (!text.trim() || waiting) return;
    const id = nextId.current += 2;
    const update = (change: (turn: Turn) => Partial<Turn>) => setTurns((all) => all.map((t) => (t.id === id ? { ...t, ...change(t) } : t)));
    following.current = true;
    setTurns((all) => [...all, { id: id - 1, from: 'you', text }, { id, from: 'assistant', text: '', live: 'Thinking…' }]);
    setMessage('');
    setWaiting(true);
    const steps = new Feed<Step>();
    let replay: Promise<void> | undefined;
    try {
      const answer = await api.ask({ message: text, conversation, model: model.id, snapshot: sim.snapshot() }, (event) => {
        if (event.type === 'text') return update((t) => ({ text: event.fresh ? event.text : t.text + event.text }));
        if (event.type === 'preparing') return update(() => ({ live: event.tool === 'start_guide' ? 'Preparing a guide…' : 'Working on the LCD…' }));
        update((t) => ({ live: 'Thinking…', tools: [...t.tools ?? [], { name: event.tool, failed: event.failed, bytes: bytesIn(event.steps) }] }));
        if (event.steps.length === 0) return;
        // The LCD moves as soon as the first bytes are known, not when the talking is over.
        steps.add(...event.steps);
        replay ??= sim.replay(steps);
      });
      setQuota(answer.quota);
      update(() => ({ text: answer.reply, outcome: answer.outcome, guide: answer.guide, live: undefined }));
      steps.end();
      await replay;
      if (answer.guide) begin(answer.guide);
    } catch (error) {
      if (error instanceof ApiError && error.body.quota) setQuota(error.body.quota);
      update(() => ({ text: (error as Error).message, outcome: 'refused', live: undefined }));
      setMessage(text);
    } finally {
      steps.end();
      setWaiting(false);
    }
  };

  if (!me) {
    return <div className="chat-stream"><p className="bubble system">{offline ? 'The assistant needs the server, which is not reachable right now. Everything else still works.' : 'Connecting…'}</p>
      {offline && <button className="key" onClick={() => void refresh()}>Try again</button>}</div>;
  }
  const out = me.quota.remaining === 0;
  return (
    <>
      <QuotaMeter />
      <div className="chat-stream" role="log" aria-label="Conversation" ref={stream}
        onScroll={(e) => { const s = e.currentTarget; following.current = s.scrollHeight - s.scrollTop - s.clientHeight < 40; }}>
        <p className="bubble system">Ask about the display, tell me what to do with it, or ask me to show you how. I can guide you on the page, one click at a time.</p>
        {turns.length === 0 && <div className="ideas">{IDEAS.map((idea) => <button key={idea} className="chip" disabled={out} onClick={() => void ask(idea)}>{idea}</button>)}</div>}
        {turns.map((t) => (
          <div key={t.id} className={`bubble ${t.from}`} data-outcome={t.outcome} data-live={t.live && t.text ? '' : undefined} aria-busy={!!t.live}>
            <span className="visually-hidden">{t.from === 'you' ? 'You' : 'Assistant'}: </span>
            {!!t.tools?.length && <ToolList tools={t.tools} onLog={onLog} />}
            {t.text && <span className="words">{t.text}</span>}
            {t.live && !t.text && <span className="thinking">{t.live}</span>}
            {t.guide && <button className="link" onClick={() => begin(t.guide!)}>Start this guide again</button>}
          </div>
        ))}
      </div>
      <footer>
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); void ask(message); }}>
          <input ref={input} value={message} maxLength={me.maxMessage} disabled={out} autoComplete="off" aria-label="Your question"
            placeholder={out ? 'No questions left today' : 'Ask me to do something...'} onChange={(e) => setMessage(e.target.value)} />
          <button disabled={out || waiting || !message.trim()} aria-label="Send">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" /></svg>
          </button>
        </form>
        <p>
          {!me.signedIn && <><button className="link" onClick={onSignIn}>Sign in for more questions</button>. </>}
          {turns.length > 0 && <><button className="link" onClick={() => { setTurns([]); setConversation(newId()); }}>New chat</button>. </>}
          Questions are kept {me.retentionDays} days and the site admin can read them.
        </p>
      </footer>
    </>
  );
}

/** What the assistant did, in order. Bytes lead to the log, where each one is explained. */
function ToolList({ tools, onLog }: { tools: ToolUse[]; onLog(): void }) {
  return (
    <ul className="tool-list">
      {tools.map((tool, i) => (
        <li key={i} data-failed={tool.failed || undefined}>
          <span aria-hidden="true">{tool.failed ? '!' : '✓'}</span>{TOOL_NAMES[tool.name] ?? 'Used a tool'}{tool.failed && ' (did not work)'}
          {tool.bytes > 0 && <button className="link" onClick={onLog} aria-label={`${tool.bytes} bytes sent. See the log`}>{tool.bytes} {tool.bytes === 1 ? 'byte' : 'bytes'}</button>}
        </li>
      ))}
    </ul>
  );
}

/** crypto.randomUUID needs HTTPS, which a phone testing over the local network does not have. */
function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 15) | 64;
  b[8] = (b[8]! & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
