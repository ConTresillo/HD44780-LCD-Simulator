import { loadConfig, loadEnvFile } from './config.js';
import { openDatabase } from './database.js';
import { createApp } from './http/app.js';

loadEnvFile();
const config = loadConfig();
const db = await openDatabase(config.database);
const server = (await createApp(config, db)).listen(config.port, (error) => {
  if (error) throw error;
  console.log(`LCD Simulator on port ${config.port}, for ${config.publicUrl}`);
  console.log(`  database: ${config.database.url ? 'Postgres' : 'on this computer (set DATABASE_URL for Neon)'}`);
  console.log(`  assistant: ${config.llm.enabled ? `${config.llm.model} at ${new URL(config.llm.baseUrl).host}` : 'practice mode (set LLM_API_KEY for the real one)'}`);
  console.log(`  Jev guard: ${config.jev.apiKey ? config.jev.model : 'off (set TYPESAFE_API_KEY)'}`);
  console.log(`  sign-in by email: ${config.neonAuthUrl ? 'on' : 'off (set NEON_AUTH_URL)'}`);
  if (config.neonAuthUrl && config.adminEmails.length === 0) console.log('  nobody can open the admin page (set ADMIN_EMAILS)');
  if (config.devLogin) console.log('  dev sign-in is ON');
});

/** Hosts send this before replacing the server. Finish what is running, then close the database cleanly. */
const stop = () => {
  server.close(() => { void db.close().finally(() => process.exit(0)); });
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 8000).unref();
};
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
