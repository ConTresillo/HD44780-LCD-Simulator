import {
  createLcd, LcdDriver, models, runScript,
  type BusPins, type Decoded, type LcdController, type LcdModel, type LcdView, type Snapshot, type Trace, type Write,
} from '@lcd/core';

export interface HistoryEntry extends Trace { id: number; at: number }

export interface SimulatorState {
  model: LcdModel;
  pins: BusPins;
  /** The EN line. Every control and pin that shows it reads it here. */
  enable: boolean;
  /** How many times EN has fallen, so all of them flash together. */
  pulses: number;
  view: LcdView;
  /** What pulsing E would do right now. */
  preview: Decoded;
  /** The byte being explained: whatever the pointer is on, otherwise the pins. */
  shown: { pins: BusPins; decoded: Decoded; hint: boolean };
  history: HistoryEntry[];
  canUndo: boolean;
  busy: boolean;
}

const HISTORY = 300;
const UNDO = 50;
const REPLAY_MS = 70;
/** Long enough that crossing a key on the way somewhere else changes nothing. */
const HINT_IN_MS = 70;
const HINT_OUT_MS = 140;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The LCD on the bench. All UI goes through here, and the display runs in the
 * browser, so everything except the tutor works without a server.
 */
export class Simulator {
  private lcd!: LcdController;
  private driver!: LcdDriver;
  private pins: BusPins = { data: 0, rs: false, rw: false };
  private enable = false;
  private pulses = 0;
  private hinted: { rs: boolean; byte: number } | null = null;
  private history: HistoryEntry[] = [];
  private undoStack: { model: string; snapshot: Snapshot }[] = [];
  private nextId = 1;
  private running: AbortController | null = null;
  private state!: SimulatorState;
  private readonly listeners = new Set<() => void>();

  constructor(modelId: string) {
    this.connect(modelId);
    this.publish();
  }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getState = () => this.state;
  snapshot = () => this.lcd.snapshot();
  lcdForReading = (): Pick<LcdController, 'view'> => this.lcd;

  setModel(modelId: string): void {
    this.stop();
    this.remember();
    this.connect(modelId);
    this.publish();
  }

  setPins(change: Partial<BusPins>): void {
    this.pins = { ...this.pins, ...change };
    this.publish();
  }

  /** Explain a byte everywhere without touching the pins. null goes back to the pins. */
  hint(byte: number | null, rs = false): void {
    clearTimeout(this.hintTimer);
    if (byte === (this.hinted?.byte ?? null) && rs === (this.hinted?.rs ?? false)) return;
    this.hinted = byte === null ? null : { rs, byte };
    this.publish();
  }

  /** The same for a pointer passing over things: waits a moment, so sweeping across the page stays calm. */
  hintSoon(byte: number | null, rs = false): void {
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => this.hint(byte, rs), byte === null ? HINT_OUT_MS : HINT_IN_MS);
  }
  private hintTimer?: ReturnType<typeof setTimeout>;

  /** Raising EN does nothing yet. Letting it fall is what makes the chip read the pins. */
  setEnable(high: boolean): void {
    if (high === this.enable) return;
    if (!high) return this.pulse();
    this.enable = true;
    this.publish();
  }

  /** EN goes back down without the chip reading, for a press that slid off the button. */
  releaseEnable(): void { this.enable = false; this.publish(); }

  /** A whole pulse, or the end of one already started. */
  pulse(): void {
    this.enable = false;
    this.remember();
    this.record(this.lcd.pulse(this.pins));
    this.publish();
  }

  /** Runs a friendly operation at once, showing its last byte on the pins. */
  act(work: (lcd: LcdDriver) => void): void {
    this.stop();
    this.remember();
    this.enable = false;
    work(this.driver);
    this.publish();
  }

  async script(source: string): Promise<void> {
    await this.whileRunning((signal) => runScript(source, this.driver, signal));
  }

  /** Plays back the tutor's bytes slowly enough to watch the pins change. */
  async replay(steps: AsyncIterable<{ model?: string; writes: Write[] }>): Promise<void> {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    await this.whileRunning(async (signal) => {
      for await (const { model, writes } of steps) {
        if (signal.aborted) return;
        const pace = still ? 0 : Math.min(REPLAY_MS, 4000 / Math.max(1, writes.length));
        if (model) { this.connect(model); this.publish(); }
        for (const { rs, byte } of writes) {
          if (signal.aborted) return;
          this.driver.send(rs, byte);
          if (pace) { this.publish(); await wait(pace); }
        }
        this.publish();
      }
    });
  }

  stop(): void { this.running?.abort(); this.running = null; }

  undo(): void {
    const last = this.undoStack.pop();
    if (!last) return;
    this.stop();
    if (last.model !== this.state.model.id) this.connect(last.model);
    this.lcd.restore(last.snapshot);
    this.view = null;
    this.publish();
  }

  reset(): void {
    this.stop();
    this.remember();
    this.lcd.reset();
    this.enable = false;
    this.view = null;
    this.pins = { data: 0, rs: false, rw: false };
    this.publish();
  }

  private connect(modelId: string): void {
    this.model = models.get(modelId);
    this.enable = false;
    this.lcd = createLcd(modelId);
    this.view = null;
    this.driver = new LcdDriver(this.lcd, this.model, ({ rs, byte }, trace) => {
      this.pins = { data: byte, rs, rw: false };
      this.record(trace);
      // Scripts pause between bytes, so show progress on the next frame.
      if (this.running) this.schedule();
    });
  }

  private model!: LcdModel;
  private frame = 0;
  private schedule(): void {
    if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.publish(); });
  }

  private async whileRunning(work: (signal: AbortSignal) => Promise<void>): Promise<void> {
    this.stop();
    this.remember();
    const run = this.running = new AbortController();
    this.publish();
    try {
      await work(run.signal);
    } finally {
      if (this.running === run) this.running = null;
      this.publish();
    }
  }

  private remember(): void {
    this.undoStack = [...this.undoStack.slice(1 - UNDO), { model: this.model.id, snapshot: this.lcd.snapshot() }];
  }

  /** Kept until the chip changes, so moving pins or the pointer redraws nothing that shows the chip. */
  private view: LcdView | null = null;

  private record(trace: Trace): void {
    this.pulses++;
    this.view = null;
    this.history = [{ ...trace, id: this.nextId++, at: Date.now() }, ...this.history].slice(0, HISTORY);
  }

  private publish(): void {
    const preview = this.lcd.preview(this.pins);
    const h = this.hinted;
    this.state = {
      model: this.model, pins: this.pins, enable: this.enable, pulses: this.pulses, view: (this.view ??= this.lcd.view()), preview,
      shown: h ? { pins: { data: h.byte, rs: h.rs, rw: false }, decoded: this.lcd.explain(h.rs, h.byte), hint: true } : { pins: this.pins, decoded: preview, hint: false },
      history: this.history, canUndo: this.undoStack.length > 0, busy: this.running !== null,
    };
    this.listeners.forEach((l) => l());
  }

  ddramByte = (address: number) => this.lcd.ddramByte(address);
}
