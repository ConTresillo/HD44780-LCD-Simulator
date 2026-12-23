/**
 * The contract every LCD controller chip implements. The UI, the assistant and
 * the MCP server only know this file, never a concrete chip.
 */

/** Row -> DDRAM address of every visible cell in that row. */
export type LineMap = number[][];

export interface BusPins {
  data: number;
  rs: boolean;
  rw: boolean;
}

export type TraceKind = 'instruction' | 'data' | 'nibble' | 'read' | 'invalid';

/** What one falling edge of E did, in terms a learner can read. */
export interface Trace {
  kind: TraceKind;
  rs: boolean;
  rw: boolean;
  /** The full byte, or just the nibble while the first half of a 4-bit write is pending. */
  byte: number;
  title: string;
  detail: string;
  /** Registers that changed, e.g. "Address counter: 0x00 -> 0x01". */
  changes: string[];
  /** Typical execution time on the real chip, in microseconds. */
  micros: number;
}

export interface Cell {
  /** null means the cell is not driven (line 2 in 1-line mode, or display off). */
  code: number | null;
  address: number;
  cursor: boolean;
  blink: boolean;
}

export interface LcdView {
  rows: Cell[][];
  /** Eight 5x8 user characters, each row a 5-bit number. */
  customGlyphs: number[][];
  registers: Registers;
}

export interface Registers {
  addressCounter: number;
  target: 'DDRAM' | 'CGRAM';
  displayOn: boolean;
  cursorOn: boolean;
  blinkOn: boolean;
  increment: boolean;
  autoShift: boolean;
  shift: number;
  busWidth: 4 | 8;
  lines: 1 | 2;
  tallFont: boolean;
  /** Upper half waiting for its lower half in 4-bit mode. */
  pendingNibble: number | null;
}

/** Plain JSON, so it can cross a network or be stored for undo. */
export interface Snapshot {
  registers: Registers;
  ddram: number[];
  cgram: number[];
}

export interface BitField {
  label: string;
  /** Set when the bit is a choice rather than a fixed part of the opcode. */
  meaning?: string;
}

export interface Decoded {
  id: string;
  name: string;
  summary: string;
  /** D7 first. */
  bits: BitField[];
}

export interface LcdController {
  /** Latch the pins, as a falling edge of E does. */
  pulse(pins: BusPins): Trace;
  /** Send a whole byte: one pulse in 8-bit mode, two in 4-bit mode. */
  write(rs: boolean, byte: number): Trace;
  /** Say what a pulse would do, without doing it. */
  preview(pins: BusPins): Decoded;
  /** Say what a whole byte means, however many wires the bus has. */
  explain(rs: boolean, byte: number): Decoded;
  view(): LcdView;
  ddramByte(address: number): number;
  snapshot(): Snapshot;
  restore(snapshot: Snapshot): void;
  reset(): void;
}

export type ControllerFactory = (lineMap: LineMap) => LcdController;
