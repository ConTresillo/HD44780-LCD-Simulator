/** A list that can be read while it is still being added to. */
export class Feed<T> implements AsyncIterable<T> {
  private readonly items: T[] = [];
  private ended = false;
  private wake = () => {};

  add(...items: T[]): void { this.items.push(...items); this.wake(); }
  end(): void { this.ended = true; this.wake(); }

  async *[Symbol.asyncIterator](): AsyncGenerator<T> {
    for (;;) {
      while (this.items.length) yield this.items.shift()!;
      if (this.ended) return;
      await new Promise<void>((resolve) => { this.wake = resolve; });
    }
  }
}
