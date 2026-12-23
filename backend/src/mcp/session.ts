import { createLcd, LcdDriver, models, type LcdController, type LcdModel, type Snapshot, type Trace, type Write } from '@lcd/core';

/** One tool call's effect, small enough to send to the browser and replay there. */
export interface Step {
  tool: string;
  /** Set when the step swaps the display for another model. */
  model?: string;
  writes: Write[];
}

const MAX_WRITES = 600;

/** One LCD belonging to one MCP client or one assistant request. */
export class LcdSession {
  model!: LcdModel;
  lcd!: LcdController;
  driver!: LcdDriver;
  readonly steps: Step[] = [];
  private traces: Trace[] = [];
  private written = 0;

  constructor(modelId = '16x2', snapshot?: Snapshot, private readonly limit = MAX_WRITES) {
    this.connect(modelId);
    if (snapshot) this.lcd.restore(snapshot);
  }

  connect(modelId: string): void {
    this.model = models.get(modelId);
    this.lcd = createLcd(modelId);
    this.driver = new LcdDriver(this.lcd, this.model, (write, trace) => {
      if (++this.written > this.limit) throw new Error('Too many bytes for one request. Do it in smaller parts.');
      this.steps.at(-1)?.writes.push(write);
      this.traces.push(trace);
    });
  }

  /** Runs one tool, recording every byte it sends. */
  record(tool: string, work: () => void): Trace[] {
    this.steps.push({ tool, writes: [] });
    this.traces = [];
    work();
    return this.traces;
  }

  /** Long-lived MCP sessions call this so the budget is per tool call. */
  resetBudget(): void {
    this.written = 0;
    this.steps.length = 0;
  }
}
