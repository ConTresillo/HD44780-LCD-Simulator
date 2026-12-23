import type { LcdDriver } from './driver.js';

/**
 * The script box language: the DjLCDSIM function names, parsed rather than
 * eval'd, so a pasted script can only ever talk to the LCD.
 *
 *   instr(0x01)  putstr("Hi")  repeat(8) { sdl(1) delay(200) }  // comment
 */
type Value = number | string;
interface Call { kind: 'call'; name: string; args: Value[]; line: number }
interface Repeat { kind: 'repeat'; times: number; body: Node[] }
type Node = Call | Repeat;

export class ScriptError extends Error {
  constructor(message: string, readonly line: number) {
    super(`Line ${line}: ${message}`);
  }
}

interface Command {
  args: ('number' | 'string')[];
  /** Used when the call has no arguments. */
  fallback?: Value[];
  help: string;
  run(lcd: LcdDriver, ...args: never[]): void;
}

const shifter = (what: 'cursor' | 'display', direction: 'left' | 'right') =>
  (lcd: LcdDriver, times: number) => lcd.shift(what, direction, times);

export const SCRIPT_COMMANDS: Record<string, Command> = {
  begin: { args: [], help: 'Start the display: two lines, display on, cleared', run: (lcd) => lcd.begin() },
  instr: { args: ['number'], help: 'Send an instruction byte (RS = 0)', run: (lcd, b: number) => void lcd.instruction(b & 255) },
  data: { args: ['number'], help: 'Send a data byte (RS = 1)', run: (lcd, b: number) => void lcd.send(true, b & 255) },
  putstr: { args: ['string'], help: 'Print text at the cursor', run: (lcd, s: string) => lcd.print(s) },
  clear: { args: [], help: 'Clear the display', run: (lcd) => lcd.clear() },
  home: { args: [], help: 'Cursor to the top left', run: (lcd) => lcd.home() },
  DDRadrs: { args: ['number'], help: 'Move the cursor to a display address', run: (lcd, a: number) => void lcd.instruction(0x80 | (a & 0x7f)) },
  CGRadrs: { args: ['number'], help: 'Point at character memory', run: (lcd, a: number) => void lcd.instruction(0x40 | (a & 0x3f)) },
  mcl: { args: ['number'], fallback: [1], help: 'Move the cursor left', run: shifter('cursor', 'left') },
  mcr: { args: ['number'], fallback: [1], help: 'Move the cursor right', run: shifter('cursor', 'right') },
  sdl: { args: ['number'], fallback: [1], help: 'Scroll the display left', run: shifter('display', 'left') },
  sdr: { args: ['number'], fallback: [1], help: 'Scroll the display right', run: shifter('display', 'right') },
};

const LIMITS = { calls: 5000, repeat: 1000, depth: 5, length: 10_000, delay: 5000, shift: 100 };

interface Token { text: string; line: number }

function tokenise(source: string): Token[] {
  if (source.length > LIMITS.length) throw new ScriptError(`script is longer than ${LIMITS.length} characters`, 1);
  const pattern = /(\s+|\/\/[^\n]*|;)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|0[xX][\da-fA-F]+|0[bB][01]+|\d+|[A-Za-z]\w*|[(){},])/y;
  const tokens: Token[] = [];
  let line = 1;
  while (pattern.lastIndex < source.length) {
    const at = pattern.lastIndex;
    const match = pattern.exec(source);
    if (!match) throw new ScriptError(`unexpected "${source[at]}"`, line);
    if (match[2]) tokens.push({ text: match[2], line });
    line += match[0].split('\n').length - 1;
  }
  return tokens;
}

export function parseScript(source: string): Node[] {
  const tokens = tokenise(source);
  let i = 0;
  const line = () => tokens[Math.min(i, tokens.length - 1)]?.line ?? 1;
  const expect = (text: string) => {
    if (tokens[i]?.text !== text) throw new ScriptError(`expected "${text}"${tokens[i] ? ` but found "${tokens[i]!.text}"` : ' before the end'}`, line());
    i++;
  };

  const value = (): Value => {
    const token = tokens[i++];
    if (token && /^["']/.test(token.text)) return token.text.slice(1, -1).replace(/\\(.)/g, '$1');
    if (token && /^\d/.test(token.text)) return Number(token.text);
    throw new ScriptError('expected a number or quoted text', token?.line ?? line());
  };

  const block = (depth: number): Node[] => {
    const nodes: Node[] = [];
    while (i < tokens.length && tokens[i]!.text !== '}') {
      const { text: name, line: at } = tokens[i++]!;
      if (!/^[A-Za-z]/.test(name)) throw new ScriptError(`unexpected "${name}"`, at);
      expect('(');
      const args: Value[] = [];
      while (i < tokens.length && tokens[i]!.text !== ')') {
        args.push(value());
        if (tokens[i]?.text === ',') i++;
      }
      expect(')');
      if (name === 'repeat') {
        const times = args[0];
        if (args.length !== 1 || typeof times !== 'number') throw new ScriptError('repeat needs one number, like repeat(8) { … }', at);
        if (times > LIMITS.repeat) throw new ScriptError(`repeat at most ${LIMITS.repeat} times`, at);
        if (depth >= LIMITS.depth) throw new ScriptError('too many nested repeats', at);
        expect('{');
        const body = block(depth + 1);
        expect('}');
        nodes.push({ kind: 'repeat', times, body });
        continue;
      }
      nodes.push({ kind: 'call', name, args: checkArgs(name, args, at), line: at });
    }
    return nodes;
  };

  const nodes = block(0);
  if (i < tokens.length) throw new ScriptError('unexpected "}"', line());
  return nodes;
}

function checkArgs(name: string, args: Value[], line: number): Value[] {
  if (name === 'delay') {
    if (args.length !== 1 || typeof args[0] !== 'number') throw new ScriptError('delay needs a number of milliseconds', line);
    return args;
  }
  const command = Object.hasOwn(SCRIPT_COMMANDS, name) ? SCRIPT_COMMANDS[name] : undefined;
  if (!command) throw new ScriptError(`there is no "${name}" command`, line);
  const given = args.length === 0 && command.fallback ? command.fallback : args;
  if (given.length !== command.args.length || given.some((a, n) => typeof a !== command.args[n])) {
    throw new ScriptError(`${name} needs ${command.args.length ? command.args.map((a) => (a === 'string' ? 'quoted text' : 'a number')).join(', ') : 'no values'}`, line);
  }
  return given;
}

/** Runs a script. Throws ScriptError; stops quietly when the signal aborts. */
export async function runScript(source: string, lcd: LcdDriver, signal?: AbortSignal): Promise<void> {
  const program = parseScript(source);
  let calls = 0;
  const run = async (nodes: Node[]): Promise<void> => {
    for (const node of nodes) {
      if (signal?.aborted) return;
      if (node.kind === 'repeat') {
        for (let n = 0; n < node.times && !signal?.aborted; n++) {
          // Count empty loops too, so repeat(1000){repeat(1000){}} still ends.
          if (++calls > LIMITS.calls) throw new ScriptError(`stopped after ${LIMITS.calls} steps`, 1);
          await run(node.body);
        }
        continue;
      }
      if (++calls > LIMITS.calls) throw new ScriptError(`stopped after ${LIMITS.calls} steps`, node.line);
      if (node.name === 'delay') {
        await pause(Math.min(node.args[0] as number, LIMITS.delay), signal);
        continue;
      }
      const args = /^[ms][cd][lr]$/.test(node.name) ? [Math.min(node.args[0] as number, LIMITS.shift)] : node.args;
      SCRIPT_COMMANDS[node.name]!.run(lcd, ...(args as never[]));
    }
  };
  await run(program);
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve(); };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
  });
}
