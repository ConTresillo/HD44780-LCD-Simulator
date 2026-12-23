import type { BitField } from '../controller.js';
import { moveCounter, shiftWindow, validAddress, type State } from './state.js';

/**
 * The instruction set as data. To add or change an instruction, edit this
 * table: decoding, execution, explanations and the bit panel all read from it.
 */
export interface Instruction {
  id: string;
  name: string;
  /** For tight spots. */
  short: string;
  /** (byte & mask) === match selects this instruction. */
  mask: number;
  match: number;
  micros: number;
  summary(byte: number): string;
  /** D7 first. */
  bits(byte: number): BitField[];
  execute(byte: number, s: State): void;
}

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, '0')}`;
const on = (byte: number, bit: number) => ((byte >> bit) & 1) === 1;
const fixed = (pattern: string): BitField[] => [...pattern].map((label) => ({ label }));
const flag = (byte: number, bit: number, label: string, yes: string, no: string): BitField =>
  ({ label, meaning: on(byte, bit) ? yes : no });
const ignored: BitField = { label: 'x', meaning: 'Ignored by the chip' };
const addressBits = (count: number, what: string): BitField[] =>
  Array.from({ length: count }, (_, i) => ({ label: `A${count - 1 - i}`, meaning: `${what} address bit ${count - 1 - i}` }));

export const INSTRUCTIONS: readonly Instruction[] = [
  {
    id: 'clear', name: 'Clear display', short: 'Clear', mask: 0xff, match: 0x01, micros: 1520,
    summary: () => 'Fills the display memory with spaces and sends the cursor to the top left.',
    bits: () => fixed('00000001'),
    execute: (_, s) => {
      s.ddram.fill(0x20);
      Object.assign(s.r, { addressCounter: 0, target: 'DDRAM', shift: 0, increment: true });
    },
  },
  {
    id: 'home', name: 'Return home', short: 'Home', mask: 0xfe, match: 0x02, micros: 1520,
    summary: () => 'Sends the cursor to the top left and undoes any scrolling. The text stays.',
    bits: () => [...fixed('0000001'), ignored],
    execute: (_, s) => void Object.assign(s.r, { addressCounter: 0, target: 'DDRAM', shift: 0 }),
  },
  {
    id: 'entry-mode', name: 'Entry mode set', short: 'Entry mode', mask: 0xfc, match: 0x04, micros: 37,
    summary: (b) => `After each character the cursor moves ${on(b, 1) ? 'right' : 'left'}${on(b, 0) ? ' and the whole display scrolls with it' : ''}.`,
    bits: (b) => [...fixed('000001'),
      flag(b, 1, 'I/D', 'Cursor moves right', 'Cursor moves left'),
      flag(b, 0, 'S', 'Display scrolls too', 'Display stays still')],
    execute: (b, s) => void Object.assign(s.r, { increment: on(b, 1), autoShift: on(b, 0) }),
  },
  {
    id: 'display-control', name: 'Display control', short: 'Display', mask: 0xf8, match: 0x08, micros: 37,
    summary: (b) => `Display ${on(b, 2) ? 'on' : 'off'}, cursor ${on(b, 1) ? 'on' : 'off'}, blink ${on(b, 0) ? 'on' : 'off'}. Text in memory is kept.`,
    bits: (b) => [...fixed('00001'),
      flag(b, 2, 'D', 'Display on', 'Display off'),
      flag(b, 1, 'C', 'Underline cursor on', 'Underline cursor off'),
      flag(b, 0, 'B', 'Blinking block on', 'Blinking block off')],
    execute: (b, s) => void Object.assign(s.r, { displayOn: on(b, 2), cursorOn: on(b, 1), blinkOn: on(b, 0) }),
  },
  {
    id: 'shift', name: 'Cursor or display shift', short: 'Shift', mask: 0xf0, match: 0x10, micros: 37,
    summary: (b) => `Moves the ${on(b, 3) ? 'whole display' : 'cursor'} one place ${on(b, 2) ? 'right' : 'left'}. Memory does not change.`,
    bits: (b) => [...fixed('0001'),
      flag(b, 3, 'S/C', 'Move the display', 'Move the cursor'),
      flag(b, 2, 'R/L', 'To the right', 'To the left'), ignored, ignored],
    execute: (b, s) => {
      s.r.target === 'CGRAM' && !on(b, 3) && (s.r.addressCounter = validAddress(s.r.addressCounter, s.r.lines));
      s.r.target = 'DDRAM';
      const right = on(b, 2);
      // Moving the picture right means the window onto memory moves left.
      if (on(b, 3)) shiftWindow(s, right ? -1 : 1);
      else moveCounter(s, right ? 1 : -1);
    },
  },
  {
    id: 'function-set', name: 'Function set', short: 'Function set', mask: 0xe0, match: 0x20, micros: 37,
    summary: (b) => `Use ${on(b, 4) ? 8 : 4} data wires, ${on(b, 3) ? 'two lines' : 'one line'}, and the ${on(b, 2) ? '5x10' : '5x8'} font.`,
    bits: (b) => [...fixed('001'),
      flag(b, 4, 'DL', '8-bit bus (D7-D0)', '4-bit bus (D7-D4 only)'),
      flag(b, 3, 'N', 'Two lines', 'One line'),
      flag(b, 2, 'F', '5x10 font (one line only)', '5x8 font'), ignored, ignored],
    execute: (b, s) => {
      const lines = on(b, 3) ? 2 : 1;
      Object.assign(s.r, { busWidth: on(b, 4) ? 8 : 4, lines, tallFont: on(b, 2) && lines === 1, pendingNibble: null });
      s.r.shift %= lines === 2 ? 40 : 80;
      if (s.r.target === 'DDRAM') s.r.addressCounter = validAddress(s.r.addressCounter, lines);
    },
  },
  {
    id: 'cgram-address', name: 'Set CGRAM address', short: 'CGRAM', mask: 0xc0, match: 0x40, micros: 37,
    summary: (b) => `Next data goes to character memory: custom character ${(b & 0x3f) >> 3}, pixel row ${b & 7}.`,
    bits: () => [...fixed('01'), ...addressBits(6, 'Character memory')],
    execute: (b, s) => void Object.assign(s.r, { addressCounter: b & 0x3f, target: 'CGRAM' }),
  },
  {
    id: 'ddram-address', name: 'Set DDRAM address', short: 'DDRAM', mask: 0x80, match: 0x80, micros: 37,
    summary: (b) => `Moves the cursor to display address ${hex(b & 0x7f)}.`,
    bits: () => [...fixed('1'), ...addressBits(7, 'Display memory')],
    execute: (b, s) => void Object.assign(s.r, { addressCounter: validAddress(b & 0x7f, s.r.lines), target: 'DDRAM' }),
  },
];

export const findInstruction = (byte: number): Instruction | undefined =>
  INSTRUCTIONS.find((i) => (byte & i.mask) === i.match);
