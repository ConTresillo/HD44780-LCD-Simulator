import { z } from 'zod';
import type { Identity } from './users.js';

/** Sign-in with a code sent by email. */
export interface EmailCodes {
  send(email: string): Promise<void>;
  /** Who the code belongs to, or null when it is wrong, old or used up. */
  verify(email: string, code: string): Promise<Identity | null>;
}

const Reply = z.object({ user: z.object({ id: z.string(), email: z.string(), name: z.string().nullish() }) });
const REFUSED = new Set(['INVALID_OTP', 'OTP_EXPIRED', 'TOO_MANY_ATTEMPTS']);

/**
 * Neon Auth makes, emails and checks the codes. Only the server talks to it, and
 * it is asked once per sign-in: after that our own session cookie takes over.
 */
export class NeonEmailCodes implements EmailCodes {
  constructor(private readonly baseUrl: string, private readonly origin: string) {}

  async send(email: string): Promise<void> {
    const response = await this.post('/email-otp/send-verification-otp', { email, type: 'sign-in' });
    if (!response.ok) throw new Error(`Neon Auth could not send a code: ${response.status} ${await response.text()}`);
  }

  async verify(email: string, code: string): Promise<Identity | null> {
    const response = await this.post('/sign-in/email-otp', { email, otp: code });
    const body: unknown = await response.json().catch(() => null);
    if (response.ok) {
      const { user } = Reply.parse(body);
      // The code proves who reads this one address, and nothing else. An answer about any other
      // address is refused, and the account hangs on the address and not on Neon's id for it,
      // so a mistake or a hole in the sign-in service cannot open somebody else's account.
      if (user.email.toLowerCase() !== email) throw new Error('Neon Auth answered for a different address');
      return { provider: 'email', providerId: email, email, emailVerified: true, name: user.name || email.split('@')[0]! };
    }
    const reason = z.object({ code: z.string() }).safeParse(body).data?.code ?? '';
    if (REFUSED.has(reason)) return null;
    throw new Error(`Neon Auth could not check a code: ${response.status} ${reason}`);
  }

  private post(path: string, body: object): Promise<Response> {
    return fetch(this.baseUrl + path, {
      method: 'POST', signal: AbortSignal.timeout(10_000),
      // Neon Auth only answers requests that name a trusted site.
      headers: { 'Content-Type': 'application/json', Origin: this.origin }, body: JSON.stringify(body),
    });
  }
}
