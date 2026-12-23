/** A terminal LCD. Speaks the same script language as the web page. */
import { createInterface } from 'node:readline/promises';
import { createLcd, LcdDriver, models, readScreen, runScript, SCRIPT_COMMANDS, type Snapshot } from '@lcd/core';

const id = process.argv[2] ?? '16x2';
if (!models.has(id)) {
  console.error(`Unknown display "${id}". Choose from: ${models.list().map((m) => m.id).join(', ')}`);
  process.exit(1);
}
const lcd = createLcd(id);
const driver = new LcdDriver(lcd, models.get(id), (_, t) => console.log(`  RS=${t.rs ? 1 : 0} 0x${t.byte.toString(16).padStart(2, '0')}  ${t.title}`));
const undo: Snapshot[] = [];

const draw = () => {
  const edge = '-'.repeat(models.get(id).cols + 2);
  console.log([`+${edge}+`, ...readScreen(lcd).map((r) => `| ${r} |`), `+${edge}+`].join('\n'));
};

console.log(`LCD Simulator, ${models.get(id).name}. Type begin() to start, help, state, undo, reset or exit.`);
const input = createInterface({ input: process.stdin, output: process.stdout, prompt: 'lcd> ' });
input.prompt();
for await (const raw of input) {
  const line = raw.trim();
  if (line === 'exit' || line === 'quit') break;
  if (line === 'help') for (const [name, c] of Object.entries(SCRIPT_COMMANDS)) console.log(`  ${`${name}(${c.args.join(', ')})`.padEnd(18)} ${c.help}`);
  else if (line === 'state') console.log(lcd.view().registers);
  else if (line === 'undo') { const last = undo.pop(); if (last) lcd.restore(last); draw(); }
  else if (line) {
    undo.push(lcd.snapshot());
    try {
      if (line === 'reset') lcd.reset();
      else await runScript(line, driver);
      draw();
    } catch (error) { console.log(`  ${(error as Error).message}`); }
  }
  input.prompt();
}
input.close();
