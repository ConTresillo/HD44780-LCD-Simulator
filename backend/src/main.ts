import { loadConfig, loadEnvFile } from './config.js';
import { openDatabase } from './database.js';
import { createApp } from './http/app.js';

loadEnvFile();
const config = loadConfig();
createApp(config, openDatabase(config.databasePath)).listen(config.port, (error) => {
  if (error) throw error;
  console.log(`LCD Simulator API on http://localhost:${config.port}`);
  console.log(`  assistant: ${config.llm.apiKey ? config.llm.model : 'practice mode (set LLM_API_KEY for the real one)'}`);
  console.log(`  Jev guard: ${config.jev.apiKey ? config.jev.model : 'off (set TYPESAFE_API_KEY)'}`);
  if (config.devLogin) console.log('  dev sign-in is ON');
});
