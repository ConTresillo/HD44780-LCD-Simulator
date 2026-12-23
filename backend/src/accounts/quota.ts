import type { Database } from '../database.js';
import type { Principal, Role } from './roles.js';

export interface QuotaLimits {
  roles: Record<Role, number>;
  guestNetwork: number;
  site: number;
}

export interface QuotaStatus {
  limit: number;
  used: number;
  remaining: number;
  resetsAt: string;
}

type Reason = 'personal' | 'network' | 'site';
export type Spend = { ok: true; refund(): Promise<void> } | { ok: false; reason: Reason };

/** Undoes the buckets already taken from. */
class Full extends Error { constructor(readonly reason: Reason) { super(reason); } }

const DAY = 24 * 60 * 60 * 1000;

/** Daily question allowance. Days are UTC so everybody resets at the same moment. */
export class Quota {
  constructor(
    private readonly db: Database,
    private readonly limits: QuotaLimits,
    private readonly now: () => number = Date.now,
  ) {}

  async status(who: Principal): Promise<QuotaStatus> {
    const limit = this.limits.roles[who.role];
    const [row] = await this.db.query<{ count: number }>('SELECT count FROM usage WHERE day = $1 AND subject = $2', [this.day(), who.subject]);
    const used = row?.count ?? 0;
    return { limit, used, remaining: Math.max(0, limit - used), resetsAt: new Date((Math.floor(this.now() / DAY) + 1) * DAY).toISOString() };
  }

  /** Takes one question from every bucket that applies, or from none. */
  async spend(who: Principal, network: string): Promise<Spend> {
    const buckets: { subject: string; limit: number; reason: Reason }[] = [
      { subject: who.subject, limit: this.limits.roles[who.role], reason: 'personal' },
      // Clearing cookies makes a new guest, so guests also share their network's allowance.
      ...(who.userId === null ? [{ subject: `net:${network}`, limit: this.limits.guestNetwork, reason: 'network' as const }] : []),
      { subject: 'site', limit: this.limits.site, reason: 'site' },
    ];
    const day = this.day();
    try {
      await this.db.transaction(async (query) => {
        for (const { subject, limit, reason } of buckets) {
          // Checking and counting in one statement: questions sent at the same moment cannot slip past the limit.
          const taken = limit > 0 && (await query(`
            INSERT INTO usage VALUES ($1, $2, 1)
            ON CONFLICT (day, subject) DO UPDATE SET count = usage.count + 1 WHERE usage.count < $3 RETURNING count
          `, [day, subject, limit])).length > 0;
          if (!taken) throw new Full(reason);
        }
      });
    } catch (error) {
      if (error instanceof Full) return { ok: false, reason: error.reason };
      throw error;
    }
    return {
      ok: true,
      refund: async () => { await this.db.query('UPDATE usage SET count = GREATEST(0, count - 1) WHERE day = $1 AND subject = ANY($2)', [day, buckets.map((b) => b.subject)]); },
    };
  }

  async forgetBefore(time: number): Promise<void> {
    await this.db.query('DELETE FROM usage WHERE day < $1', [new Date(time).toISOString().slice(0, 10)]);
  }

  private day(): string {
    return new Date(this.now()).toISOString().slice(0, 10);
  }
}
