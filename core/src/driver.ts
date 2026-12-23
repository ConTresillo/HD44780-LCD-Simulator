import type { LcdController, Trace } from './controller.js';
import { charCode } from './charset.js';
import { lineMapOf, type LcdModel } from './catalog.js';

/** One byte on the wire. Everything a driver does comes down to a list of these. */
export interface Write {
  rs: boolean;
  byte: number;
}

/**
 * Friendly operations, like an Arduino LCD library. Everything goes through
 * controller.write, so each call can be shown to a learner byte by byte.
 */
export class LcdDriver {
  constructor(
    private readonly lcd: LcdController,
    private readonly model: LcdModel,
    private readonly onWrite: (write: Write, trace: Trace) => void = () => {},
  ) {}

  send(rs: boolean, byte: number): Trace {
    const trace = this.lcd.write(rs, byte);
    this.onWrite({ rs, byte }, trace);
    return trace;
  }

  instruction(byte: number): Trace {
    return this.send(false, byte);
  }

  begin(): void {
    const eightBit = this.lcd.view().registers.busWidth === 8;
    this.instruction(eightBit ? this.model.functionSet : this.model.functionSet & ~0x10);
    this.instruction(0x0c);
    this.instruction(0x01);
    this.instruction(0x06);
  }

  clear(): void { this.instruction(0x01); }
  home(): void { this.instruction(0x02); }

  moveTo(row: number, col: number): void {
    const address = lineMapOf(this.model)[row]?.[col];
    if (address === undefined) throw new RangeError(`This display has ${this.model.rows.length} rows and ${this.model.cols} columns`);
    this.instruction(0x80 | address);
  }

  print(text: string): void {
    for (const char of text) this.send(true, charCode(char));
  }

  display(on: boolean, cursor: boolean, blink: boolean): void {
    this.instruction(0x08 | (on ? 4 : 0) | (cursor ? 2 : 0) | (blink ? 1 : 0));
  }

  shift(what: 'cursor' | 'display', direction: 'left' | 'right', times = 1): void {
    const byte = 0x10 | (what === 'display' ? 8 : 0) | (direction === 'right' ? 4 : 0);
    for (let i = 0; i < times; i++) this.instruction(byte);
  }

  /** Stores the glyph, then puts the cursor back where it was. */
  defineCharacter(slot: number, rows: number[]): void {
    const { target, addressCounter, increment, autoShift } = this.lcd.view().registers;
    if (!increment) this.instruction(0x06);
    this.instruction(0x40 | ((slot & 7) << 3));
    for (let i = 0; i < 8; i++) this.send(true, (rows[i] ?? 0) & 31);
    if (!increment) this.instruction(0x04 | (autoShift ? 1 : 0));
    this.instruction((target === 'DDRAM' ? 0x80 : 0x40) | addressCounter);
  }
}

/** The display as text, for screen readers, tools and tests. */
export function readScreen(lcd: Pick<LcdController, 'view'>): string[] {
  return lcd.view().rows.map((row) => row.map(({ code }) => {
    if (code === null) return ' ';
    if (code < 16) return String.fromCodePoint(0x2460 + (code & 7));
    return code === 0xff ? '█' : code === 0xdf ? '°' : code === 0x7e ? '→' : code === 0x7f ? '←' : code === 0x5c ? '¥'
      : code < 0x7e ? String.fromCharCode(code) : '□';
  }).join(''));
}
