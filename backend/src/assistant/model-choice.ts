import { withModels, type Config } from '../config.js';
import type { Database } from '../database.js';
import { OpenAiCompatibleModel, type ChatModel } from './model.js';

const KEY = 'llm_model';

/** The model the site uses: the one an admin picked, otherwise the one in LLM_MODEL. A new pick counts from the next call on. */
export class ModelChoice implements ChatModel {
  readonly practice = false;
  private settings: Config['llm'];
  private chat: ChatModel;

  private constructor(private readonly db: Database, private readonly configured: Config['llm'], picked?: string) {
    this.settings = picked ? withModels(configured, [picked]) : configured;
    this.chat = new OpenAiCompatibleModel(this.settings);
  }

  static async load(db: Database, configured: Config['llm']): Promise<ModelChoice> {
    const [row] = await db.query<{ value: string }>('SELECT value FROM meta WHERE key = $1', [KEY]);
    return new ModelChoice(db, configured, row?.value);
  }

  get model(): string { return this.settings.model; }
  /** The one LLM_MODEL names. */
  get usual(): string { return this.configured.model; }

  async pick(model: string): Promise<void> {
    if (model === this.usual) await this.db.query('DELETE FROM meta WHERE key = $1', [KEY]);
    else await this.db.query('INSERT INTO meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [KEY, model]);
    this.settings = model === this.usual ? this.configured : withModels(this.configured, [model]);
    this.chat = new OpenAiCompatibleModel(this.settings);
  }

  complete(...args: Parameters<ChatModel['complete']>): ReturnType<ChatModel['complete']> {
    return this.chat.complete(...args);
  }
}
