import { charCode, type LcdDriver, type LcdView } from '@lcd/core';
import type { Simulator } from './simulator';

/**
 * Using the glass directly: click a character to go there, then type. Every
 * action is sent as the real instruction, so the pins and the log show it.
 */
export interface Spot { row: number; col: number }

export function cursorSpot(view: LcdView): Spot | null {
  if (view.registers.target !== 'DDRAM') return null;
  for (const [row, cells] of view.rows.entries()) {
    const col = cells.findIndex((c) => c.address === view.registers.addressCounter);
    if (col >= 0) return { row, col };
  }
  return null;
}

const viewOf = (sim: Simulator) => sim.lcdForReading().view();
const goTo = (lcd: LcdDriver, view: LcdView, { row, col }: Spot) => void lcd.instruction(0x80 | view.rows[row]![col]!.address);

/** A display that is off, or has no second line yet, gets what it needs first. Text already there is kept. */
function wake(sim: Simulator, lcd: LcdDriver): void {
  const { registers: r } = viewOf(sim);
  if (!r.displayOn) lcd.display(true, true, r.blinkOn);
  const dark = viewOf(sim).rows.flat().some((c) => c.code === null);
  if (dark) lcd.instruction(0x28 | (r.busWidth === 8 ? 0x10 : 0));
}

export function point(sim: Simulator, spot: Spot): void {
  sim.act((lcd) => { wake(sim, lcd); goTo(lcd, viewOf(sim), spot); });
}

export function type(sim: Simulator, text: string): void {
  sim.act((lcd) => {
    wake(sim, lcd);
    for (const char of text) {
      const before = viewOf(sim);
      const spot = cursorSpot(before);
      if (!spot && before.registers.target === 'CGRAM') goTo(lcd, before, { row: 0, col: 0 });
      lcd.send(true, charCode(char));
      // The chip would carry on into memory you cannot see, so go to the next line.
      const { increment, autoShift } = before.registers;
      if (spot && increment && !autoShift && spot.col === before.rows[spot.row]!.length - 1) {
        goTo(lcd, viewOf(sim), { row: (spot.row + 1) % before.rows.length, col: 0 });
      }
    }
  });
}

/** Returns false when the key means nothing here, so the browser can have it. */
export function press(sim: Simulator, key: string): boolean {
  const view = viewOf(sim);
  const { row, col } = cursorSpot(view) ?? { row: 0, col: 0 };
  const rows = view.rows.length;
  const cols = view.rows[0]!.length;
  const flat = (by: number): Spot => {
    const n = (row * cols + col + by + rows * cols) % (rows * cols);
    return { row: Math.floor(n / cols), col: n % cols };
  };
  const moves: Record<string, () => Spot> = {
    ArrowLeft: () => flat(-1), ArrowRight: () => flat(1),
    ArrowUp: () => ({ row: (row + rows - 1) % rows, col }), ArrowDown: () => ({ row: (row + 1) % rows, col }),
    Home: () => ({ row, col: 0 }), End: () => ({ row, col: cols - 1 }), Enter: () => ({ row: (row + 1) % rows, col: 0 }),
  };
  if (moves[key]) { point(sim, moves[key]()); return true; }
  if (key !== 'Backspace' && key !== 'Delete') return false;
  if (key === 'Backspace' && row === 0 && col === 0) return true;
  const spot = key === 'Backspace' ? flat(-1) : { row, col };
  sim.act((lcd) => { wake(sim, lcd); goTo(lcd, view, spot); lcd.send(true, 0x20); goTo(lcd, viewOf(sim), spot); });
  return true;
}
