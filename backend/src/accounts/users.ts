import { createHash, randomBytes } from 'node:crypto';
import type { Database } from '../database.js';
import type { AccountRole } from './roles.js';

const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

/** What a sign-in provider tells us about someone. */
export interface Identity {
  provider: string;
  providerId: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

export interface User {
  id: number;
  email: string;
  name: string;
  provider: string;
  role: AccountRole;
  createdAt: number;
}

const COLUMNS = 'users.id, users.email, users.name, users.provider, users.role, users.created_at AS "createdAt"';

export class Users {
  constructor(private readonly db: Database, private readonly adminEmails: readonly string[]) {}

  async signIn(identity: Identity): Promise<User> {
    const [user] = await this.db.query<User>(`
      INSERT INTO users (provider, provider_id, email, name, role, created_at) VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (provider, provider_id) DO UPDATE SET
        email = excluded.email, name = excluded.name,
        role = CASE WHEN users.role_locked THEN users.role ELSE excluded.role END
      RETURNING ${COLUMNS}
    `, [identity.provider, identity.providerId, identity.email, identity.name, this.earnedRole(identity), Date.now()]);
    return user!;
  }

  list(): Promise<(User & { today: number })[]> {
    return this.db.query(`
      SELECT ${COLUMNS}, COALESCE(usage.count, 0) AS today FROM users
      LEFT JOIN usage ON usage.subject = 'user:' || users.id AND usage.day = $1
      ORDER BY users.id DESC LIMIT 500
    `, [new Date().toISOString().slice(0, 10)]);
  }

  /** A role set by hand sticks; later sign-ins do not recompute it. */
  setRole(id: number, role: AccountRole): Promise<'ok' | 'missing' | 'last-admin'> {
    return this.db.transaction(async (query) => {
      // Holding the admins still means two of them cannot step each other down at once.
      const admins = await query<{ id: number }>("SELECT id FROM users WHERE role = 'admin' ORDER BY id FOR UPDATE");
      if (role !== 'admin' && admins.length === 1 && admins[0]!.id === id) return 'last-admin';
      const changed = await query('UPDATE users SET role = $1, role_locked = TRUE WHERE id = $2 RETURNING id', [role, id]);
      return changed.length ? 'ok' : 'missing';
    });
  }

  async openSession(userId: number): Promise<{ token: string; maxAge: number }> {
    const token = randomBytes(32).toString('base64url');
    await this.db.query('DELETE FROM sessions WHERE expires_at < $1', [Date.now()]);
    await this.db.query('INSERT INTO sessions VALUES ($1, $2, $3)', [hash(token), userId, Date.now() + SESSION_MS]);
    return { token, maxAge: SESSION_MS };
  }

  async bySession(token: string): Promise<User | undefined> {
    const user = (await this.db.query<User & { locked: boolean }>(`
      SELECT ${COLUMNS}, users.role_locked AS locked FROM sessions JOIN users ON users.id = sessions.user_id WHERE token_hash = $1 AND expires_at > $2
    `, [hash(token), Date.now()]))[0];
    // Taking an address off the list ends its admin rights now, not at the next sign-in.
    if (user?.role === 'admin' && !user.locked && !this.isListed(user.email)) user.role = 'verified';
    return user;
  }

  async closeSession(token: string): Promise<void> {
    await this.db.query('DELETE FROM sessions WHERE token_hash = $1', [hash(token)]);
  }

  private earnedRole({ email, emailVerified }: Identity): AccountRole {
    if (!emailVerified) return 'member';
    return this.isListed(email) ? 'admin' : 'verified';
  }

  private isListed(email: string): boolean {
    return this.adminEmails.includes(email.toLowerCase());
  }
}
