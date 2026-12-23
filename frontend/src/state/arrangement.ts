/**
 * Where the panels are, as plain data. Nothing here touches the page, so it can
 * be tested on its own. To add a panel: name it here and give it a component
 * in panels/registry.tsx.
 */
export const COLUMNS = ['left', 'center', 'right'] as const;
export type Column = (typeof COLUMNS)[number];
export type Side = 'left' | 'right';
export const SIDES: readonly Side[] = ['left', 'right'];

/** Every panel, with the column it goes to when brought back. */
export const PANELS = {
  explain: { title: 'What this byte does', home: 'left' },
  instructions: { title: 'All instructions', home: 'left' },
  guides: { title: 'Step-by-step guides', home: 'left' },
  reference: { title: 'Pins and display', home: 'left' },
  pins: { title: 'Pins', home: 'center' },
  quick: { title: 'Text and demos', home: 'center' },
  display: { title: 'Display', home: 'right' },
  move: { title: 'Move', home: 'right' },
  setup: { title: 'Setup', home: 'right' },
  characters: { title: 'Custom characters', home: 'right' },
} as const satisfies Record<string, { title: string; home: Column }>;
export type PanelId = keyof typeof PANELS;
export const PANEL_IDS = Object.keys(PANELS) as PanelId[];

/** Fixed strips that can be shown or hidden, but not moved. */
export const STRIPS = { status: 'Chip status', logs: 'Logs bar' } as const;
export type Strip = keyof typeof STRIPS;

export interface Arrangement extends Record<Column, PanelId[]> {
  collapsed: PanelId[];
  /** Side columns pushed out of the way. */
  closed: Side[];
  strips: Strip[];
}

export const VIEWS = {
  learn: { name: 'Learn', about: 'Guides, the pins, and what each byte does', side: 'left',
    start: { left: ['guides', 'reference'], center: ['pins'], right: ['explain', 'instructions'], collapsed: ['reference', 'instructions'], closed: [], strips: [] } },
  write: { name: 'Write', about: 'Just the screen, text and quick commands', side: 'right',
    start: { left: [], center: ['quick'], right: ['display', 'move', 'characters'], collapsed: ['characters'], closed: [], strips: [] } },
  bench: { name: 'Full bench', about: 'Everything at once', side: 'right',
    start: { left: ['instructions', 'explain', 'guides', 'reference'], center: ['pins', 'quick'], right: ['display', 'move', 'setup', 'characters'], collapsed: ['guides', 'reference'], closed: [], strips: ['status', 'logs'] } },
} as const satisfies Record<string, { name: string; about: string; /** Open first where only one side fits. */ side: Side; start: unknown }>;
export type ViewId = keyof typeof VIEWS;
export const startOf = (view: ViewId): Arrangement => structuredClone(VIEWS[view].start) as unknown as Arrangement;

export const columnOf = (a: Arrangement, id: PanelId): Column | undefined => COLUMNS.find((c) => a[c].includes(id));

export function remove(a: Arrangement, id: PanelId): Arrangement {
  const column = columnOf(a, id);
  return column ? { ...a, [column]: a[column].filter((p) => p !== id) } : a;
}

/** Puts a panel at a place in a column, and opens that column. `index` counts the other panels only. */
export function place(a: Arrangement, id: PanelId, column: Column, index = Infinity): Arrangement {
  const without = remove(a, id);
  const list = [...without[column]];
  list.splice(Math.max(0, Math.min(index, list.length)), 0, id);
  return { ...without, [column]: list, closed: a.closed.filter((s) => s !== column) };
}

/** One step with an arrow key. Returns the same arrangement when there is nowhere to go. */
export function step(a: Arrangement, id: PanelId, key: string): Arrangement {
  const column = columnOf(a, id);
  if (!column) return a;
  const at = a[column].indexOf(id);
  if (key === 'ArrowUp') return at > 0 ? place(a, id, column, at - 1) : a;
  if (key === 'ArrowDown') return at < a[column].length - 1 ? place(a, id, column, at + 1) : a;
  const next = COLUMNS[COLUMNS.indexOf(column) + (key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : NaN)];
  return next ? place(a, id, next, at) : a;
}

/** Where there is only room for one side at a time, the other is closed. */
export const withOneSide = (a: Arrangement, side: Side | null): Arrangement => ({ ...a, closed: SIDES.filter((s) => s !== side) });

/** Which side is open after a change: the one just opened wins, and closing the open one leaves none. */
export function sideAfter(before: Arrangement, after: Arrangement, side: Side | null): Side | null {
  const opened = SIDES.find((s) => before.closed.includes(s) && !after.closed.includes(s));
  return opened ?? (side && after.closed.includes(side) ? null : side);
}

/** Makes sure a panel can be seen: in a column, open, and not minimised. */
export function shown(a: Arrangement, id: PanelId): Arrangement {
  const column = columnOf(a, id);
  const placed = column ? a : place(a, id, PANELS[id].home);
  const at = column ?? PANELS[id].home;
  if (placed === a && !a.collapsed.includes(id) && !a.closed.includes(at as Side)) return a;
  return { ...placed, collapsed: placed.collapsed.filter((p) => p !== id), closed: placed.closed.filter((s) => s !== at) };
}

/** Saved data can be old or edited by hand: keep what still makes sense, each panel once. */
export function repair(saved: unknown, fallback: Arrangement): Arrangement {
  if (typeof saved !== 'object' || saved === null) return fallback;
  const from = saved as Record<string, unknown>;
  const list = <T extends string>(key: string, allowed: readonly T[]): T[] =>
    Array.isArray(from[key]) ? [...new Set(from[key] as T[])].filter((v) => allowed.includes(v)) : [];
  const used = new Set<PanelId>();
  const columns = Object.fromEntries(COLUMNS.map((c) => [c, list(c, PANEL_IDS).filter((p) => !used.has(p) && used.add(p))])) as Record<Column, PanelId[]>;
  return { ...columns, collapsed: list('collapsed', PANEL_IDS), closed: list('closed', ['left', 'right']), strips: list('strips', Object.keys(STRIPS) as Strip[]) };
}
