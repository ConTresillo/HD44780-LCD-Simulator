import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Config } from '../config.js';
import type { Identity } from './users.js';

/** One "Sign in with ..." option. Add a provider by implementing this and listing it below. */
export interface SignInProvider {
  id: string;
  label: string;
  authorizeUrl(state: string, verifier: string): string;
  identify(code: string, verifier: string): Promise<Identity>;
}

interface Settings {
  id: string;
  label: string;
  authorize: string;
  token: string;
  scope: string;
  profile(get: (url: string) => Promise<unknown>): Promise<Omit<Identity, 'provider'>>;
}

const TokenReply = z.object({ access_token: z.string() });

class OAuthProvider implements SignInProvider {
  readonly id: string;
  readonly label: string;
  private readonly redirectUri: string;

  constructor(
    private readonly settings: Settings,
    private readonly client: { clientId: string; clientSecret: string },
    publicUrl: string,
  ) {
    this.id = settings.id;
    this.label = settings.label;
    this.redirectUri = `${publicUrl}/api/auth/${settings.id}/callback`;
  }

  authorizeUrl(state: string, verifier: string): string {
    return `${this.settings.authorize}?${new URLSearchParams({
      client_id: this.client.clientId, redirect_uri: this.redirectUri, response_type: 'code', scope: this.settings.scope, state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    })}`;
  }

  async identify(code: string, verifier: string): Promise<Identity> {
    const signal = AbortSignal.timeout(10_000);
    const reply = await fetch(this.settings.token, {
      method: 'POST', signal, headers: { Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: this.redirectUri,
        client_id: this.client.clientId, client_secret: this.client.clientSecret,
      }),
    });
    const { access_token } = TokenReply.parse(await reply.json());
    const get = async (url: string) => {
      const response = await fetch(url, { signal, headers: { Authorization: `Bearer ${access_token}`, 'User-Agent': 'lcd-lab' } });
      if (!response.ok) throw new Error(`${this.id} profile request failed: ${response.status}`);
      return response.json();
    };
    return { provider: this.id, ...(await this.settings.profile(get)) };
  }
}

const GOOGLE: Settings = {
  id: 'google', label: 'Google', scope: 'openid email profile',
  authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  async profile(get) {
    const me = z.object({ sub: z.string(), email: z.string(), email_verified: z.boolean().default(false), name: z.string().optional() })
      .parse(await get('https://openidconnect.googleapis.com/v1/userinfo'));
    return { providerId: me.sub, email: me.email, emailVerified: me.email_verified, name: me.name ?? me.email };
  },
};

const GITHUB: Settings = {
  id: 'github', label: 'GitHub', scope: 'read:user user:email',
  authorize: 'https://github.com/login/oauth/authorize',
  token: 'https://github.com/login/oauth/access_token',
  async profile(get) {
    const me = z.object({ id: z.number(), login: z.string(), name: z.string().nullish() }).parse(await get('https://api.github.com/user'));
    const emails = z.array(z.object({ email: z.string(), primary: z.boolean(), verified: z.boolean() }))
      .parse(await get('https://api.github.com/user/emails'));
    const primary = emails.find((e) => e.primary);
    return { providerId: String(me.id), email: primary?.email ?? '', emailVerified: primary?.verified ?? false, name: me.name || me.login };
  },
};

export function configuredProviders(config: Config): SignInProvider[] {
  return [{ settings: GOOGLE, client: config.oauth.google }, { settings: GITHUB, client: config.oauth.github }]
    .filter(({ client }) => client.clientId && client.clientSecret)
    .map(({ settings, client }) => new OAuthProvider(settings, client, config.publicUrl));
}
