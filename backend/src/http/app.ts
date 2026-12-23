import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import { NeonEmailCodes } from '../accounts/email-codes.js';
import { configuredProviders } from '../accounts/providers.js';
import { Quota } from '../accounts/quota.js';
import { can } from '../accounts/roles.js';
import { Users } from '../accounts/users.js';
import { Assistant, SYSTEM_PROMPT } from '../assistant/assistant.js';
import { Interactions } from '../assistant/interactions.js';
import { ModelChoice } from '../assistant/model-choice.js';
import type { ChatModel } from '../assistant/model.js';
import { PracticeModel } from '../assistant/practice-model.js';
import type { Config } from '../config.js';
import { databaseSecret, type Database } from '../database.js';
import { GuardPipeline, type Guard } from '../guards/guard.js';
import { JevGuard } from '../guards/jev.js';
import { injectionGuard, leakGuard } from '../guards/patterns.js';
import { mcpRouter } from '../mcp/http.js';
import { adminRoutes } from './admin-routes.js';
import { assistantRoutes, MAX_MESSAGE } from './assistant-routes.js';
import { authRoutes } from './auth-routes.js';
import { Identify, perMinute, sameOrigin } from './context.js';

/** Wires everything together. This is the only place that picks concrete classes. */
export async function createApp(config: Config, db: Database, overrides: { chat?: ChatModel; guards?: Guard[] } = {}) {
  const users = new Users(db, config.adminEmails);
  const interactions = new Interactions(db);
  const quota = new Quota(db, config.quota);
  const identify = new Identify(users, await databaseSecret(db), config.secureCookies, config.clientIpHeader);
  const providers = configuredProviders(config);
  const codes = config.neonAuthUrl ? new NeonEmailCodes(config.neonAuthUrl, config.publicUrl) : null;
  const guards = overrides.guards ?? [injectionGuard, leakGuard(SYSTEM_PROMPT), ...(config.jev.apiKey ? [new JevGuard(config.jev)] : [])];
  const choice = config.llm.enabled ? await ModelChoice.load(db, config.llm) : null;
  const chat = overrides.chat ?? choice ?? new PracticeModel();
  const assistant = new Assistant(chat, new GuardPipeline(guards), interactions);

  const forget = () => {
    const cutoff = Date.now() - config.retentionDays * 24 * 60 * 60 * 1000;
    Promise.all([interactions.forgetBefore(cutoff), quota.forgetBefore(cutoff)])
      .catch((error: Error) => console.error('[server] could not clear old records:', error.message));
  };
  forget();
  setInterval(forget, 6 * 60 * 60 * 1000).unref();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
      ...(config.secureCookies ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
    });
    next();
  });

  const mcpOrigin = (req: Request, res: Response, next: NextFunction) => {
    // Desktop clients send no Origin. A browser page that does must be ours.
    const origin = req.get('origin');
    if (!origin || origin === config.publicUrl) return next();
    res.status(403).json({ error: 'Origin not allowed.' });
  };
  app.use('/mcp', mcpOrigin, perMinute(120, (req) => identify.network(req)), express.json({ limit: '64kb' }), mcpRouter((req) => identify.network(req)));

  const api = express.Router();
  api.get('/health', (_req, res) => { res.json({ ok: true }); });
  // Every call below reads the database. A whole classroom behind one address fits in this.
  api.use(perMinute(600, (req) => identify.network(req)));
  api.use(sameOrigin(config.publicUrl), express.json({ limit: '32kb' }), identify.middleware);
  api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.get('/me', async (_req, res) => {
    const { who } = res.locals;
    res.json({
      role: who.role, name: who.name, email: who.email, signedIn: who.userId !== null, isAdmin: can(who.role, 'admin:read'),
      quota: await quota.status(who), maxMessage: MAX_MESSAGE, practiceMode: assistant.practice,
      retentionDays: config.retentionDays, providers: providers.map(({ id, label }) => ({ id, label })), emailCodes: codes !== null, devLogin: config.devLogin,
    });
  });
  api.use('/auth', authRoutes(providers, users, identify, { devLogin: config.devLogin, codes }));
  api.use('/assistant', assistantRoutes(assistant, quota, identify));
  api.use('/admin', adminRoutes(users, interactions, config.llm, choice));
  api.use((_req, res) => { res.status(404).json({ error: 'Not found.' }); });
  app.use('/api', api);

  if (existsSync(config.webRoot)) {
    app.use(express.static(config.webRoot, { setHeaders: (res, file) => { if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); } }));
    app.get(['/admin'], (_req, res) => { res.sendFile('index.html', { root: config.webRoot }); });
  }

  app.use((error: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof ZodError) return void res.status(400).json({ error: error.issues[0]?.message ?? 'Invalid request.' });
    if (error.status && error.status < 500) return void res.status(error.status).json({ error: 'Invalid request.' });
    console.error('[server]', error);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });
  return app;
}
