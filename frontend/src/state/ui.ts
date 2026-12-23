import { useSyncExternalStore } from 'react';
import { bring, getLayout, panelOf, showStrip } from './layout';

export type Tab = 'pins' | 'text' | 'decode' | 'guide' | 'controls' | 'logs';
export type Left = 'decode' | 'guide';
interface Ui { tab: Tab; left: Left; logsOpen: boolean; slot: number | null; chat: boolean }

/** Which parts of the page are open. A small store, so a guide can open what it points at. */
let state: Ui = { tab: 'pins', left: 'decode', logsOpen: false, slot: null, chat: false };
const listeners = new Set<() => void>();

export function setUi(change: Partial<Ui>): void {
  if (Object.entries(change).every(([k, v]) => state[k as keyof Ui] === v)) return;
  state = { ...state, ...change };
  listeners.forEach((l) => l());
}
export const useUi = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state);

export function showTab(tab: Tab): void {
  setUi({ tab, ...(tab === 'decode' || tab === 'guide' ? { left: tab } : {}), ...(tab === 'logs' ? { logsOpen: true } : {}) });
}

const HUB = /^(D\d|RS|RW|EN|pulse|bus|values)$/;
const TEXT = /^(text|address|demos)$/;

/** Opens whatever holds a control, so it can be pointed at. */
export function reveal(control: string): void {
  if (control === 'screen') return;
  if (getLayout().bench) {
    const panel = panelOf(control);
    if (panel) bring(panel);
    else if (control === 'status' || control === 'logs') showStrip(control);
    if (control === 'logs') setUi({ logsOpen: true });
    if (control !== 'editor') setUi({ slot: null });
    return;
  }
  if (control === 'status') return;
  const inside = panelOf(control);
  if (inside) bring(inside);
  if (HUB.test(control)) showTab('pins');
  else if (TEXT.test(control)) showTab('text');
  else if (control === 'explain') showTab('decode');
  else if (control === 'logs') showTab('logs');
  else {
    showTab('controls');
    if (control !== 'editor') setUi({ slot: null });
  }
}
