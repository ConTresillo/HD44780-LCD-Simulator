import { describe, expect, it } from 'vitest';
import { CONTROLS, COMMAND_GROUPS, createLcd, guideFromPlan, LcdDriver, LESSONS, models, nextMove, shows, type BusPins, type GuideStep, type Trace } from '../src/index.js';

/** Does exactly what the guide says, one move at a time, as a learner would. */
function follow(steps: GuideStep[], setup?: (d: LcdDriver) => void) {
  const lcd = createLcd('16x2');
  let latest: Trace | undefined;
  const driver = new LcdDriver(lcd, models.get('16x2'), (_, t) => { latest = t; });
  setup?.(driver);
  let pins: BusPins = { data: 0xff, rs: true, rw: true };
  for (const step of steps) {
    latest = undefined;
    const done = () => (step.done ? step.done(lcd.view(), latest) : true);
    for (let i = 0; i < 80 && !(i > 0 && done()); i++) {
      const move = nextMove(step, pins, lcd.view());
      for (const t of move.targets) expect(CONTROLS).toHaveProperty(t);
      if (move.pins) pins = move.pins;
      else if (move.targets[0] === 'pulse') latest = lcd.pulse(pins) ?? latest;
      else if (step.type) driver.print(step.type);
      else if (step.use?.includes('editor')) driver.defineCharacter(0, [1, 2, 3, 4, 5, 6, 7, 8]);
    }
    expect(done(), step.title).toBe(true);
  }
  return lcd;
}

describe('guides', () => {
  it.each(LESSONS.map((l) => [l.id, l] as const))('%s can be finished by doing what it says', (_, l) => { follow(l.steps, l.setup); });

  it('turns a plan from the assistant into steps, in 8-bit and 4-bit mode', () => {
    const plan = guideFromPlan({ title: 'Hi', steps: [
      { do: 'send', rs: 0, byte: 0x28, say: 'Four wires' }, { do: 'send', rs: 0, byte: 0x0c, say: 'On' },
      { do: 'send', rs: 1, byte: 0x48, say: 'H' }, { do: 'type', text: 'i', say: 'i' }, { do: 'press', control: 'home', say: 'Home' }, { do: 'look', control: 'logs', say: 'Log' },
    ] });
    expect(shows(follow(plan.steps).view(), 'Hi')).toBe(true);
  });

  it('has a name for every key on the page', () => {
    for (const { id } of COMMAND_GROUPS.flatMap((g) => g.commands)) expect(CONTROLS).toHaveProperty(id);
  });
});
