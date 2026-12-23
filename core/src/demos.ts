import { glyphFor } from './charset.js';

/** Ready-made scripts. To add one, add an entry: it gets a button and a place in the script box. */
export interface Demo { id: string; name: string; script: string }

const character = (...rows: number[]) => rows.map((n) => `data(${n})`).join(' ');

/** Digits roll upwards inside one custom character, a pixel row at a time. */
const odometer = () => {
  const digits = [0, 1, 2, 3, 4, 5].map((d) => glyphFor(0x30 + d, []));
  const frames = digits.slice(0, -1).flatMap((digit, d) => digit.map((_, step) =>
    `CGRadrs(0) ${character(...[...digit, ...digits[d + 1]!].slice(step, step + 8))} delay(60)`));
  return ['begin()', 'DDRadrs(7)', 'data(0)', ...frames, `CGRadrs(0) ${character(...digits.at(-1)!)}`].join('\n');
};

export const DEMOS: Demo[] = [
  { id: 'scroll', name: 'Scrolling text', script: 'begin()\nputstr("The screen is a window onto memory")\ndelay(600)\nrepeat(18) {\n  sdl(1)\n  delay(220)\n}\nhome()' },
  { id: 'characters', name: 'Custom characters', script: ['// Arrows, OK, two padlocks and a half', 'begin()', 'CGRadrs(0)',
    character(0, 4, 2, 31, 2, 4, 0, 0), character(0, 4, 8, 31, 8, 4, 0, 0), character(4, 14, 21, 4, 4, 0, 0, 0), character(0, 0, 0, 4, 4, 21, 14, 4),
    character(8, 20, 20, 8, 5, 6, 5, 5), character(14, 17, 17, 31, 27, 27, 31, 0), character(14, 16, 16, 31, 27, 27, 31, 0), character(17, 18, 23, 9, 19, 4, 7, 0),
    'DDRadrs(0)', character(0, 1, 2, 3, 4, 5, 6, 7)].join('\n') },
  { id: 'odometer', name: 'Odometer', script: odometer() },
  { id: 'progress', name: 'Progress bar', script: 'begin()\nputstr("Loading")\nDDRadrs(0x40)\nrepeat(16) {\n  data(0xFF)\n  delay(120)\n}\nDDRadrs(0x00)\nputstr("Ready. ")' },
];
