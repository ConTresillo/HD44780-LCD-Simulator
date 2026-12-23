import { Router } from 'express';
import { models } from '@lcd/core';
import { z } from 'zod';
import type { Quota } from '../accounts/quota.js';
import type { Assistant } from '../assistant/assistant.js';
import type { AnswerEvent } from '../assistant/live-answer.js';
import { allow, perMinute, type Identify } from './context.js';

const byte = z.number().int().min(0).max(255);
const Snapshot = z.object({
  registers: z.object({
    addressCounter: z.number().int().min(0).max(0x67), target: z.enum(['DDRAM', 'CGRAM']),
    displayOn: z.boolean(), cursorOn: z.boolean(), blinkOn: z.boolean(), increment: z.boolean(), autoShift: z.boolean(),
    shift: z.number().int().min(0).max(79), busWidth: z.union([z.literal(4), z.literal(8)]), lines: z.union([z.literal(1), z.literal(2)]),
    tallFont: z.boolean(), pendingNibble: z.number().int().min(0).max(15).nullable(),
  }),
  ddram: z.array(byte).length(0x68),
  cgram: z.array(byte).length(64),
});
export const MAX_MESSAGE = 500;
const Body = z.object({
  message: z.string().trim().min(1).max(MAX_MESSAGE),
  conversation: z.uuid(),
  model: z.string().refine((id) => models.has(id), 'Unknown display'),
  snapshot: Snapshot,
});

const FULL = {
  personal: 'You have used all your questions for today. The simulator and guide still work.',
  network: 'Guests on your network have used today\'s questions. Sign in to get your own.',
  site: 'The assistant is out of questions for today. The simulator and guide still work.',
};

export function assistantRoutes(assistant: Assistant, quota: Quota, identify: Identify): Router {
  const router = Router();
  router.post('/', allow('assistant:use'), perMinute(10, (req, res) => res.locals.who.userId === null ? identify.network(req) : res.locals.who.subject), async (req, res) => {
    const { who } = res.locals;
    const body = Body.parse(req.body);
    const spend = await quota.spend(who, identify.network(req));
    if (!spend.ok) return void res.status(429).json({ error: FULL[spend.reason], quota: await quota.status(who) });
    const left = new AbortController();
    res.on('close', () => { if (!res.writableFinished) left.abort(); });
    const answer = async (onEvent?: (event: AnswerEvent) => void) => {
      const { refund, ...rest } = await assistant.ask({ who, ...body, gone: left.signal, ...(onEvent ? { onEvent } : {}) });
      if (refund) await spend.refund();
      return { ...rest, quota: await quota.status(who) };
    };
    if (req.get('accept') !== 'text/event-stream') return void res.json(await answer());

    // The page asked to watch. Proxies must pass each event on at once, not collect them.
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' }).flushHeaders();
    const send = (event: object) => { if (!res.destroyed) res.write(`data: ${JSON.stringify(event)}\n\n`); };
    try {
      send({ type: 'done', ...await answer(send) });
    } catch (error) {
      console.error('[server]', error);
      send({ type: 'error', error: 'Something went wrong on the server.' });
    }
    res.end();
  });
  return router;
}
