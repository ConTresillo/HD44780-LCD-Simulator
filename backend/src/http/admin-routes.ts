import { Router } from 'express';
import { z } from 'zod';
import { ACCOUNT_ROLES } from '../accounts/roles.js';
import type { Users } from '../accounts/users.js';
import { checkModel } from '../assistant/check.js';
import { OUTCOMES, type Interactions } from '../assistant/interactions.js';
import type { Config } from '../config.js';
import { allow, perMinute } from './context.js';

const DAY = 24 * 60 * 60 * 1000;
const Search = z.object({
  before: z.coerce.number().int().positive().max(2 ** 31 - 1).optional(),
  outcome: z.enum(OUTCOMES).optional(),
  text: z.string().max(100).optional(),
});

/** Only the name can be chosen. Where the request goes, with our key in it, cannot. */
const ModelName = z.object({ model: z.string().trim().regex(/^[\w.~:/@-]{1,100}$/, 'That does not look like a model name.') });

export function adminRoutes(users: Users, interactions: Interactions, llm: Config['llm']): Router {
  const router = Router();
  router.use(allow('admin:read'));

  router.get('/summary', async (_req, res) => {
    res.json({ today: await interactions.summary(Math.floor(Date.now() / DAY) * DAY), week: await interactions.summary(Date.now() - 7 * DAY) });
  });
  router.get('/interactions', async (req, res) => { res.json(await interactions.search(Search.parse(req.query))); });
  router.get('/users', async (_req, res) => { res.json(await users.list()); });

  router.get('/ai', (_req, res) => { res.json({ model: llm.model, enabled: llm.enabled }); });
  router.post('/ai/check', perMinute(6, (_req, res) => res.locals.who.subject), async (req, res) => {
    if (!llm.enabled) return void res.status(409).json({ error: 'No AI is set up. Set LLM_API_KEY first.' });
    res.json(await checkModel({ ...llm, ...ModelName.parse(req.body) }));
  });

  router.patch('/users/:id', allow('admin:manage-users'), async (req, res) => {
    const { role } = z.object({ role: z.enum(ACCOUNT_ROLES) }).parse(req.body);
    const result = await users.setRole(z.coerce.number().int().max(2 ** 31 - 1).parse(req.params.id), role);
    if (result === 'missing') return void res.status(404).json({ error: 'No such person.' });
    if (result === 'last-admin') return void res.status(409).json({ error: 'This is the only admin. Make someone else an admin first.' });
    res.json({ ok: true });
  });
  return router;
}
