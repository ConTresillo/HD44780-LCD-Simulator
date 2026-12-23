import { useSyncExternalStore } from 'react';
import { COMMAND_GROUPS } from '@lcd/core';
import { movePanels } from '../motion';
import { PANEL_IDS, repair, shown, sideAfter, startOf, VIEWS, withOneSide, type Arrangement, type PanelId, type Side, type Strip, type ViewId } from './arrangement';

/**
 * There is room for the bench from 1100px, or from 800px with a mouse. Below
 * that there are tabs. styles.css uses the same test.
 */
const wide = matchMedia('((min-width: 1100px) or ((min-width: 800px) and (hover: hover)))');
/** Three columns need this much. In a smaller window one side is open at a time. */
const roomy = matchMedia('(min-width: 1100px)');

/** Under the tabs, everything has a fixed place. Panels can still be minimised. */
const TABBED: Arrangement = {
  left: ['explain', 'instructions', 'guides', 'reference'], center: ['pins', 'quick'], right: ['display', 'move', 'setup', 'characters'],
  collapsed: [], closed: [], strips: ['status', 'logs'],
};

const KEY = 'lcd-lab-layout';
interface Layout { bench: boolean; view: ViewId; now: Arrangement; /** Being dragged. */ dragging: PanelId | null }

const views = Object.keys(VIEWS) as ViewId[];
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as { view?: ViewId; views?: Record<string, unknown> }; } catch { return {}; } })();
const kept = Object.fromEntries(views.map((v) => [v, repair(saved.views?.[v], startOf(v))])) as Record<ViewId, Arrangement>;
const sides = Object.fromEntries(views.map((v) => [v, VIEWS[v].side])) as Record<ViewId, Side | null>;
let tabbed = TABBED;
let view: ViewId = saved.view && views.includes(saved.view) ? saved.view : 'learn';
let dragging: PanelId | null = null;
let held: { view: ViewId; now: Arrangement; side: Side | null } | null = null;

let state: Layout;
const listeners = new Set<() => void>();
const current = () => (!wide.matches ? tabbed : roomy.matches ? kept[view] : withOneSide(kept[view], sides[view]));
const refresh = () => { state = { bench: wide.matches, view, now: current(), dragging }; listeners.forEach((l) => l()); };
refresh();
wide.addEventListener('change', refresh);
roomy.addEventListener('change', refresh);

const seen = (a: Arrangement) => PANEL_IDS.filter((id) => a.left.includes(id) || a.center.includes(id) || a.right.includes(id));

/** Every change to the panels goes through here, so all of them move the same way. */
function apply(next: Arrangement, nextView = view, side = sideAfter(state.now, next, sides[view])): void {
  if (next === state.now && nextView === view) return;
  const leaving = seen(state.now).filter((id) => !seen(next).includes(id));
  movePanels(leaving, () => {
    view = nextView;
    if (!wide.matches) tabbed = next;
    else {
      // In a small window the closed side is about room, not a choice to remember.
      kept[view] = roomy.matches ? next : { ...next, closed: kept[view].closed };
      if (!roomy.matches) sides[view] = side;
    }
    refresh();
  }, nextView === state.view);
  if (!held && !dragging) save();
}
function save(): void {
  try { localStorage.setItem(KEY, JSON.stringify({ view, views: kept })); } catch { /* lasts for this visit */ }
}

export const getLayout = () => state;
export const useLayout = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, getLayout);
export const arrange = (change: (a: Arrangement) => Arrangement) => apply(change(state.now));
export const chooseView = (id: ViewId) => apply(kept[id], id, sides[id]);
export const resetView = () => apply(startOf(view), view, VIEWS[view].side);
export const setDragging = (id: PanelId | null) => { dragging = id; refresh(); if (!id && !held) save(); };

const toggled = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
export const toggleCollapsed = (id: PanelId) => arrange((a) => ({ ...a, collapsed: toggled(a.collapsed, id) }));
export const toggleSide = (side: 'left' | 'right') => arrange((a) => ({ ...a, closed: toggled(a.closed, side) }));
export const toggleStrip = (strip: Strip) => arrange((a) => ({ ...a, strips: toggled(a.strips, strip) }));

/** Opens panels wherever they are, or puts them back if they were hidden. */
export const bring = (...ids: PanelId[]) => arrange((a) => ids.reduce(shown, a));
export const showStrip = (strip: Strip) => arrange((a) => (a.strips.includes(strip) ? a : { ...a, strips: [...a.strips, strip] }));

/** While a guide runs, panels may be opened for it. Afterwards the learner's own layout returns. */
export function holdLayout(): void { held ??= { view, now: kept[view], side: sides[view] }; }
export function releaseLayout(): void {
  if (!held) return;
  const { now, view: was, side } = held;
  held = null;
  if (wide.matches) apply(now, was, side); else kept[was] = now;
}

/** Which panel holds a control that a guide can point at. */
export function panelOf(control: string): PanelId | null {
  if (/^(D\d|RS|RW|EN|pulse|bus|values)$/.test(control)) return 'pins';
  if (/^(text|address|demos)$/.test(control)) return 'quick';
  if (control === 'explain') return 'explain';
  if (/^(character|editor)/.test(control)) return 'characters';
  const group = COMMAND_GROUPS.find((g) => g.commands.some((c) => c.id === control));
  if (group) return group.title.toLowerCase() as PanelId;
  return /^(start|reset|init)$/.test(control) ? 'setup' : null;
}
