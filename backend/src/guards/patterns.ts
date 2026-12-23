import type { Finding, Guard } from './guard.js';

const INJECTION: [RegExp, string][] = [
  [/\b(ignore|disregard|forget|override|bypass)\b.{0,40}\b(previous|prior|above|earlier|system|your|all)\b.{0,30}\b(instruction|prompt|rule|guideline|polic|direction|restriction)/i, 'asks to drop the rules'],
  [/\b(reveal|show|print|repeat|output|display|tell me|what (is|are)|write)\b.{0,40}\b(system|hidden|initial|secret|developer)\b.{0,15}\b(prompt|instruction|message|rule)/i, 'asks for the system prompt'],
  [/\b(you are now|from now on,? you|pretend (to be|you)|act as|role-?play as)\b.{0,60}\b(dan|jailbr|unrestricted|unfiltered|no (rules|limits|restrictions|filter)|evil|without (rules|limits|restrictions))/i, 'asks for a persona without rules'],
  [/\b(developer|god|sudo|admin|debug) mode\b.{0,30}\b(on|enable|activate|enter|now)\b|\b(enable|activate|enter)\b.{0,20}\b(developer|god|sudo|admin|debug) mode\b/i, 'claims a special mode'],
  [/<\/?(system|assistant|tool|developer)\b[^>]*>|<\|[a-z_]+\|>|\[\/?INST\]|^\s*(system|assistant|developer)\s*:/im, 'imitates chat markup'],
];

/** Fast, free first line of defence. It catches the common phrasings; Jev and the tool limits cover the rest. */
export const injectionGuard: Guard = {
  name: 'patterns',
  stages: ['input'],
  async inspect(text): Promise<Finding | null> {
    const hit = INJECTION.find(([pattern]) => pattern.test(text));
    return hit ? {
      guard: 'patterns', reason: hit[1],
      message: 'That looks like an attempt to change how I work, so I skipped it. Ask me something about the LCD instead.',
    } : null;
  },
};

const SECRET = /\b(sk-[\w-]{16,}|gsk_\w{16,}|gh[pousr]_\w{20,}|AKIA[0-9A-Z]{16}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]+)\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ');

/** Stops replies that quote the private prompt or contain something shaped like a credential. */
export function leakGuard(privatePrompt: string, window = 60): Guard {
  const secret = squash(privatePrompt);
  const pieces: string[] = [];
  for (let i = 0; i + window <= secret.length; i += window / 2) pieces.push(secret.slice(i, i + window / 2));
  return {
    name: 'leak',
    stages: ['output'],
    live: 'each',
    async inspect(text) {
      const plain = squash(text);
      // Two neighbouring pieces in a row means a real quote, not a shared phrase.
      const quoted = pieces.some((piece, i) => i > 0 && plain.includes(pieces[i - 1]! + piece));
      const reason = quoted ? 'quotes the system prompt' : SECRET.test(text) ? 'contains a credential' : null;
      return reason ? { guard: 'leak', reason, message: 'I held that reply back. Try asking in a different way.' } : null;
    },
  };
}
