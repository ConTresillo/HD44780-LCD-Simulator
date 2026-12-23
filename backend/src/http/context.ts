import { createHmac, randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { can, type Permission, type Principal } from '../accounts/roles.js';
import type { Users } from '../accounts/users.js';

const SESSION = 'lcd_session';
const GUEST = 'lcd_guest';
const YEAR = 365 * 24 * 60 * 60 * 1000;
const UUID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Locals { who: Principal } }
}

export function readCookie(req: Request, name: string): string | undefined {
  const pair = req.get('cookie')?.split(/;\s*/).find((c) => c.startsWith(`${name}=`));
  return pair?.slice(name.length + 1);
}

/** Works out who is asking from cookies, and keeps that logic out of the routes. */
export class Identify {
  constructor(private readonly users: Users, private readonly secret: string, private readonly secure: boolean, private readonly ipHeader = '') {}

  readonly middleware = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = readCookie(req, SESSION);
    const user = token ? await this.users.bySession(token) : undefined;
    if (user) {
      res.locals.who = { subject: `user:${user.id}`, role: user.role, userId: user.id, name: user.name, email: user.email };
      return next();
    }
    let guest = readCookie(req, GUEST);
    if (!guest || !UUID.test(guest)) {
      guest = randomUUID();
      this.set(res, GUEST, guest, YEAR);
    }
    res.locals.who = { subject: `guest:${guest}`, role: 'guest', userId: null, name: null, email: null };
    next();
  };

  async signIn(res: Response, userId: number): Promise<void> {
    const { token, maxAge } = await this.users.openSession(userId);
    this.set(res, SESSION, token, maxAge);
  }

  async signOut(req: Request, res: Response): Promise<void> {
    const token = readCookie(req, SESSION);
    if (token) await this.users.closeSession(token);
    res.clearCookie(SESSION, { path: '/' });
  }

  set(res: Response, name: string, value: string, maxAge: number): void {
    res.cookie(name, value, { httpOnly: true, sameSite: 'lax', secure: this.secure, path: '/', maxAge });
  }

  /** A keyed hash of the client's network, so the address itself is never stored. IPv6 is grouped by /64. */
  network(req: Request): string {
    const ip = ((this.ipHeader && req.get(this.ipHeader)) || req.ip || '').replace(/^::ffff:/, '');
    const group = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
    return createHmac('sha256', this.secret).update(group).digest('hex').slice(0, 24);
  }
}

export const allow = (permission: Permission) => (_req: Request, res: Response, next: NextFunction): void => {
  if (can(res.locals.who.role, permission)) return next();
  res.status(res.locals.who.userId === null ? 401 : 403).json({ error: 'You do not have access to this.' });
};

/** Cookies travel with cross-site requests, so anything that changes state must come from our own page. */
export const sameOrigin = (publicUrl: string) => (req: Request, res: Response, next: NextFunction): void => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const origin = req.get('origin');
  const host = origin && URL.canParse(origin) ? new URL(origin).host : null;
  if (origin && (origin === publicUrl || host === req.get('host')) && req.is('application/json')) return next();
  res.status(403).json({ error: 'Request came from another site.' });
};

/** At most `max` requests per key in a sliding window, a minute unless said otherwise. */
export function perMinute(max: number, key: (req: Request, res: Response) => string, minutes = 1) {
  const span = minutes * 60_000;
  const hits = new Map<string, number[]>();
  setInterval(() => hits.forEach((times, k) => { if (times.at(-1)! < Date.now() - span) hits.delete(k); }), 60_000).unref();
  return (req: Request, res: Response, next: NextFunction): void => {
    const id = key(req, res);
    const recent = (hits.get(id) ?? []).filter((t) => t > Date.now() - span);
    if (recent.length >= max) return void res.status(429).json({ error: `Too fast. Wait ${minutes === 1 ? 'a minute' : `${minutes} minutes`} and try again.` });
    hits.set(id, [...recent, Date.now()]);
    next();
  };
}
