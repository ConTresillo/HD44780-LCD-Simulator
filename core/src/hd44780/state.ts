import type { Registers } from '../controller.js';

export interface State {
  r: Registers;
  /** Indexed by real DDRAM address. 0x28-0x3F do not exist on the chip in 2-line mode. */
  ddram: Uint8Array;
  cgram: Uint8Array;
}

export const DDRAM_SPAN = 0x68;
export const CGRAM_SIZE = 64;
export const LINE_LENGTH = 40;
export const LINE_TWO = 0x40;
const ONE_LINE_LENGTH = 80;

/** Values the chip's internal reset circuit leaves behind at power-on. */
export function powerOn(): State {
  return {
    r: {
      addressCounter: 0, target: 'DDRAM', displayOn: false, cursorOn: false, blinkOn: false,
      increment: true, autoShift: false, shift: 0, busWidth: 8, lines: 1, tallFont: false, pendingNibble: null,
    },
    ddram: new Uint8Array(DDRAM_SPAN).fill(0x20),
    cgram: new Uint8Array(CGRAM_SIZE),
  };
}

const mod = (n: number, size: number) => ((n % size) + size) % size;

/** Length of the ring the display window slides along. */
export const shiftSpan = (lines: 1 | 2) => (lines === 1 ? ONE_LINE_LENGTH : LINE_LENGTH);

/** Snap an address the chip does not have to the next one it does. */
export function validAddress(address: number, lines: 1 | 2): number {
  if (lines === 1) return address < ONE_LINE_LENGTH ? address : 0;
  if (address >= DDRAM_SPAN) return 0;
  return address >= LINE_LENGTH && address < LINE_TWO ? LINE_TWO : address;
}

/** In 2-line mode the two 40-byte lines form one ring: 0x27 -> 0x40 and 0x67 -> 0x00. */
export function stepAddress(address: number, by: 1 | -1, lines: 1 | 2): number {
  if (lines === 1) return mod(address + by, ONE_LINE_LENGTH);
  const index = address >= LINE_TWO ? address - LINE_TWO + LINE_LENGTH : address;
  const next = mod(index + by, LINE_LENGTH * 2);
  return next >= LINE_LENGTH ? next - LINE_LENGTH + LINE_TWO : next;
}

export function moveCounter(s: State, by: 1 | -1): void {
  s.r.addressCounter = s.r.target === 'CGRAM'
    ? mod(s.r.addressCounter + by, CGRAM_SIZE)
    : stepAddress(s.r.addressCounter, by, s.r.lines);
}

export function shiftWindow(s: State, by: 1 | -1): void {
  s.r.shift = mod(s.r.shift + by, shiftSpan(s.r.lines));
}

/** Which address a glass cell shows once the window has shifted, or null if it is not driven. */
export function shownAddress(home: number, s: State): number | null {
  if (s.r.lines === 1) return home >= LINE_TWO ? null : mod(home + s.r.shift, ONE_LINE_LENGTH);
  const line = home >= LINE_TWO ? LINE_TWO : 0;
  return line + mod(home - line + s.r.shift, LINE_LENGTH);
}
