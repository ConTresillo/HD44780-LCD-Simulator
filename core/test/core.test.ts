import { describe, expect, it } from 'vitest';
import {
  addModel, createLcd, findInstruction, glyphFor, INSTRUCTIONS, LcdDriver, models, readScreen, runScript, parseScript,
} from '../src/index.js';

const setup = (id = '16x2') => {
  const lcd = createLcd(id);
  const driver = new LcdDriver(lcd, models.get(id));
  driver.begin();
  return { lcd, driver, screen: () => readScreen(lcd).map((r) => r.trimEnd()), ac: () => lcd.view().registers.addressCounter };
};

describe('power-on', () => {
  it('starts dark, 8-bit, one line, like the real reset circuit', () => {
    const { registers, rows } = createLcd('16x2').view();
    expect(registers).toMatchObject({ displayOn: false, busWidth: 8, lines: 1, increment: true, addressCounter: 0 });
    expect(rows.flat().every((c) => c.code === null)).toBe(true);
  });
  it('keeps text written while the display is off', () => {
    const lcd = createLcd('16x2');
    lcd.write(true, 0x48);
    expect(readScreen(lcd)[0]!.trim()).toBe('');
    lcd.write(false, 0x0c);
    expect(readScreen(lcd)[0]![0]).toBe('H');
  });
});

describe('instruction table', () => {
  it('decodes every non-zero byte to exactly one instruction with 8 bits', () => {
    expect(findInstruction(0)).toBeUndefined();
    for (let b = 1; b < 256; b++) {
      expect(INSTRUCTIONS.filter((i) => (b & i.mask) === i.match)).toHaveLength(1);
      expect(findInstruction(b)!.bits(b)).toHaveLength(8);
    }
  });
});

describe('display memory', () => {
  it('shows text on line 2 past column 16 after scrolling', () => {
    const { driver, screen } = setup();
    driver.moveTo(1, 0);
    driver.print('0123456789ABCDEFGHIJ');
    driver.shift('display', 'left', 4);
    expect(screen()[1]).toBe('456789ABCDEFGHIJ');
  });
  it('drives all four rows of a 20x4', () => {
    const { driver, screen } = setup('20x4');
    ['one', 'two', 'three', 'four'].forEach((t, row) => { driver.moveTo(row, 0); driver.print(t); });
    expect(screen()).toEqual(['one', 'two', 'three', 'four']);
  });
  it('overflows row 1 onto row 3 of a 20x4', () => {
    const { driver, screen } = setup('20x4');
    driver.print('a'.repeat(20) + 'b');
    expect(screen()).toEqual(['a'.repeat(20), '', 'b', '']);
  });
  it('wires a split 16x1', () => {
    const { driver, screen } = setup('16x1');
    driver.moveTo(0, 8);
    driver.print('right');
    expect(screen()).toEqual(['        right']);
  });
  it.each([[0x27, 0x14, 0x40], [0x67, 0x14, 0x00], [0x40, 0x10, 0x27], [0x00, 0x10, 0x67]])(
    'steps the cursor from %i with %i to %i', (from, move, to) => {
      const { lcd, ac } = setup();
      lcd.write(false, 0x80 | from);
      lcd.write(false, move);
      expect(ac()).toBe(to);
    });
  it('wraps one-line mode at 80 and leaves line 2 dark', () => {
    const { lcd, ac } = setup();
    lcd.write(false, 0x30);
    lcd.write(false, 0x80 | 79);
    lcd.write(true, 0x41);
    expect(ac()).toBe(0);
    expect(lcd.view().rows[1]!.every((c) => c.code === null)).toBe(true);
  });
  it('clear resets scrolling and direction; home keeps text', () => {
    const { lcd, driver, screen } = setup();
    driver.print('Hi');
    driver.shift('display', 'left');
    driver.home();
    expect(screen()[0]).toBe('Hi');
    lcd.write(false, 0x04);
    driver.shift('display', 'left', 3);
    driver.clear();
    expect(lcd.view().registers).toMatchObject({ shift: 0, increment: true, addressCounter: 0 });
  });
  it('auto scroll keeps the cursor column still', () => {
    const { lcd, driver } = setup();
    lcd.write(false, 0x07);
    driver.print('abc');
    expect(lcd.view().registers.shift).toBe(3);
  });
});

describe('bus', () => {
  it('assembles 4-bit bytes from two pulses and ignores D3-D0', () => {
    const { lcd, screen } = setup();
    lcd.pulse({ data: 0x28, rs: false, rw: false });
    expect(lcd.view().registers.busWidth).toBe(4);
    expect(lcd.pulse({ data: 0x4f, rs: true, rw: false }).kind).toBe('nibble');
    expect(lcd.preview({ data: 0x10, rs: true, rw: false }).name).toBe("Write 'A'");
    lcd.pulse({ data: 0x1f, rs: true, rw: false });
    expect(screen()[0]).toBe('A');
  });
  it('keeps begin() in 4-bit mode', () => {
    const { lcd, driver, screen } = setup();
    lcd.write(false, 0x28);
    driver.begin();
    driver.print('ok');
    expect(lcd.view().registers.busWidth).toBe(4);
    expect(screen()[0]).toBe('ok');
  });
  it('reads back data and status', () => {
    const { lcd, driver } = setup();
    driver.print('Z');
    lcd.write(false, 0x80);
    expect(lcd.pulse({ data: 0, rs: true, rw: true }).byte).toBe(0x5a);
    expect(lcd.pulse({ data: 0, rs: false, rw: true }).byte).toBe(1);
  });
  it('previews without changing anything', () => {
    const { lcd } = setup();
    const before = lcd.snapshot();
    for (let data = 0; data < 256; data++) for (const rs of [true, false]) for (const rw of [true, false]) lcd.preview({ data, rs, rw });
    expect(lcd.snapshot()).toEqual(before);
  });
  it('round-trips a snapshot', () => {
    const a = setup();
    a.driver.print('saved');
    const b = createLcd('16x2');
    b.restore(JSON.parse(JSON.stringify(a.lcd.snapshot())));
    expect(readScreen(b)).toEqual(readScreen(a.lcd));
  });
});

describe('characters', () => {
  it('stores a custom glyph and puts the cursor back', () => {
    const { lcd, driver, ac } = setup();
    driver.moveTo(1, 3);
    driver.defineCharacter(2, [0, 10, 31, 31, 14, 4, 0, 0]);
    expect(lcd.view().customGlyphs[2]).toEqual([0, 10, 31, 31, 14, 4, 0, 0]);
    expect(ac()).toBe(0x43);
    expect(lcd.view().registers.target).toBe('DDRAM');
  });
  it('has a real, distinct glyph for every printable code', () => {
    const drawn = new Set<string>();
    for (let c = 0x21; c < 0x80; c++) {
      const g = glyphFor(c, []);
      expect(g).toHaveLength(8);
      expect(g.every((r) => r >= 0 && r < 32) && g.some(Boolean)).toBe(true);
      drawn.add(g.join());
    }
    expect(drawn.size).toBe(0x80 - 0x21);
  });
});

describe('scripts', () => {
  it('runs the classic commands', async () => {
    const { driver, screen } = setup();
    await runScript('clear(); putstr("Hi") // note\nDDRadrs(0x40)\nrepeat(3) { data(65) }', driver);
    expect(screen()).toEqual(['Hi', 'AAA']);
  });
  it.each([['nope()', /no "nope"/], ['instr("a")', /a number/], ['putstr("x"', /expected "\)"/], ['alert`1`', /unexpected/],
    ['constructor()', /no "constructor"/], ['}', /unexpected "}"/], ['\n\ninstr()', /Line 3/]])('rejects %s', (source, message) => {
    expect(() => parseScript(source)).toThrow(message);
  });
  it('cannot run forever', async () => {
    const { driver } = setup();
    await expect(runScript('repeat(1000){repeat(1000){repeat(1000){}}}', driver)).rejects.toThrow(/stopped after/);
  });
});

describe('adding a model', () => {
  it('works from data alone and is validated', () => {
    const base = { controller: 'hd44780', functionSet: 0x38, note: '' };
    addModel({ ...base, id: 'test-24x2', name: '24x2', cols: 24, rows: [[{ start: 0, length: 24 }], [{ start: 0x40, length: 24 }]] });
    const { driver, screen } = setup('test-24x2');
    driver.moveTo(1, 23);
    driver.print('!');
    expect(screen()[1]).toBe(' '.repeat(23) + '!');
    expect(() => addModel({ ...base, id: 'bad', name: '', cols: 9, rows: [[{ start: 0, length: 8 }]] })).toThrow(/9 cells/);
    expect(() => addModel({ ...base, id: 'bad', name: '', cols: 1, rows: [[{ start: 0, length: 1 }], [{ start: 0, length: 1 }]] })).toThrow(/share/);
    expect(() => addModel({ ...base, id: 'bad', name: '', controller: 'st7920', cols: 1, rows: [] })).toThrow(/st7920/);
  });
});
