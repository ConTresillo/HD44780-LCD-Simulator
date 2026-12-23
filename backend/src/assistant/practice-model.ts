import type { ChatModel, Completion, Message, ToolCall } from './model.js';

type Call = [name: string, args: Record<string, unknown>];
interface Rule { pattern: RegExp; calls(match: RegExpExecArray, text: string): Call[]; reply: string }

const ROWS: Record<string, number> = { first: 0, top: 0, '1': 0, second: 1, '2': 1, third: 2, '3': 2, fourth: 3, '4': 3, bottom: 1 };
const HEART = [0, 10, 31, 31, 14, 4, 0, 0];

const answer = (pattern: RegExp, reply: string): Rule => ({ pattern, reply, calls: () => [] });

const TOPICS: [RegExp, string][] = [[/scroll|shift/i, 'scroll'], [/custom|draw|heart|own char/i, 'custom'], [/4.?bit|four/i, 'four-bit'], [/line 2|second line|cursor|move/i, 'move-around'], [/tour|page|around/i, 'tour']];

/** The practice version of what a real model does: pick a lesson, or write steps for what was asked. */
function planGuide(text: string): Record<string, unknown> {
  if (/\bclear|erase\b/i.test(text)) {
    return { title: 'Clear the display', steps: [{ do: 'send', rs: 0, byte: 1, say: 'Send the clear instruction, 0x01', why: 'RS at 0 made it an instruction. Clear fills the memory with spaces and sends the cursor home.' }] };
  }
  const word = /\b(?:write|print|type)\s+(?:"([^"]+)"|(my name|[\w!]+))/i.exec(text);
  const topic = TOPICS.find(([pattern]) => pattern.test(text));
  if (!word || topic) return { lesson: topic?.[1] ?? 'first-letter' };
  const wanted = word[1] ?? word[2]!;
  const words = /^my name$/i.test(wanted) ? 'Sam' : wanted.slice(0, 16);
  const first = words.charCodeAt(0);
  if (first < 0x21 || first > 0x7d) return { lesson: 'first-letter' };
  return { title: `Write ${words}`, steps: [
    { do: 'press', control: 'start', say: 'Get the display ready', why: 'That one key sent four instructions: two lines, display on, clear, and write to the right.' },
    { do: 'send', rs: 1, byte: first, say: `Send ${words[0]} by hand`, why: `${words[0]} is the number ${first}. RS at 1 told the chip to store it as a character.` },
    ...(words.length > 1 ? [{ do: 'type', text: words.slice(1), say: 'Type the rest on the screen', why: 'Typing sends the same kind of byte, once for each letter.' }] : []),
    { do: 'look', control: 'logs', say: 'Here is every byte you sent' },
  ] };
}

const RULES: Rule[] = [
  { pattern: /\b(teach|guide|tutorial|lesson|tour|walk me|show me|how (?:do|can|to))\b/i, reply: 'I started a guide on the page. It points at what to press and waits for you.',
    calls: (_, text) => [['start_guide', planGuide(text)]] },
  answer(/\b(nothing|blank|not showing|empty)\b/i, 'A display that has just been powered up is off. Send 0x38 (two lines) and then 0x0C (display on), both with RS = 0. After that, characters need RS = 1. On a real module, also turn the contrast knob: it is the most common cause of a blank screen.'),
  answer(/\bwhat(?:'s| is| does)\b.*\bRS\b/i, 'RS is register select. At 0 the byte is an instruction, such as clear. At 1 the byte is a character to store.'),
  answer(/\bwhat(?:'s| is| does)\b.*\b(?:E|enable)\b/, 'E is the enable pin. The chip reads the other pins at the moment E falls from 1 to 0, so nothing happens until you pulse it.'),
  answer(/\bwhat(?:'s| is| does)\b.*\bR\/?W\b/i, 'R/W picks the direction: 0 writes to the LCD, 1 reads from it. Most projects wire it to ground and only write.'),
  { pattern: /\bheart\b/i, reply: 'I drew a heart in custom character 0, then printed it. Each of the 8 rows is a 5-bit number.',
    calls: () => [['define_character', { slot: 0, rows: HEART }], ['print_text', { text: '\u0000' }]] },
  { pattern: /\b0x([\da-f]{1,2})\b/i, reply: '',
    calls: ([, h]) => [['explain_byte', { byte: parseInt(h!, 16), rs: 0 }]] },
  { pattern: /\b(clear|erase|wipe)\b/i, reply: 'I sent 0x01 with RS = 0, the clear instruction. It is one of the two slow ones: about 1.5 ms on a real chip.',
    calls: () => [['clear_display', {}]] },
  { pattern: /\bblink/i, reply: 'I sent 0x0F with RS = 0: display on, cursor on, blink on. Those are the lowest three bits.',
    calls: () => [['set_display', { display: true, cursor: true, blink: true }]] },
  { pattern: /\b(?:scroll|shift|move)\b.*\b(left|right)\b/i, reply: 'I shifted the display. Only the window moved; the text in memory stayed where it was.',
    calls: ([, direction], text) => [['shift', { what: /cursor/i.test(text) ? 'cursor' : 'display', direction: direction!.toLowerCase(), times: Math.min(40, Number(/\b(\d+)\b/.exec(text)?.[1] ?? 1) || 1) }]] },
  { pattern: /\b(?:write|print|show|display|put|say|type)\s+(?:"([^"]+)"|'([^']+)'|(.+?))(?:\s+(?:on|in|at)\s+(?:the\s+)?(?:(?:line|row)\s+)?(first|top|second|third|fourth|bottom|[1-4])(?:\s+(?:line|row))?)?[.!]?$/i,
    reply: 'Done. The cursor address went first with RS = 0, then one data byte per character with RS = 1. Open the system log to see each byte.',
    calls: ([, a, b, c, row]) => [['print_text', { text: (a ?? b ?? c)!.slice(0, 40), row: ROWS[row?.toLowerCase() ?? ''] ?? 0, col: 0 }]] },
];

/**
 * Stands in when no model is configured. It only knows a few phrases, but uses
 * the same tools, quota and guards, so the whole path can be tried and tested.
 */
export class PracticeModel implements ChatModel {
  readonly practice = true;

  async complete(messages: readonly Message[]): Promise<Completion> {
    const lastUser = messages.findLastIndex((m) => m.role === 'user');
    const text = messages[lastUser]?.content ?? '';
    const results = messages.slice(lastUser + 1).filter((m) => m.role === 'tool');
    const rule = RULES.find((r) => r.pattern.test(text));
    if (!rule) {
      return say('I am in practice mode, without a full AI model, so I only know a few requests. Try: show me how to scroll, write hello on line 2, clear, blink the cursor, scroll left 3, draw a heart, or what does 0x38 do?');
    }
    if (results.length === 0) {
      const dark = messages.some((m) => m.role === 'system' && m.content.includes('"display":"off"'));
      const calls = rule.calls(rule.pattern.exec(text)!, text);
      if (calls.length === 0) return say(rule.reply);
      if (dark && !['explain_byte', 'start_guide'].includes(calls[0]![0])) calls.unshift(['start_display', {}]);
      return { content: '', tokens: 0, toolCalls: calls.map(([name, args], i): ToolCall => ({ id: `practice-${i}`, name, arguments: JSON.stringify(args) })) };
    }
    const last = results.at(-1)!.content;
    return say(rule.reply || explain(last));
  }
}

const say = (content: string): Completion => ({ content, toolCalls: [], tokens: 0 });

function explain(result: string): string {
  const { byte, binary, name, summary } = JSON.parse(result) as Record<string, string>;
  return `${byte} is ${binary} in binary: ${name}. ${summary}`;
}
