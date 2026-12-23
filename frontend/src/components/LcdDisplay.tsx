import { memo, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { glyphFor, LESSONS, readScreen } from '@lcd/core';
import { hex } from '../format';
import { useGuide, useSimulator } from '../state/app-state';
import { showTab } from '../state/ui';
import { useStrobe } from './strobe';
import { cursorSpot, point, press, type, type Spot } from '../state/screen';

const DOT = 10;
const SIZE = 8.6;
const CELL_W = 5 * DOT + 12;
const CELL_H = 8 * DOT + 16;

/** One path for many dots keeps even a 40 x 2 display to a few elements. */
export function dots(glyph: readonly number[], x = 0, y = 0): string {
  let path = '';
  glyph.forEach((bits, row) => {
    for (let col = 0; col < 5; col++) if ((bits >> (4 - col)) & 1) path += `M${x + col * DOT} ${y + row * DOT}h${SIZE}v${SIZE}h-${SIZE}z`;
  });
  return path;
}

const FULL = Array(8).fill(31) as number[];
const UNDERLINE = [0, 0, 0, 0, 0, 0, 0, 31];

const Unlit = memo(function Unlit({ rows, cols }: { rows: number; cols: number }) {
  const path = useMemo(() => {
    let all = '';
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) all += dots(FULL, c * CELL_W, r * CELL_H);
    return all;
  }, [rows, cols]);
  return <path d={path} className="dots-off" />;
});

export function LcdDisplay() {
  const { sim, model, view } = useSimulator('model', 'view');
  const { registers: r, rows } = view;
  const [hover, setHover] = useState<Spot | null>(null);
  const [typing, setTyping] = useState(false);
  const typed = useRef('');

  // Only the chip changing is a reason to work the dots out again.
  const [lit, blink] = useMemo(() => {
  let lit = '';
  let blink = '';
  rows.forEach((row, y) => row.forEach((cell, x) => {
    const at = [x * CELL_W, y * CELL_H] as const;
    if (cell.code !== null) lit += dots(glyphFor(cell.code, view.customGlyphs), ...at);
    if (cell.cursor) lit += dots(UNDERLINE, ...at);
    if (cell.blink) blink += dots(FULL, ...at);
  }));
  return [lit, blink];
  }, [view, rows]);
  const width = model.cols * CELL_W - 12;
  const height = rows.length * CELL_H - 16;
  const cursor = cursorSpot(view);
  const bezel = useRef<HTMLDivElement>(null);
  const cursorAt = cursor ? cursor.col / model.cols : null;
  // A 40 column display is wider than a phone: keep the cursor in sight, and fade the side with more to see.
  useEffect(() => {
    const el = bezel.current!;
    const wide = el.scrollWidth - el.clientWidth;
    if (wide > 1 && cursorAt !== null) {
      const x = cursorAt * el.scrollWidth;
      if (x < el.scrollLeft + 24 || x > el.scrollLeft + el.clientWidth - 48) el.scrollLeft = x - el.clientWidth / 2;
    }
    const mark = () => { el.dataset.more = String(el.scrollWidth - el.clientWidth - el.scrollLeft > 8); };
    mark();
    const watch = new ResizeObserver(mark);
    watch.observe(el);
    el.addEventListener('scroll', mark, { passive: true });
    return () => { watch.disconnect(); el.removeEventListener('scroll', mark); };
  }, [cursorAt, model]);
  const words = r.displayOn ? readScreen(sim.lcdForReading()).map((t, i) => `Line ${i + 1}: ${t.trim() || 'empty'}`).join('. ') : 'Display is off';

  const spotAt = (e: PointerEvent<HTMLElement>): Spot => {
    const box = e.currentTarget.getBoundingClientRect();
    const place = (at: number, size: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor((at / size) * count)));
    return { row: place(e.clientY - box.top, box.height, rows.length), col: place(e.clientX - box.left, box.width, model.cols) };
  };
  const leave = () => { setHover(null); sim.hintSoon(null); };
  /** Drawn over the glass, not in it, so moving it does not redraw the dots. */
  const box = ({ row, col }: Spot, className: string) =>
    <i className={className} style={{ left: `${((col * CELL_W - 5) / width) * 100}%`, top: `${((row * CELL_H - 7) / height) * 100}%`, width: `${((5 * DOT + 8.6) / width) * 100}%`, height: `${((8 * DOT + 12.6) / height) * 100}%` }} />;

  return (
    <div className="lcd" style={{ '--cols': model.cols, '--ratio': width / height }} data-on={r.displayOn}>
      <div className="board">
        <PinHeader />
        <div className="bezel" ref={bezel} data-typing={typing || undefined}>
        <div className="glass">
          <div className="screen" data-guide="screen">
            <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={words}>
              <Unlit rows={rows.length} cols={model.cols} />
              <path d={lit} className="dots-shadow" />
              <path d={lit} className="dots-on" />
              {blink && <path d={blink} className="dots-on blink" />}
            </svg>
            {typing && cursor && box(cursor, 'spot here')}
            {hover && box(hover, 'spot')}
            {/* A real text box over the glass, so phones open their keyboard. */}
            <input aria-label="LCD screen. Type to write, arrow keys to move." autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
              onPointerMove={(e) => {
                if (e.pointerType !== 'mouse') return;
                const spot = spotAt(e);
                if (spot.row === hover?.row && spot.col === hover.col) return;
                setHover(spot);
                sim.hintSoon(0x80 | rows[spot.row]![spot.col]!.address);
              }}
              onPointerLeave={leave}
              onClick={(e) => { const spot = spotAt(e as unknown as PointerEvent<HTMLElement>); leave(); e.currentTarget.value = typed.current = ''; point(sim, spot); }}
              onFocus={() => setTyping(true)}
              onBlur={(e) => { setTyping(false); e.currentTarget.value = typed.current = ''; }}
              onKeyDown={(e) => {
                if (e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return;
                if (e.key === 'Escape') return e.currentTarget.blur();
                if (e.key === 'Unidentified' || (e.key === 'Backspace' && e.currentTarget.value)) return;
                if (press(sim, e.key)) { e.preventDefault(); e.currentTarget.value = typed.current = ''; }
              }}
              onInput={(e) => {
                // Phone keyboards rewrite the word being typed, so send only the difference.
                const next = e.currentTarget.value;
                let same = 0;
                while (same < next.length && next[same] === typed.current[same]) same++;
                for (let n = typed.current.length; n > same; n--) press(sim, 'Backspace');
                if (next.length > same) type(sim, next.slice(same));
                typed.current = next;
              }} />
          </div>
        </div>
        </div>
      </div>
      <Tip hover={hover && { ...hover, address: rows[hover.row]![hover.col]!.address }} typing={typing} />
    </div>
  );
}

function Tip({ hover, typing }: { hover: (Spot & { address: number }) | null; typing: boolean }) {
  const { busy } = useSimulator('busy');
  const news = useNews();
  const { completed, start } = useGuide();
  return (
    <p className="lcd-tip" role="status" aria-live={busy ? 'off' : 'polite'}>
      {news && !hover ? <><b data-done={news.done || undefined}>{news.text}</b> <button className="link narrow-only" onClick={() => showTab('decode')}>Explain</button></>
        : hover ? `Line ${hover.row + 1}, column ${hover.col + 1} is address ${hex(hover.address)}. Click to go there.`
        : typing ? 'Type to write. Enter: next line. Arrows: move.'
          : `${matchMedia('(hover: hover)').matches ? 'Click' : 'Tap'} the screen, then type.`}
      {!completed.includes(LESSONS[0]!.id) && !hover && !typing && !news && <> <button className="link" onClick={() => start(LESSONS[0]!.id)}>New here? Take the tour</button></>}
    </p>
  );
}

/** One line about the latest byte or pins, beside the glass so it is in view whatever tab is open. Quiet again after a while. */
function useNews(): { text: string; done: boolean } | null {
  const { pins, history, shown, busy } = useSimulator('pins', 'history', 'shown', 'busy');
  const latest = history[0]?.id;
  const [seen, setSeen] = useState({ pins, latest });
  const [news, setNews] = useState<'sent' | 'pins' | null>(null);
  if (seen.pins !== pins || seen.latest !== latest) {
    setNews(seen.latest !== latest ? (latest === undefined ? null : 'sent') : 'pins');
    setSeen({ pins, latest });
  }
  useEffect(() => {
    if (news !== 'sent' || busy) return;
    const timer = setTimeout(() => setNews(null), 4000);
    return () => clearTimeout(timer);
  }, [news, latest, busy]);
  if (shown.hint) return { text: `Would send ${hex(shown.pins.data)}: ${shown.decoded.name}`, done: false };
  if (news === 'sent' && history[0]) return { text: `✓ Sent ${hex(history[0].byte)}: ${history[0].title}`, done: true };
  return news === 'pins' ? { text: `Pulse EN will send ${hex(pins.data)}: ${shown.decoded.name}`, done: false } : null;
}

const HEADER = ['VSS', 'VDD', 'VO', 'RS', 'RW', 'EN', 'D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'A', 'K'];
const POWERED = new Set(['VDD', 'VO', 'A']);

/** The 16 holes along the top of a real module. A second way to flip the pins, for the mouse: the big ones below do the same. */
/** The chip's own EN pin. Same line as the EN key and the Pulse button. */
function EnablePin() {
  const { sim, enable: _, ...strobe } = useStrobe();
  return <button tabIndex={-1} title="Pulse EN" onClick={() => sim.pulse()}><i className="strobe" {...strobe} /><span>EN</span></button>;
}

function PinHeader() {
  const { sim, pins } = useSimulator('pins');
  const level = (name: string) => (name === 'RS' ? pins.rs : name === 'RW' ? pins.rw : name[0] === 'D' ? ((pins.data >> Number(name[1])) & 1) === 1 : false);
  const flip = (name: string) => {
    if (name === 'RS') sim.setPins({ rs: !pins.rs });
    else if (name === 'RW') sim.setPins({ rw: !pins.rw });
    else if (name[0] === 'D') sim.setPins({ data: pins.data ^ (1 << Number(name[1])) });
  };
  return (
    <div className="pin-header" aria-hidden="true">
      {HEADER.map((name) => name === 'EN' ? <EnablePin key={name} /> : (
        <button key={name} tabIndex={-1} disabled={/^(V|A|K)/.test(name)} data-power={POWERED.has(name) || undefined} data-high={level(name) || undefined} onClick={() => flip(name)}>
          <i /><span>{name}</span>
        </button>
      ))}
    </div>
  );
}
