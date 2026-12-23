import type { ControllerFactory, LcdController, LineMap } from './controller.js';
import { Hd44780 } from './hd44780/hd44780.js';
import { Registry } from './registry.js';

/** One LCD module you can buy. Plain data: adding a model needs no new code. */
export interface LcdModel {
  id: string;
  name: string;
  /** Id of a registered controller chip. */
  controller: string;
  cols: number;
  /**
   * How the glass is wired: for each visible row, the runs of display memory
   * it shows, left to right. Most rows are a single run.
   */
  rows: { start: number; length: number }[][];
  /** The function-set byte that suits this module on an 8-bit bus. */
  functionSet: number;
  note: string;
}

export const controllers = new Registry<ControllerFactory>('controller');
export const models = new Registry<LcdModel>('LCD model');

export function lineMapOf(model: LcdModel): LineMap {
  return model.rows.map((runs) => runs.flatMap(({ start, length }) => Array.from({ length }, (_, i) => start + i)));
}

export function addModel(model: LcdModel): void {
  controllers.get(model.controller);
  const map = lineMapOf(model);
  if (map.some((row) => row.length !== model.cols)) throw new Error(`${model.id}: every row must have ${model.cols} cells`);
  const all = map.flat();
  if (new Set(all).size !== all.length) throw new Error(`${model.id}: two cells share a memory address`);
  models.register(model.id, model);
}

export function createLcd(modelId: string): LcdController {
  const model = models.get(modelId);
  return controllers.get(model.controller)(lineMapOf(model));
}

controllers.register('hd44780', (lineMap) => new Hd44780(lineMap));

const run = (length: number, ...starts: number[]) => starts.map((start) => [{ start, length }]);
const TWO_LINES = 0x38;

const BUILT_IN: LcdModel[] = [
  { id: '16x2', name: '16 × 2', cols: 16, rows: run(16, 0x00, 0x40), functionSet: TWO_LINES, controller: 'hd44780',
    note: 'The usual starter-kit display. Line 2 starts at 0x40, not 0x10.' },
  { id: '20x4', name: '20 × 4', cols: 20, rows: run(20, 0x00, 0x40, 0x14, 0x54), functionSet: TWO_LINES, controller: 'hd44780',
    note: 'Row 3 is the rest of line 1, so text overflowing row 1 appears on row 3.' },
  { id: '16x4', name: '16 × 4', cols: 16, rows: run(16, 0x00, 0x40, 0x10, 0x50), functionSet: TWO_LINES, controller: 'hd44780',
    note: 'Like 20 × 4, but row 3 starts at 0x10.' },
  { id: '16x1', name: '16 × 1 (split)', cols: 16, rows: [[{ start: 0x00, length: 8 }, { start: 0x40, length: 8 }]],
    functionSet: TWO_LINES, controller: 'hd44780',
    note: 'One row on the glass, two lines inside. Character 9 lives at 0x40.' },
  { id: '8x2', name: '8 × 2', cols: 8, rows: run(8, 0x00, 0x40), functionSet: TWO_LINES, controller: 'hd44780',
    note: 'Small, but the memory behind each line is still 40 characters.' },
  { id: '20x2', name: '20 × 2', cols: 20, rows: run(20, 0x00, 0x40), functionSet: TWO_LINES, controller: 'hd44780',
    note: 'A wider 16 × 2 with the same addresses.' },
  { id: '40x2', name: '40 × 2', cols: 40, rows: run(40, 0x00, 0x40), functionSet: TWO_LINES, controller: 'hd44780',
    note: 'Shows the whole display memory at once, so nothing is hidden off screen.' },
];
BUILT_IN.forEach(addModel);
