import { memo, useMemo, useRef, useState, type PointerEvent } from 'react';
import { glyphFor, LESSONS, readScreen } from '@lcd/core';
import { hex } from '../format';
import { useGuide, useSimulator } from '../state/app-state';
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
  const { sim, model, view } = useSimulator();
  const { registers: r, rows } = view;
  const [hover, setHover] = useState<Spot | null>(null);
  const [typing, setTyping] = useState(false);
  const typed = useRef('');
  const { completed, start } = useGuide();

  let lit = '';
  let blink = '';
  rows.forEach((row, y) => row.forEach((cell, x) => {
    const at = [x * CELL_W, y * CELL_H] as const;
    if (cell.code !== null) lit += dots(glyphFor(cell.code, view.customGlyphs), ...at);
    if (cell.cursor) lit += dots(UNDERLINE, ...at);
    if (cell.blink) blink += dots(FULL, ...at);
  }));
  const width = model.cols * CELL_W - 12;
  const height = rows.length * CELL_H - 16;
  const cursor = cursorSpot(view);
  const words = r.displayOn ? readScreen(sim.lcdForReading()).map((t, i) => `Line ${i + 1}: ${t.trim() || 'empty'}`).join('. ') : 'Display is off';

  const spotAt = (e: PointerEvent<HTMLElement>): Spot => {
    const box = e.currentTarget.getBoundingClientRect();
    const place = (at: number, size: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor((at / size) * count)));
    return { row: place(e.clientY - box.top, box.height, rows.length), col: place(e.clientX - box.left, box.width, model.cols) };
  };
  const leave = () => { setHover(null); sim.hint(null); };
  const box = ({ row, col }: Spot, className: string) =>
    <rect className={className} x={col * CELL_W - 5} y={row * CELL_H - 7} width={5 * DOT + 8.6} height={8 * DOT + 12.6} rx="5" />;

  return (
    <div className="lcd" style={{ '--cols': model.cols, '--ratio': width / height }} data-on={r.displayOn}>
      <div className="board">
        <PinHeader />
        <div className="bezel" data-typing={typing || undefined}>
        <div className="glass">
          <div className="screen" data-guide="screen">
            <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={words}>
              <Unlit rows={rows.length} cols={model.cols} />
              <path d={lit} className="dots-on" />
              {blink && <path d={blink} className="dots-on blink" />}
              {typing && cursor && box(cursor, 'spot here')}
              {hover && box(hover, 'spot')}
            </svg>
            {/* A real text box over the glass, so phones open their keyboard. */}
            <input aria-label="LCD screen. Type to write, arrow keys to move." autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
              onPointerMove={(e) => {
                if (e.pointerType !== 'mouse') return;
                const spot = spotAt(e);
                if (spot.row === hover?.row && spot.col === hover.col) return;
                setHover(spot);
                sim.hint(0x80 | rows[spot.row]![spot.col]!.address);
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
      <p className="lcd-tip">
        {hover ? `Line ${hover.row + 1}, column ${hover.col + 1} is address ${hex(rows[hover.row]![hover.col]!.address)}. Click to go there.`
          : typing ? 'Type to write. Enter for the next line, Backspace to erase, arrows to move.'
            : 'Click anywhere on the screen, then type.'}
        {!completed.includes(LESSONS[0]!.id) && !hover && !typing && <> <button className="link" onClick={() => start(LESSONS[0]!.id)}>New here? Take the tour</button></>}
      </p>
    </div>
  );
}

const HEADER = ['VSS', 'VDD', 'VO', 'RS', 'RW', 'E', 'D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'A', 'K'];
const POWERED = new Set(['VDD', 'VO', 'A']);

/** The 16 holes along the top of a real module. A second way to flip the pins, for the mouse: the big ones below do the same. */
function PinHeader() {
  const { sim, pins } = useSimulator();
  const level = (name: string) => (name === 'RS' ? pins.rs : name === 'RW' ? pins.rw : name[0] === 'D' ? ((pins.data >> Number(name[1])) & 1) === 1 : POWERED.has(name));
  const flip = (name: string) => {
    if (name === 'RS') sim.setPins({ rs: !pins.rs });
    else if (name === 'RW') sim.setPins({ rw: !pins.rw });
    else if (name === 'E') sim.pulse();
    else if (name[0] === 'D') sim.setPins({ data: pins.data ^ (1 << Number(name[1])) });
  };
  return (
    <div className="pin-header" aria-hidden="true">
      {HEADER.map((name) => (
        <button key={name} tabIndex={-1} disabled={/^(V|A|K)/.test(name)} data-high={level(name) || undefined} onClick={() => flip(name)} title={name === 'E' ? 'Pulse E' : undefined}>
          <i /><span>{name}</span>
        </button>
      ))}
    </div>
  );
}
