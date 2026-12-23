import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const text = z.string().trim().default('');
const flag = z.stringbool().default(false);
const count = (fallback: number) => z.coerce.number().int().min(0).default(fallback);

const Env = z.object({
  NODE_ENV: text,
  PORT: count(3000),
  PUBLIC_URL: z.url().optional(),
  /** Set by Render, so the address does not have to be typed in. */
  RENDER_EXTERNAL_URL: text,
  DATABASE_URL: text,
  DATABASE_FOLDER: z.string().default('./data/postgres'),
  LOG_RETENTION_DAYS: count(30),
  TRUST_PROXY: count(0),
  CLIENT_IP_HEADER: text,
  LLM_API_KEY: text,
  GROQ_API_KEY: text,
  LLM_BASE_URL: z.url().default('https://api.groq.com/openai/v1'),
  LLM_MODEL: z.string().default('openai/gpt-oss-120b'),
  TYPESAFE_API_KEY: text,
  JEV_MODEL: z.string().default('jev-latest'),
  JEV_REQUIRED: flag,
  QUOTA_GUEST: count(20),
  QUOTA_MEMBER: count(30),
  QUOTA_VERIFIED: count(50),
  QUOTA_ADMIN: count(500),
  QUOTA_GUEST_NETWORK: count(60),
  QUOTA_SITE: count(2000),
  GOOGLE_CLIENT_ID: text,
  GOOGLE_CLIENT_SECRET: text,
  GITHUB_CLIENT_ID: text,
  GITHUB_CLIENT_SECRET: text,
  NEON_AUTH_URL: z.union([z.literal(''), z.url()]).default(''),
  ADMIN_EMAILS: text,
  AUTH_DEV_LOGIN: flag,
});

export type Config = ReturnType<typeof loadConfig>;

export function loadConfig(source: Record<string, string | undefined> = process.env) {
  // An empty line in .env means "not set", so the default applies.
  const set = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v.trim() !== ''));
  const env = Env.parse(set);
  const production = env.NODE_ENV === 'production';
  const onRender = env.RENDER_EXTERNAL_URL !== '';
  if (production && !env.DATABASE_URL) throw new Error('Set DATABASE_URL to a Postgres address (Neon gives you one).');
  const publicUrl = new URL(env.PUBLIC_URL ?? (env.RENDER_EXTERNAL_URL || 'http://localhost:5173'));
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(publicUrl.hostname);
  return {
    port: env.PORT,
    publicUrl: publicUrl.origin,
    secureCookies: publicUrl.protocol === 'https:',
    database: { url: env.DATABASE_URL, folder: path.resolve(root, env.DATABASE_FOLDER) },
    webRoot: path.resolve(root, '../frontend/dist'),
    retentionDays: env.LOG_RETENTION_DAYS,
    trustProxy: env.TRUST_PROXY,
    /** The header in which the host passes on the visitor's address, if it has one. */
    clientIpHeader: env.CLIENT_IP_HEADER || (onRender ? 'cf-connecting-ip' : ''),
    llm: { apiKey: env.LLM_API_KEY || env.GROQ_API_KEY, baseUrl: env.LLM_BASE_URL.replace(/\/$/, ''), model: env.LLM_MODEL },
    jev: { apiKey: env.TYPESAFE_API_KEY, model: env.JEV_MODEL, required: env.JEV_REQUIRED },
    quota: {
      roles: { guest: env.QUOTA_GUEST, member: env.QUOTA_MEMBER, verified: env.QUOTA_VERIFIED, admin: env.QUOTA_ADMIN, blocked: 0 },
      guestNetwork: env.QUOTA_GUEST_NETWORK,
      site: env.QUOTA_SITE,
    },
    oauth: {
      google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
      github: { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET },
    },
    neonAuthUrl: env.NEON_AUTH_URL.replace(/\/$/, ''),
    adminEmails: env.ADMIN_EMAILS.toLowerCase().split(',').map((e) => e.trim()).filter(Boolean),
    devLogin: env.AUTH_DEV_LOGIN && !production && local,
  };
}

export function loadEnvFile(): void {
  dotenv.config({ path: path.join(root, '.env'), quiet: true });
}
