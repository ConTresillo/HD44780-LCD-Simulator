/** Asks the configured model one real question, so a wrong key or model shows up here and not on the site. */
import { createLcd } from '@lcd/core';
import { Assistant, SYSTEM_PROMPT } from './assistant/assistant.js';
import { OpenAiCompatibleModel } from './assistant/model.js';
import { loadConfig, loadEnvFile } from './config.js';
import { GuardPipeline } from './guards/guard.js';
import { injectionGuard, leakGuard } from './guards/patterns.js';

loadEnvFile();
const { llm } = loadConfig({ ...process.env, NODE_ENV: '' });
if (!llm.enabled) {
  console.error('No AI is set up. Put LLM_API_KEY in backend/.env first.');
  process.exit(1);
}
console.log(`Asking ${llm.model} at ${new URL(llm.baseUrl).host} to write HELLO on line 2...`);
const used = { tools: [] as string[], tokens: 0 };
const assistant = new Assistant(new OpenAiCompatibleModel(llm), new GuardPipeline([injectionGuard, leakGuard(SYSTEM_PROMPT)]), {
  add: async ({ tools, tokens }) => { Object.assign(used, { tools: tools.map((t) => t.name + (t.failed ? ' (refused)' : '')), tokens }); },
  recent: async () => [],
});
const { outcome, reply, steps } = await assistant.ask({
  who: { subject: 'check', role: 'admin' } as Parameters<Assistant['ask']>[0]['who'],
  conversation: 'check', message: 'Write HELLO on line 2', model: '16x2', snapshot: createLcd('16x2').snapshot(),
});
const typed = steps.flatMap((s) => s.writes).filter((w) => w.rs).map((w) => String.fromCharCode(w.byte)).join('');
const works = outcome === 'answered' && typed.includes('HELLO');
console.log(`  reply:  ${reply}\n  tools:  ${used.tools.join(', ') || 'none'}\n  tokens: ${used.tokens}`);
console.log(works ? 'It works.' : outcome === 'answered' ? 'It answered but did not write HELLO. Try a model that supports tool calling.' : 'It did not work.');
process.exitCode = works ? 0 : 1;
