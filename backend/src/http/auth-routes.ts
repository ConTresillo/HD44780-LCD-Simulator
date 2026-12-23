import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { SignInProvider } from '../accounts/providers.js';
import type { Users } from '../accounts/users.js';
import type { Identify } from './context.js';
import { readCookie } from './context.js';

const FLOW = 'lcd_oauth';

export function authRoutes(providers: SignInProvider[], users: Users, identify: Identify, devLogin: boolean): Router {
  const router = Router();
  const find = (id: string) => providers.find((p) => p.id === id);

  router.post('/sign-out', (req, res) => {
    identify.signOut(req, res);
    res.json({ ok: true });
  });

  if (devLogin) {
    router.post('/dev', (req, res) => {
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')) return void res.sendStatus(404);
      const { email, verified } = z.object({ email: z.email(), verified: z.boolean() }).parse(req.body);
      identify.signIn(res, users.signIn({ provider: 'dev', providerId: email, email, emailVerified: verified, name: email.split('@')[0]! }).id);
      res.json({ ok: true });
    });
  }

  router.get('/:provider/start', (req, res) => {
    const provider = find(req.params.provider);
    if (!provider) return void res.sendStatus(404);
    const [state, verifier] = [randomBytes(24).toString('base64url'), randomBytes(32).toString('base64url')];
    identify.set(res, FLOW, `${provider.id}.${state}.${verifier}`, 10 * 60 * 1000);
    res.redirect(provider.authorizeUrl(state, verifier));
  });

  router.get('/:provider/callback', async (req, res) => {
    const provider = find(req.params.provider);
    const [id, state = '', verifier = ''] = (readCookie(req, FLOW) ?? '').split('.');
    res.clearCookie(FLOW, { path: '/' });
    const given = Buffer.from(String(req.query.state ?? ''));
    const expected = Buffer.from(state);
    const code = req.query.code;
    const genuine = expected.length > 0 && given.length === expected.length && timingSafeEqual(given, expected);
    if (!provider || id !== provider.id || !genuine || typeof code !== 'string') return void res.redirect('/?signin=failed');
    try {
      identify.signIn(res, users.signIn(await provider.identify(code, verifier)).id);
      res.redirect('/');
    } catch (error) {
      console.error('[sign-in]', (error as Error).message);
      res.redirect('/?signin=failed');
    }
  });
  return router;
}
