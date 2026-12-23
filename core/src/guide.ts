import type { BusPins, LcdView, Trace } from './controller.js';
import type { LcdDriver } from './driver.js';
import { COMMAND_GROUPS, INIT } from './commands.js';
import { charCode } from './charset.js';

/**
 * Focus-mode guides. A step says what to achieve; which control to press next is
 * worked out from the live pins, so a guide survives wrong clicks and works the
 * same whether we wrote it or the assistant did.
 */

const PARTS = {
  screen: 'the LCD screen', status: 'the status panel', explain: 'the explanation panel', bus: 'the data bus', values: 'the hex, decimal and character boxes',
  pulse: 'Pulse EN', RS: 'RS', RW: 'RW', EN: 'EN',
  D7: 'D7', D6: 'D6', D5: 'D5', D4: 'D4', D3: 'D3', D2: 'D2', D1: 'D1', D0: 'D0',
  text: 'the text box', address: 'the address box', demos: 'the demos',
  start: 'the Start key', reset: 'the Reset key', characters: 'the custom characters', ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`character-${i}`, `custom character ${i}`])), editor: 'the pixel editor', logs: 'the system log',
} as const;

/** Everything a guide can point at. The page marks each with data-guide="id". */
export const CONTROLS: Record<string, string> = {
  ...PARTS,
  ...Object.fromEntries([...COMMAND_GROUPS.flatMap((g) => g.commands), INIT].map((c) => [c.id, `the ${c.name} key`])),
};

export interface GuideStep {
  title: string;
  body: string;
  /** Exactly what the pins must be, then pulse. */
  pins?: { data: number; rs: boolean };
  /** A whole byte to send. In 4-bit mode this becomes two pulses. */
  send?: { byte: number; rs: boolean };
  /** Something to press or use. With several, the last one on the page now is used. */
  use?: string[];
  /** Text to type on the screen itself. */
  type?: string;
  /** Only something to look at: the learner presses Next. */
  look?: string;
  /** True once the learner has done it. `trace` is the latest byte sent since the step began. */
  done?(view: LcdView, trace: Trace | undefined): boolean;
  /** Shown when it works: why it worked. */
  why?: string;
}

export interface Guide {
  id: string;
  title: string;
  setup?: (lcd: LcdDriver) => void;
  steps: GuideStep[];
}

/** Plain JSON, so the assistant can write one and send it over the network. */
export type PlanAction =
  | { do: 'send'; rs: 0 | 1; byte: number }
  | { do: 'type'; text: string }
  | { do: 'press'; control: string }
  | { do: 'look'; control: string };
export interface GuidePlan { title: string; steps: (PlanAction & { say: string; why?: string })[] }

const sent = (rs: boolean, byte: number) => (_: LcdView, t?: Trace) => !!t && t.rs === rs && t.byte === byte && (t.kind === 'data' || t.kind === 'instruction');

export function shows(view: LcdView, text: string): boolean {
  const codes = [...text].map(charCode);
  // Long text wraps, so read the rows as one run.
  const cells = view.rows.flat();
  return cells.some((_, i) => codes.every((c, n) => cells[i + n]?.code === c));
}

export function guideFromPlan(plan: GuidePlan): Guide {
  return {
    id: 'assistant', title: plan.title,
    steps: plan.steps.map((s): GuideStep => {
      const base = { title: s.say, body: '', ...(s.why ? { why: s.why } : {}) };
      switch (s.do) {
        case 'send': return { ...base, send: { byte: s.byte, rs: s.rs === 1 }, done: sent(s.rs === 1, s.byte) };
        case 'type': return { ...base, type: s.text, done: (v, t) => t?.kind === 'data' && shows(v, s.text) };
        case 'press': return { ...base, use: [s.control] };
        case 'look': return { ...base, look: s.control };
      }
    }),
  };
}

export interface NextMove {
  /** Control ids, best last. */
  targets: string[];
  say: string;
  /** Pins after this one move, when the move is a pin. */
  pins?: BusPins;
}

const BITS = [7, 6, 5, 4, 3, 2, 1, 0];

/** The single next thing to do for this step, given how things are right now. */
export function nextMove(step: GuideStep, pins: BusPins, view: LcdView): NextMove {
  if (step.look) return { targets: [step.look], say: '' };
  if (step.type !== undefined) return { targets: ['screen'], say: `Click the screen and type ${step.type}` };
  const { busWidth, pendingNibble } = view.registers;
  let goal = step.pins;
  if (step.send) {
    const { byte, rs } = step.send;
    goal = { rs, data: busWidth === 8 ? byte : pendingNibble === null ? byte & 0xf0 : (byte << 4) & 0xf0 };
  }
  if (!goal) return { targets: step.use ?? ['screen'], say: step.use ? `Press ${CONTROLS[step.use[0]!]}${step.use.length > 1 ? ' to begin' : ''}` : '' };
  if (pins.rw) return { targets: ['RW'], say: 'Click RW to make it 0, so you are writing', pins: { ...pins, rw: false } };
  if (pins.rs !== goal.rs) return { targets: ['RS'], say: goal.rs ? 'Click RS to make it 1: this is a character' : 'Click RS to make it 0: this is an instruction', pins: { ...pins, rs: goal.rs } };
  const wrong = BITS.filter((b) => (busWidth === 8 || b > 3) && ((pins.data ^ goal.data) >> b) & 1);
  if (wrong.length > 0) {
    const bit = wrong[0]!;
    const left = wrong.length > 1 ? `. ${wrong.length} pins to go` : '';
    return { targets: [`D${bit}`], say: `Click D${bit} to make it ${(goal.data >> bit) & 1}${left}`, pins: { ...pins, data: pins.data ^ (1 << bit) } };
  }
  return { targets: ['pulse'], say: 'Press Pulse EN, so the chip reads the pins' };
}
