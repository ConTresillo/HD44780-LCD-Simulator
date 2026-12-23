import { createHash, randomBytes } from 'node:crypto';
import { transaction, type Database } from '../database.js';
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

const COLUMNS = 'users.id, users.email, users.name, users.provider, users.role, users.created_at AS createdAt';

export class Users {
  constructor(private readonly db: Database, private readonly adminEmails: readonly string[]) {}

  signIn(identity: Identity): User {
    this.db.prepare(`
      INSERT INTO users (provider, provider_id, email, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (provider, provider_id) DO UPDATE SET
        email = excluded.email, name = excluded.name,
        role = CASE WHEN role_locked THEN role ELSE excluded.role END
    `).run(identity.provider, identity.providerId, identity.email, identity.name, this.earnedRole(identity), Date.now());
    return this.db.prepare(`SELECT ${COLUMNS} FROM users WHERE provider = ? AND provider_id = ?`)
      .get(identity.provider, identity.providerId) as unknown as User;
  }

  list(): (User & { today: number })[] {
    return this.db.prepare(`
      SELECT ${COLUMNS}, COALESCE(usage.count, 0) AS today FROM users
      LEFT JOIN usage ON usage.subject = 'user:' || users.id AND usage.day = ?
      ORDER BY users.id DESC LIMIT 500
    `).all(new Date().toISOString().slice(0, 10)) as unknown as (User & { today: number })[];
  }

  /** A role set by hand sticks; later sign-ins do not recompute it. */
  setRole(id: number, role: AccountRole): 'ok' | 'missing' | 'last-admin' {
    return transaction(this.db, () => {
      const user = this.db.prepare('SELECT role FROM users WHERE id = ?').get(id) as { role: string } | undefined;
      if (!user) return 'missing';
      const { admins } = this.db.prepare("SELECT COUNT(*) AS admins FROM users WHERE role = 'admin'").get() as { admins: number };
      if (user.role === 'admin' && role !== 'admin' && admins === 1) return 'last-admin';
      this.db.prepare('UPDATE users SET role = ?, role_locked = 1 WHERE id = ?').run(role, id);
      return 'ok';
    });
  }

  openSession(userId: number): { token: string; maxAge: number } {
    const token = randomBytes(32).toString('base64url');
    this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
    this.db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(hash(token), userId, Date.now() + SESSION_MS);
    return { token, maxAge: SESSION_MS };
  }

  bySession(token: string): User | undefined {
    return this.db.prepare(`
      SELECT ${COLUMNS} FROM sessions JOIN users ON users.id = sessions.user_id WHERE token_hash = ? AND expires_at > ?
    `).get(hash(token), Date.now()) as unknown as User | undefined;
  }

  closeSession(token: string): void {
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(token));
  }

  private earnedRole({ email, emailVerified }: Identity): AccountRole {
    if (!emailVerified) return 'member';
    return this.adminEmails.includes(email.toLowerCase()) ? 'admin' : 'verified';
  }
}
