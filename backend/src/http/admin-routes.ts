import { Router } from 'express';
import { z } from 'zod';
import { ACCOUNT_ROLES } from '../accounts/roles.js';
import type { Users } from '../accounts/users.js';
import { OUTCOMES, type Interactions } from '../assistant/interactions.js';
import { allow } from './context.js';

const DAY = 24 * 60 * 60 * 1000;
const Search = z.object({
  before: z.coerce.number().int().positive().max(2 ** 31 - 1).optional(),
  outcome: z.enum(OUTCOMES).optional(),
  text: z.string().max(100).optional(),
});

export function adminRoutes(users: Users, interactions: Interactions): Router {
  const router = Router();
  router.use(allow('admin:read'));

  router.get('/summary', async (_req, res) => {
    res.json({ today: await interactions.summary(Math.floor(Date.now() / DAY) * DAY), week: await interactions.summary(Date.now() - 7 * DAY) });
  });
  router.get('/interactions', async (req, res) => { res.json(await interactions.search(Search.parse(req.query))); });
  router.get('/users', async (_req, res) => { res.json(await users.list()); });

  router.patch('/users/:id', allow('admin:manage-users'), async (req, res) => {
    const { role } = z.object({ role: z.enum(ACCOUNT_ROLES) }).parse(req.body);
    const result = await users.setRole(z.coerce.number().int().max(2 ** 31 - 1).parse(req.params.id), role);
    if (result === 'missing') return void res.status(404).json({ error: 'No such person.' });
    if (result === 'last-admin') return void res.status(409).json({ error: 'This is the only admin. Make someone else an admin first.' });
    res.json({ ok: true });
  });
  return router;
}
