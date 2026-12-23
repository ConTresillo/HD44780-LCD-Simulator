import { useEffect, useMemo, useRef, useState } from 'react';
import { charLabel, glyphFor, SCRIPT_COMMANDS } from '@lcd/core';
import { Hinted } from '../components/Hinted';
import { hex } from '../format';
import { useSimulator } from '../state/app-state';

const VIEWS = { 'System log': Log, Memory, Script };
type View = keyof typeof VIEWS;

export function LogDrawer({ open, onToggle }: { open: boolean; onToggle(): void }) {
  const [view, setView] = useState<View>('System log');
  const { history } = useSimulator();
  const Current = VIEWS[view];
  return (
    <section className="drawer" data-guide="logs" data-open={open || undefined} aria-label="Logs, memory and scripts">
      <button className="drawer-toggle" aria-expanded={open} onClick={onToggle}>{open ? '▼ Hide logs' : '▲ Show logs'}</button>
      <div className="drawer-head">
        {(Object.keys(VIEWS) as View[]).map((v) => <button key={v} aria-pressed={open && v === view} onClick={() => { setView(v); if (!open) onToggle(); }}>{v}</button>)}
        {history[0] && <p className="last-log">Last: {hex(history[0].byte)} {history[0].title}</p>}
      </div>
      <div className="drawer-body"><Current /></div>
    </section>
  );
}

const TAGS = { instruction: 'COMMAND', data: 'DATA', nibble: 'NIBBLE', read: 'READ' } as Record<string, string>;

function Log() {
  const { sim, history } = useSimulator();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [history]);
  return (
    <div className="log" ref={box}>
      {history.length === 0 && <p>Waiting for events. Every pulse of EN is recorded here.</p>}
      <ol>
        {[...history].reverse().map((t) => (
          <li key={t.id} data-kind={t.kind}>
            <Hinted byte={t.byte} rs={t.rs} title="Put this byte back on the pins" onClick={() => sim.setPins({ data: t.byte, rs: t.rs, rw: t.rw })}>
            <time>{new Date(t.at).toISOString().slice(11, 23)}</time>
            <b>[{TAGS[t.kind] ?? 'ERROR'}]</b>
            <span><code>{hex(t.byte)}</code> {t.title}. {t.detail}</span>
            </Hinted>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Memory() {
  const { sim, view: { registers: r, rows } } = useSimulator();
  const shown = new Set(rows.flat().filter((c) => c.code !== null).map((c) => c.address));
  const lines = r.lines === 2 ? [[0x00, 40], [0x40, 40]] as const : [[0x00, 80]] as const;
  return (
    <div className="memory">
      <p>Everything the chip is storing. Bright cells are on the glass; the rest is off screen until you shift. Click a cell to move the cursor there.</p>
      {lines.map(([start, length], n) => (
        <section key={start}>
          <h3 className="label">Line {n + 1}, from {hex(start)}</h3>
          <div className="cells">
            {Array.from({ length }, (_, i) => start + i).map((address) => {
              const code = sim.ddramByte(address);
              return (
                <Hinted key={address} byte={0x80 | address} data-shown={shown.has(address) || undefined} aria-current={(r.target === 'DDRAM' && address === r.addressCounter) || undefined}
                  title={`${hex(address)} holds ${charLabel(code)} (${hex(code)})`} aria-label={`Address ${hex(address)}, ${charLabel(code)}`}
                  onClick={() => sim.act((lcd) => void lcd.instruction(0x80 | address))}>
                  {code < 16 ? `#${code & 7}` : code > 0x20 && code < 0x7e ? String.fromCharCode(code) : code === 0x20 ? '' : hex(code).slice(2)}
                </Hinted>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

const row = (n: number) => `data(${n})`;
const character = (...rows: number[]) => rows.map(row).join(' ');
/** Digits roll upwards inside one custom character, a pixel row at a time. */
const odometer = () => {
  const digits = [0, 1, 2, 3, 4, 5].map((d) => glyphFor(0x30 + d, []));
  const frames = digits.slice(0, -1).flatMap((digit, d) => digit.map((_, step) =>
    `CGRadrs(0) ${character(...[...digit, ...digits[d + 1]!].slice(step, step + 8))} delay(60)`));
  return ['begin()', 'DDRadrs(7)', 'data(0)', ...frames, `CGRadrs(0) ${character(...digits.at(-1)!)}`].join('\n');
};

const EXAMPLES: Record<string, string> = {
  'Scrolling message': 'begin()\nputstr("The screen is a window onto memory")\ndelay(600)\nrepeat(18) {\n  sdl(1)\n  delay(220)\n}\nhome()',
  'Custom characters': ['// Arrows, OK, two padlocks and a half', 'begin()', 'CGRadrs(0)',
    character(0, 4, 2, 31, 2, 4, 0, 0), character(0, 4, 8, 31, 8, 4, 0, 0), character(4, 14, 21, 4, 4, 0, 0, 0), character(0, 0, 0, 4, 4, 21, 14, 4),
    character(8, 20, 20, 8, 5, 6, 5, 5), character(14, 17, 17, 31, 27, 27, 31, 0), character(14, 16, 16, 31, 27, 27, 31, 0), character(17, 18, 23, 9, 19, 4, 7, 0),
    'DDRadrs(0)', character(0, 1, 2, 3, 4, 5, 6, 7)].join('\n'),
  Odometer: odometer(),
  'Progress bar': 'begin()\nputstr("Loading")\nDDRadrs(0x40)\nrepeat(16) {\n  data(0xFF)\n  delay(120)\n}\nDDRadrs(0x00)\nputstr("Ready. ")',
};

function Script() {
  const { sim, busy } = useSimulator();
  const [source, setSource] = useState(EXAMPLES['Scrolling message']!);
  const [error, setError] = useState('');
  const help = useMemo(() => Object.entries(SCRIPT_COMMANDS), []);
  const run = async () => {
    setError('');
    try { await sim.script(source); } catch (e) { setError((e as Error).message); }
  };
  return (
    <div className="script">
      <div className="script-edit">
        <div className="row">
          {Object.keys(EXAMPLES).map((name) => <button key={name} className="chip" onClick={() => { setSource(EXAMPLES[name]!); setError(''); }}>{name}</button>)}
          {busy ? <button className="key danger run" onClick={() => sim.stop()}>Stop</button> : <button className="key live run" onClick={() => void run()}>Run</button>}
        </div>
        <textarea rows={7} spellCheck={false} autoCapitalize="off" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Script" />
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <dl className="commands">
        {help.map(([name, c]) => <div key={name}><dt><code>{name}({c.args.map((a) => (a === 'string' ? '"text"' : 'n')).join(', ')})</code></dt><dd>{c.help}</dd></div>)}
        <div><dt><code>delay(n)</code></dt><dd>Wait n milliseconds</dd></div>
        <div><dt><code>{'repeat(n) { … }'}</code></dt><dd>Do something n times</dd></div>
      </dl>
    </div>
  );
}
