import type { LcdView, Trace } from './controller.js';
import { shows, type Guide } from './guide.js';

export interface Lesson extends Guide { about: string; minutes: number }

const sentInstruction = (byte: number) => (_: LcdView, t?: Trace) => t?.kind === 'instruction' && t.byte === byte;
const sentData = (byte: number) => (_: LcdView, t?: Trace) => t?.kind === 'data' && t.byte === byte;

/** Lessons are data. To add one, add an entry. */
export const LESSONS: Lesson[] = [
  {
    id: 'tour', title: 'Take the tour', about: 'What everything on this page is for', minutes: 1,
    setup: (lcd) => { lcd.begin(); lcd.display(true, true, false); },
    steps: [
      { title: 'Write on the screen', body: 'This is the display. You can click any spot on it and type.', type: 'Hi', done: (v, t) => t?.kind === 'data' && shows(v, 'Hi'),
        why: 'Each letter went to the display as one byte, a number from 0 to 255.' },
      { title: 'Every byte is explained', body: 'This panel says what a byte means, bit by bit. Point at any key on the page and it explains that one instead.', look: 'explain' },
      { title: 'These are the pins', body: 'A real display is controlled by wires that are on (1) or off (0). These eight carry the byte. You can switch them one at a time.', look: 'bus' },
      { title: 'EN means "now"', body: 'The display only looks at the wires when EN pulses. This is the key you will press most.', look: 'pulse' },
      { title: 'Shortcuts for common commands', body: 'Each of these keys sets the pins and pulses for you.', use: ['scroll-right'],
        why: 'The text moved one place. The pins still show the byte that did it: 0x1C.' },
      { title: 'Nothing is hidden', body: 'Every byte that reaches the display is listed here. Click one to put it back on the pins.', look: 'logs' },
    ],
  },
  {
    id: 'first-letter', title: 'Put your first letter on the screen', about: 'What RS, EN and the data pins do', minutes: 3,
    steps: [
      { title: 'Tell the chip it has two lines',
        body: 'The LCD has power but does not know what glass it is driving. The instruction 0x38 tells it: 8 wires, two lines.',
        pins: { data: 0x38, rs: false }, done: (v) => v.registers.lines === 2,
        why: 'RS at 0 means "this byte is an instruction". Nothing happens until EN falls from 1 to 0: that is when the chip reads the other pins.' },
      { title: 'Switch the display on',
        body: 'The instruction 0x0E turns on the display and an underline cursor. Watch the explanation panel change as you set each bit.',
        pins: { data: 0x0e, rs: false }, done: (v) => v.registers.displayOn && v.registers.cursorOn,
        why: 'D2 turned the display on and D1 turned on the underline cursor. The highest 1 in the byte decides which instruction it is; the bits below it are its options.' },
      { title: 'Send the letter H',
        body: 'The letter H is number 0x48. RS at 1 tells the chip that this byte is a character.',
        pins: { data: 0x48, rs: true }, done: sentData(0x48),
        why: 'With RS at 1 the same pins carry a character. The chip looked up 0x48 in its built-in font and moved the cursor along by itself.' },
      { title: 'Add an i',
        body: 'You do not have to work out the bits every time. The screen takes typing too, and sends the same bytes for you.',
        type: 'i', done: sentData(0x69),
        why: 'That is the whole idea: RS says what kind of byte it is, D7 to D0 hold the byte, and EN says "now".' },
    ],
  },
  {
    id: 'move-around', title: 'Move the cursor to line 2', about: 'Why line 2 starts at address 0x40', minutes: 2,
    setup: (lcd) => { lcd.begin(); lcd.display(true, true, false); lcd.print('Hello'); },
    steps: [
      { title: 'Jump to line 2',
        body: 'Every spot on the screen has an address. Line 1 starts at 0x00 and line 2 at 0x40. "Go to address" is D7 plus the address: 0x80 + 0x40 = 0xC0.',
        pins: { data: 0xc0, rs: false }, done: (v) => v.registers.addressCounter === 0x40 && v.registers.target === 'DDRAM',
        why: 'The chip keeps 40 characters per line, even though this glass shows 16. Line 2 starts at 0x40 on every size of display.' },
      { title: 'Write there', body: 'The cursor is waiting on line 2.', type: 'there', done: (v, t) => t?.kind === 'data' && shows(v, 'there'),
        why: 'The first letter went to address 0x40, and the cursor stepped along by itself after each one.' },
      { title: 'Clear everything', body: 'The clear instruction is just 0x01. RS has to go back to 0 first, or you would print a custom character instead.',
        pins: { data: 0x01, rs: false }, done: sentInstruction(0x01),
        why: 'Clear writes a space to every address, which is slow: about 1.5 ms on a real chip, against 0.04 ms for most instructions. Real code has to wait for it.' },
    ],
  },
  {
    id: 'scroll', title: 'Scroll a long message', about: 'The screen is a window onto memory', minutes: 2,
    setup: (lcd) => { lcd.begin(); lcd.print('This text is longer than the glass'); },
    steps: [
      { title: 'Move the window', body: 'The end of this message is in memory but off the glass. The instruction 0x18 shifts the display left by one.',
        pins: { data: 0x18, rs: false }, done: (v) => v.registers.shift > 0,
        why: 'No characters were rewritten. The window moved one place along the 40 stored characters.' },
      { title: 'Keep going', body: 'The pins are still set, so keep pulsing until it has moved 5 places.', pins: { data: 0x18, rs: false }, done: (v) => v.registers.shift >= 5,
        why: 'The pins keep their values, so repeating an instruction only takes another pulse of EN. Both lines always scroll together.' },
      { title: 'Go back', body: 'The instruction 0x02 is return home.', pins: { data: 0x02, rs: false }, done: sentInstruction(0x02),
        why: 'Home resets the cursor and the scrolling, and keeps your text. Clear would have erased it.' },
    ],
  },
  {
    id: 'custom', title: 'Draw your own character', about: 'The 8 slots in character memory', minutes: 3,
    setup: (lcd) => lcd.begin(),
    steps: [
      { title: 'Draw something in slot 0', body: 'Open character 0, click the pixels to draw, then press Latch to hardware.',
        use: ['character-0', 'editor'], done: (v) => v.customGlyphs[0]!.some(Boolean),
        why: 'Saving sent 0x40 to point at character memory, then 8 bytes, one for each row of pixels. You can see them in the system log.' },
      { title: 'Print it', body: 'Your drawing is now character number 0x00.',
        pins: { data: 0x00, rs: true }, done: (_, t) => t?.kind === 'data' && t.byte < 8,
        why: 'The screen stores only the number 0. Change the drawing later and every copy on the screen changes with it.' },
    ],
  },
  {
    id: 'four-bit', title: 'Use only four data wires', about: 'What most Arduino projects do', minutes: 3,
    setup: (lcd) => lcd.begin(),
    steps: [
      { title: 'Switch to 4-bit mode', body: 'This is function set again, but with D4 at 0: the byte 0x28.', pins: { data: 0x28, rs: false }, done: (v) => v.registers.busWidth === 4,
        why: 'D3 to D0 are now ignored. On a real board you would leave them unconnected and save four wires.' },
      { title: 'Send the first half of A', body: 'A is 0x41. Its upper half, 4, goes first.',
        pins: { data: 0x40, rs: true }, done: (v) => v.registers.pendingNibble === 4,
        why: 'Nothing appeared, because the chip is holding the 4 and waiting for the rest.' },
      { title: 'Send the second half', body: 'Now the lower half, 1, goes on the same four pins.',
        pins: { data: 0x10, rs: true }, done: (_, t) => t?.kind === 'data' && t.byte === 0x41,
        why: 'Two pulses, one byte. If a real display shows garbage in 4-bit mode, it has usually lost track of which half comes next.' },
    ],
  },
];
