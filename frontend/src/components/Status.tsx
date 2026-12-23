import { hex } from '../format';
import { useSimulator } from '../state/app-state';
import { cursorSpot } from '../state/screen';

/** Everything the chip currently holds, in words. */
export function Status() {
  const { view } = useSimulator('view');
  const { registers: r, rows } = view;
  const spot = cursorSpot(view);
  const range = (row: typeof rows[number]) => `${hex(row[0]!.address)} – ${hex(row.at(-1)!.address)}`;
  const items: [string, string][] = [
    ['Cursor', !r.cursorOn && !r.blinkOn ? 'hidden' : [r.cursorOn && 'line', r.blinkOn && 'blinking'].filter(Boolean).join(', ')],
    ['Position', r.target === 'CGRAM' ? `character ${r.addressCounter >> 3}, row ${r.addressCounter & 7}` : spot ? `line ${spot.row + 1}, col ${spot.col + 1}` : 'off screen'],
    [r.target, hex(r.addressCounter)],
    ['Line 1', range(rows[0]!)],
    ['Line 2', r.lines === 2 && rows[1] ? range(rows[1]) : 'not in use'],
  ];
  return <dl className="card lcd-state" data-guide="status">{items.map(([k, v]) => <div key={k} data-key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}
