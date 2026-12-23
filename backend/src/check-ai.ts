/** npm run check-ai [model]: asks a model one real question, so a wrong key or name shows up here and not on the site. */
import { CHECK_QUESTION, checkModel } from './assistant/check.js';
import { loadConfig, loadEnvFile } from './config.js';

loadEnvFile();
const { llm } = loadConfig({ ...process.env, NODE_ENV: '' });
if (!llm.enabled) {
  console.error('No AI is set up. Put LLM_API_KEY in backend/.env first.');
  process.exit(1);
}
const model = process.argv[2] ?? llm.model;
console.log(`Asking ${model} at ${new URL(llm.baseUrl).host}: "${CHECK_QUESTION}"`);
const check = await checkModel({ ...llm, model });
if (check.reply) console.log(`  reply:  ${check.reply}`);
console.log(`  tools:  ${check.tools.join(', ') || 'none'}\n  screen: ${check.screen.map((line) => `[${line}]`).join(' ')}\n  ${(check.millis / 1000).toFixed(1)} s, ${check.tokens} tokens`);
if (check.detail) console.log(`  ${check.detail}`);
console.log(check.verdict);
process.exitCode = check.works ? 0 : 1;
