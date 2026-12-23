/** A small id -> item registry, shared by LCD models and controller chips. */
export class Registry<T> {
  private readonly items = new Map<string, T>();
  constructor(private readonly kind: string) {}

  register(id: string, item: T): void {
    if (this.items.has(id)) throw new Error(`${this.kind} "${id}" is already registered`);
    this.items.set(id, item);
  }

  has(id: string): boolean {
    return this.items.has(id);
  }

  get(id: string): T {
    const item = this.items.get(id);
    if (!item) throw new Error(`Unknown ${this.kind} "${id}". Known: ${[...this.items.keys()].join(', ')}`);
    return item;
  }

  list(): T[] {
    return [...this.items.values()];
  }
}
