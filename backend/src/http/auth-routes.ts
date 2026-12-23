import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import type { EmailCodes } from '../accounts/email-codes.js';
import type { SignInProvider } from '../accounts/providers.js';
import type { Users } from '../accounts/users.js';
import type { Identify } from './context.js';
import { perMinute, readCookie } from './context.js';

const FLOW = 'lcd_oauth';
const Email = z.email('That does not look like an email address.').trim().toLowerCase().max(254);
const Ask = z.object({ email: Email });
const Check = z.object({ email: Email, code: z.string().trim().regex(/^\d{4,8}$/, 'The code is only digits.') });

export function authRoutes(providers: SignInProvider[], users: Users, identify: Identify, { devLogin, codes }: { devLogin: boolean; codes: EmailCodes | null }): Router {
  const router = Router();
  const find = (id: string) => providers.find((p) => p.id === id);

  router.post('/sign-out', async (req, res) => {
    await identify.signOut(req, res);
    res.json({ ok: true });
  });

  if (codes) {
    const network = (req: Request) => identify.network(req);
    // Limits by network stop floods; by address, they stop someone filling a stranger's inbox.
    const address = (req: Request) => Ask.parse(req.body).email;
    router.post('/email', perMinute(5, network), perMinute(3, address, 10), async (req, res) => {
      try {
        await codes.send(Ask.parse(req.body).email);
        res.json({ ok: true });
      } catch (error) {
        console.error('[sign-in]', (error as Error).message);
        res.status(502).json({ error: 'The code could not be sent. Try again in a moment.' });
      }
    });
    router.post('/email/verify', perMinute(10, network), perMinute(10, address, 10), async (req, res) => {
      const { email, code } = Check.parse(req.body);
      try {
        const identity = await codes.verify(email, code);
        if (!identity) return void res.status(400).json({ error: 'That code is wrong or too old. Check it, or ask for a new one.' });
        await identify.signIn(res, (await users.signIn(identity)).id);
        res.json({ ok: true });
      } catch (error) {
        console.error('[sign-in]', (error as Error).message);
        res.status(502).json({ error: 'The code could not be checked. Try again in a moment.' });
      }
    });
  }

  if (devLogin) {
    router.post('/dev', async (req, res) => {
      // The name matters too: another site can point its own name at this computer.
      const here = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') && ['localhost', '127.0.0.1', '[::1]'].includes(req.hostname);
      if (!here) return void res.sendStatus(404);
      const { email, verified } = z.object({ email: z.email(), verified: z.boolean() }).parse(req.body);
      await identify.signIn(res, (await users.signIn({ provider: 'dev', providerId: email, email, emailVerified: verified, name: email.split('@')[0]! })).id);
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
      await identify.signIn(res, (await users.signIn(await provider.identify(code, verifier))).id);
      res.redirect('/');
    } catch (error) {
      console.error('[sign-in]', (error as Error).message);
      res.redirect('/?signin=failed');
    }
  });
  return router;
}
