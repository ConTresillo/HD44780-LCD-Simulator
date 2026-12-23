import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type Answer, type Outcome } from '../api';
import { QuotaMeter } from '../components/QuotaMeter';
import { useGuide, useSession, useSimulator } from '../state/app-state';
import { setUi, useUi } from '../state/ui';

interface Turn { id: number; from: 'you' | 'assistant'; text: string; outcome?: Outcome | 'refused'; bytes?: number; guide?: Answer['guide'] }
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
  useEffect(() => { if (stream.current) stream.current.scrollTop = turns.length ? stream.current.scrollHeight : 0; }, [turns, waiting]);
  useEffect(() => { if (open && matchMedia('(hover: hover)').matches) input.current?.focus(); }, [open]);

  const add = (turn: Omit<Turn, 'id'>) => setTurns((all) => [...all, { ...turn, id: all.length }]);
  const ask = async (text: string) => {
    if (!text.trim() || waiting) return;
    add({ from: 'you', text });
    setMessage('');
    setWaiting(true);
    try {
      const answer = await api.ask({ message: text, conversation, model: model.id, snapshot: sim.snapshot() });
      setQuota(answer.quota);
      add({ from: 'assistant', text: answer.reply, outcome: answer.outcome, bytes: answer.steps.reduce((n, s) => n + s.writes.length, 0), guide: answer.guide });
      await sim.replay(answer.steps);
      if (answer.guide) begin(answer.guide);
    } catch (error) {
      if (error instanceof ApiError && error.body.quota) setQuota(error.body.quota);
      add({ from: 'assistant', text: (error as Error).message, outcome: 'refused' });
      setMessage(text);
    } finally {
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
      <div className="chat-stream" role="log" aria-label="Conversation" ref={stream}>
        <p className="bubble system">Ask about the display, tell me what to do with it, or ask me to show you how. I can guide you on the page, one click at a time.</p>
        {turns.length === 0 && <div className="ideas">{IDEAS.map((idea) => <button key={idea} className="chip" disabled={out} onClick={() => void ask(idea)}>{idea}</button>)}</div>}
        {turns.map((t) => (
          <div key={t.id} className={`bubble ${t.from}`} data-outcome={t.outcome}>
            <span className="visually-hidden">{t.from === 'you' ? 'You' : 'Assistant'}: </span>{t.text}
            {t.guide && <button className="link" onClick={() => begin(t.guide!)}>Start this guide again</button>}
            {!!t.bytes && <button className="link" onClick={onLog}>Sent {t.bytes} {t.bytes === 1 ? 'byte' : 'bytes'}. See the log</button>}
          </div>
        ))}
        {waiting && <p className="bubble assistant thinking">Thinking…</p>}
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

/** crypto.randomUUID needs HTTPS, which a phone testing over the local network does not have. */
function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 15) | 64;
  b[8] = (b[8]! & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
