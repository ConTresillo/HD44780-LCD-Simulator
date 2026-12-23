import { normalise, type GuardPipeline } from '../guards/guard.js';
import type { Step } from '../mcp/session.js';
import type { Live } from './streamed.js';

/** What the page is told while a question is being answered. The full answer follows and has the last word. */
export type AnswerEvent =
  /** More words. `fresh` means they replace the ones before. */
  | { type: 'text'; text: string; fresh?: true }
  | { type: 'preparing'; tool: string }
  | { type: 'tool'; tool: string; failed: boolean; steps: Step[] };

/** Lets words through as the model writes them, but only once the output guards have seen them. */
export class LiveAnswer implements Live {
  private raw = '';
  private sent = 0;
  private fresh = false;
  private held = false;

  constructor(private readonly emit: (event: AnswerEvent) => void, private readonly guards: GuardPipeline, private readonly limit: number) {}

  /** The next words belong to a new reply. */
  restart(): void {
    this.fresh ||= this.sent > 0;
    this.raw = '';
    this.sent = 0;
  }

  tool(name: string): void { this.emit({ type: 'preparing', tool: name.slice(0, 60) }); }

  async text(delta: string): Promise<void> {
    if (this.held || this.sent >= this.limit || !this.guards.canStream) return;
    this.raw += delta;
    const clean = normalise(this.raw);
    // The word still being written stays back: half a key does not look like a key yet.
    const ready = Math.min(this.limit, clean.search(/\s\S*$/));
    if (ready <= this.sent) return;
    if (await this.guards.inspect(clean, 'output', true)) { this.held = true; return; }
    this.emit({ type: 'text', text: clean.slice(this.sent, ready), ...(this.fresh ? { fresh: true } : {}) });
    this.fresh = false;
    this.sent = ready;
  }
}
