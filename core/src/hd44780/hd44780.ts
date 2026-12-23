import type {
  BusPins, Cell, Decoded, LcdController, LcdView, LineMap, Registers, Snapshot, Trace,
} from '../controller.js';
import { charLabel } from '../charset.js';
import { findInstruction } from './instructions.js';
import { CGRAM_SIZE, DDRAM_SPAN, moveCounter, powerOn, shiftWindow, shownAddress, type State } from './state.js';

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, '0')}`;
const DATA_MICROS = 41;

const REGISTER_LABELS: Record<keyof Registers, string> = {
  addressCounter: 'Address counter', target: 'Writing to', displayOn: 'Display', cursorOn: 'Cursor',
  blinkOn: 'Blink', increment: 'Cursor moves right', autoShift: 'Auto scroll', shift: 'Scroll offset',
  busWidth: 'Bus width', lines: 'Lines', tallFont: '5x10 font', pendingNibble: 'Waiting nibble',
};

const show = (key: keyof Registers, value: Registers[keyof Registers]): string => {
  if (value === null) return 'none';
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  return key === 'addressCounter' ? hex(value as number) : String(value);
};

function diff(before: Registers, after: Registers): string[] {
  return (Object.keys(REGISTER_LABELS) as (keyof Registers)[])
    .filter((k) => before[k] !== after[k])
    .map((k) => `${REGISTER_LABELS[k]}: ${show(k, before[k])} → ${show(k, after[k])}`);
}

const plain = (id: string, name: string, summary: string): Decoded =>
  ({ id, name, summary, bits: Array.from({ length: 8 }, (_, i) => ({ label: `D${7 - i}` })) });

export class Hd44780 implements LcdController {
  private s: State = powerOn();

  constructor(private readonly lineMap: LineMap) {}

  pulse({ data, rs, rw }: BusPins): Trace {
    const { r } = this.s;
    if (r.busWidth === 8) return rw ? this.read(rs) : this.execute(rs, data & 0xff);

    // 4-bit mode: only D7-D4 are wired, and each byte takes two pulses.
    const nibble = (data >> 4) & 0x0f;
    if (r.pendingNibble === null) {
      r.pendingNibble = nibble;
      return {
        kind: 'nibble', rs, rw, byte: nibble, title: 'Upper half received', micros: 1, changes: [],
        detail: `The chip is holding ${hex(nibble)}. Put the lower half on D7-D4 and pulse E again.`,
      };
    }
    const byte = (r.pendingNibble << 4) | nibble;
    r.pendingNibble = null;
    return rw ? this.read(rs) : this.execute(rs, byte);
  }

  write(rs: boolean, byte: number): Trace {
    this.s.r.pendingNibble = null;
    if (this.s.r.busWidth === 4) this.pulse({ data: byte & 0xf0, rs, rw: false });
    return this.pulse({ data: this.s.r.busWidth === 4 ? (byte << 4) & 0xf0 : byte, rs, rw: false });
  }

  preview({ data, rs, rw }: BusPins): Decoded {
    const { r } = this.s;
    let byte = data & 0xff;
    if (r.busWidth === 4) {
      if (r.pendingNibble === null) {
        return plain('nibble', 'Upper half of a byte', '4-bit mode sends each byte in two pulses. This one carries the upper half.');
      }
      byte = (r.pendingNibble << 4) | (byte >> 4);
    }
    if (rw) {
      return rs
        ? plain('read-data', 'Read data', `Reads the byte at ${r.target} address ${hex(r.addressCounter)}.`)
        : plain('read-status', 'Read busy flag and address', 'Asks the chip whether it is busy and where the cursor is.');
    }
    return this.explain(rs, byte);
  }

  explain(rs: boolean, byte: number): Decoded {
    const { r } = this.s;
    if (rs) {
      return r.target === 'DDRAM'
        ? plain('write-data', `Write ${charLabel(byte)}`, `Puts ${charLabel(byte)} (${hex(byte)}) at display address ${hex(r.addressCounter)}.`)
        : plain('write-data', 'Write pixel row', `Sets row ${r.addressCounter & 7} of custom character ${r.addressCounter >> 3} to ${(byte & 31).toString(2).padStart(5, '0')}.`);
    }
    const found = findInstruction(byte);
    return found
      ? { id: found.id, name: found.name, summary: found.summary(byte), bits: found.bits(byte) }
      : plain('invalid', 'No instruction', '0x00 does nothing. Set at least one data bit.');
  }

  view(): LcdView {
    const { r } = this.s;
    const rows = this.lineMap.map((line) => line.map((home): Cell => {
      const address = shownAddress(home, this.s);
      const lit = address !== null && r.displayOn;
      const here = lit && r.target === 'DDRAM' && address === r.addressCounter;
      return {
        address: address ?? home,
        code: lit ? this.s.ddram[address]! : null,
        cursor: here && r.cursorOn,
        blink: here && r.blinkOn,
      };
    }));
    const customGlyphs = Array.from({ length: 8 }, (_, i) => [...this.s.cgram.slice(i * 8, i * 8 + 8)].map((b) => b & 31));
    return { rows, customGlyphs, registers: { ...r } };
  }

  ddramByte(address: number): number {
    return this.s.ddram[address] ?? 0x20;
  }

  snapshot(): Snapshot {
    return { registers: { ...this.s.r }, ddram: [...this.s.ddram], cgram: [...this.s.cgram] };
  }

  restore({ registers, ddram, cgram }: Snapshot): void {
    if (ddram.length !== DDRAM_SPAN || cgram.length !== CGRAM_SIZE) throw new Error('Snapshot does not fit an HD44780');
    this.s = { r: { ...registers }, ddram: Uint8Array.from(ddram), cgram: Uint8Array.from(cgram) };
  }

  reset(): void {
    this.s = powerOn();
  }

  private execute(rs: boolean, byte: number): Trace {
    const before = { ...this.s.r };
    // Decode against the current state first; executing changes it.
    const base = { rs, rw: false, byte };
    if (rs) {
      const where = `${before.target} ${hex(before.addressCounter)}`;
      this.store(byte);
      return {
        ...base, kind: 'data', micros: DATA_MICROS,
        title: before.target === 'DDRAM' ? `Wrote ${charLabel(byte)}` : 'Wrote a pixel row',
        detail: `RS was 1, so ${hex(byte)} was stored as data at ${where}.`,
        changes: diff(before, this.s.r),
      };
    }
    const found = findInstruction(byte);
    if (!found) {
      return { ...base, kind: 'invalid', title: 'Nothing happened', detail: '0x00 is not an instruction.', changes: [], micros: 0 };
    }
    found.execute(byte, this.s);
    return { ...base, kind: 'instruction', title: found.name, detail: found.summary(byte), changes: diff(before, this.s.r), micros: found.micros };
  }

  private store(byte: number): void {
    const { r } = this.s;
    const direction = r.increment ? 1 : -1;
    if (r.target === 'CGRAM') {
      this.s.cgram[r.addressCounter] = byte;
    } else {
      this.s.ddram[r.addressCounter] = byte;
      if (r.autoShift) shiftWindow(this.s, direction);
    }
    moveCounter(this.s, direction);
  }

  private read(rs: boolean): Trace {
    const before = { ...this.s.r };
    if (!rs) {
      return {
        kind: 'read', rs, rw: true, byte: before.addressCounter, micros: 0, changes: [], title: 'Read status',
        detail: `Busy flag 0 (ready), address counter ${hex(before.addressCounter)}.`,
      };
    }
    const memory = before.target === 'DDRAM' ? this.s.ddram : this.s.cgram;
    const byte = memory[before.addressCounter] ?? 0;
    moveCounter(this.s, before.increment ? 1 : -1);
    return {
      kind: 'read', rs, rw: true, byte, micros: DATA_MICROS, title: `Read ${hex(byte)}`,
      detail: `${before.target} ${hex(before.addressCounter)} holds ${hex(byte)}.`, changes: diff(before, this.s.r),
    };
  }
}
