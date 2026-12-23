import type { Registers } from './controller.js';

/**
 * Every one-press command in the app, in one place. The control keys, their
 * hover explanations and their on/off lights all come from this list. What a
 * byte means comes from the instruction table in core, so nothing is written twice.
 */
export interface Command {
  id: string;
  /** What to call it in a sentence. */
  name: string;
  label(r: Registers): string;
  /** The byte a press sends. Toggles work it out from the current registers. */
  byte(r: Registers): number;
  /** Set for toggles: is it on now? */
  on?(r: Registers): boolean;
  times?: number;
  /** Makes sense to do several times in a row. */
  repeats?: true;
}
export interface CommandGroup { title: string; columns: 2 | 3; commands: Command[] }

type Change = Partial<Registers>;
const display = (r: Registers, c: Change) => { const n = { ...r, ...c }; return 0x08 | (n.displayOn ? 4 : 0) | (n.cursorOn ? 2 : 0) | (n.blinkOn ? 1 : 0); };
const entry = (r: Registers, c: Change) => { const n = { ...r, ...c }; return 0x04 | (n.increment ? 2 : 0) | (n.autoShift ? 1 : 0); };
const setup = (r: Registers, c: Change) => { const n = { ...r, ...c }; return 0x20 | (n.busWidth === 8 ? 16 : 0) | (n.lines === 2 ? 8 : 0) | (n.tallFont && n.lines === 1 ? 4 : 0); };
const send = (id: string, name: string, label: string, byte: number, times = 1): Command => ({ id, name, label: () => label, byte: () => byte, times });

export const COMMAND_GROUPS: CommandGroup[] = [
  { title: 'Display', columns: 3, commands: [
    { id: 'display', name: 'Display', label: () => 'Display', on: (r) => r.displayOn, byte: (r) => display(r, { displayOn: !r.displayOn }) },
    { id: 'cursor', name: 'Cursor', label: () => 'Cursor', on: (r) => r.cursorOn, byte: (r) => display(r, { cursorOn: !r.cursorOn }) },
    { id: 'blink', name: 'Blink', label: () => 'Blink', on: (r) => r.blinkOn, byte: (r) => display(r, { blinkOn: !r.blinkOn }) },
  ] },
  { title: 'Move', columns: 3, commands: [
    { ...send('cursor-left', 'cursor left', '← Cursor', 0x10), repeats: true }, { ...send('cursor-right', 'cursor right', 'Cursor →', 0x14), repeats: true }, send('home', 'Home', 'Home', 0x02),
    { ...send('scroll-left', 'scroll left', '« Scroll', 0x18), repeats: true }, { ...send('scroll-right', 'scroll right', 'Scroll »', 0x1c), repeats: true },
    send('clear', 'Clear', 'Clear', 0x01),
  ] },
  { title: 'Setup', columns: 3, commands: [
    { id: 'direction', name: 'typing direction', label: (r) => (r.increment ? 'Type →' : 'Type ←'), on: (r) => r.increment, byte: (r) => entry(r, { increment: !r.increment }) },
    { id: 'auto-scroll', name: 'Auto-scroll', label: () => 'Auto-scroll', on: (r) => r.autoShift, byte: (r) => entry(r, { autoShift: !r.autoShift }) },
    { id: 'lines', name: 'number of lines', label: (r) => (r.lines === 2 ? '2 lines' : '1 line'), on: (r) => r.lines === 2, byte: (r) => setup(r, { lines: r.lines === 2 ? 1 : 2 }) },
    { id: 'bus-width', name: 'bus width', label: (r) => `${r.busWidth}-bit bus`, on: (r) => r.busWidth === 8, byte: (r) => setup(r, { busWidth: r.busWidth === 8 ? 4 : 8 }) },
    // The tall font only exists with one line, so turning it on also picks one line.
    { id: 'font', name: 'font', label: (r) => (r.tallFont ? '5×10 font' : '5×8 font'), on: (r) => r.tallFont, byte: (r) => setup(r, r.tallFont ? { tallFont: false } : { tallFont: true, lines: 1 }) },
  ] },
];

/** Makes sure a chip in an unknown state ends up in 8-bit mode. */
export const INIT: Command = send('init', '3x 0x30', '3x 0x30', 0x30, 3);
