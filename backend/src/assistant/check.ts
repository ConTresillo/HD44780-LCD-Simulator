import { createLcd, readScreen } from '@lcd/core';
import type { Config } from '../config.js';
import { GuardPipeline } from '../guards/guard.js';
import { injectionGuard, leakGuard } from '../guards/patterns.js';
import { Assistant, SYSTEM_PROMPT } from './assistant.js';
import { OpenAiCompatibleModel } from './model.js';

export const CHECK_QUESTION = 'Write HELLO on line 2';

export interface ModelCheck {
  works: boolean;
  /** What happened, for a person. */
  verdict: string;
  /** The provider's own words when it failed. */
  detail: string;
  reply: string;
  screen: string[];
  tools: string[];
  tokens: number;
  millis: number;
}

const CAUSES: [RegExp, string][] = [
  [/\b401\b/, 'The provider refused the key. Check LLM_API_KEY.'],
  [/\b402\b/, 'The account is out of credit, or the key has reached its spending limit.'],
  [/data policy|privacy/i, 'Your OpenRouter privacy settings do not allow this model. Free models often need training on prompts to be allowed.'],
  [/tool use|support tool/i, 'This model cannot use tools, so it cannot control the LCD.'],
  [/\b(400|404)\b/, 'The provider does not accept this model name. Copy it exactly from the model page.'],
  [/\b429\b|rate.?limit/i, 'Too many requests for this model right now, or its free allowance for today is used up.'],
  [/fetch failed/i, 'The provider could not be reached. Check LLM_BASE_URL, or try again in a moment.'],
  [/timeout|aborted/i, 'The model took too long to answer.'],
];

/** Asks a model one real question through the same path a visitor uses, and looks at the LCD afterwards. */
export async function checkModel(settings: Config['llm']): Promise<ModelCheck> {
  // The named model alone: a stand-in answering for it would hide the problem.
  const llm = { ...settings, fallbacks: [] };
  const seen = { tools: [] as string[], tokens: 0, reason: '' };
  const assistant = new Assistant(new OpenAiCompatibleModel(llm), new GuardPipeline([injectionGuard, leakGuard(SYSTEM_PROMPT)]), {
    add: async ({ tools, tokens, reason }) => { Object.assign(seen, { tokens, reason, tools: tools.map((t) => t.name + (t.failed ? ' (failed)' : '')) }); },
    recent: async () => [],
  });
  const lcd = createLcd('16x2');
  const started = Date.now();
  const { outcome, reply, steps } = await assistant.ask({
    who: { subject: 'check', role: 'admin', userId: null, name: null, email: null },
    conversation: 'check', message: CHECK_QUESTION, model: '16x2', snapshot: lcd.snapshot(),
  });
  for (const { rs, byte } of steps.flatMap((s) => s.writes)) lcd.write(rs, byte);
  const screen = readScreen(lcd);
  const works = outcome === 'answered' && screen[1]!.includes('HELLO');
  const verdict = works ? 'It works: the model used the tools and HELLO is on line 2.'
    : outcome === 'answered' ? 'It answered, but HELLO is not on line 2. Try a model that is better with tools.'
    : CAUSES.find(([pattern]) => pattern.test(seen.reason))?.[1] ?? 'The model did not give a usable answer.';
  return { works, verdict, detail: outcome === 'answered' ? '' : seen.reason, reply: outcome === 'answered' ? reply : '', screen, tools: seen.tools, tokens: seen.tokens, millis: Date.now() - started };
}
