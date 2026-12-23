import { describe, expect, it } from 'vitest';
import { COMMAND_GROUPS, createLcd, DEMOS, LcdDriver, models, parseScript, runScript, SCRIPT_COMMANDS } from '../src/index.js';

const command = (id: string) => COMMAND_GROUPS.flatMap((g) => g.commands).find((c) => c.id === id)!;

describe('commands', () => {
  it('has every DjLCDSIM script function', () => {
    for (const name of ['instr', 'data', 'mcl', 'mcr', 'sdl', 'sdr', 'DDRadrs', 'CGRadrs', 'putstr']) expect(SCRIPT_COMMANDS).toHaveProperty(name);
  });
  it('every toggle flips its own light, both ways', () => {
    for (const c of COMMAND_GROUPS.flatMap((g) => g.commands).filter((x) => x.on)) {
      const lcd = createLcd('16x2');
      const was = c.on!(lcd.view().registers);
      lcd.write(false, c.byte(lcd.view().registers));
      expect(c.on!(lcd.view().registers), c.id).toBe(!was);
      lcd.write(false, c.byte(lcd.view().registers));
      expect(c.on!(lcd.view().registers), c.id).toBe(was);
    }
  });
  it('the tall font drops to one line, because two lines cannot have it', () => {
    const lcd = createLcd('16x2');
    lcd.write(false, 0x38);
    lcd.write(false, command('font').byte(lcd.view().registers));
    expect(lcd.view().registers).toMatchObject({ lines: 1, tallFont: true });
  });
});

describe('demos', () => {
  it.each(DEMOS.map((d) => [d.name, d.script]))('%s runs to the end', async (_, script) => {
    parseScript(script);
    const lcd = createLcd('16x2');
    await runScript(script.replace(/delay\(\d+\)/g, ''), new LcdDriver(lcd, models.get('16x2')));
    expect(lcd.view().registers.displayOn).toBe(true);
  });
});
