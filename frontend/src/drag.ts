import type { PointerEvent } from 'react';
import { COLUMNS, columnOf, place, type Column, type PanelId } from './state/arrangement';
import { arrange, getLayout, setDragging } from './state/layout';
import { ghostOf, land } from './motion';

const START = 6;
const EDGE = 48;

const columnEl = (c: Column) => document.querySelector<HTMLElement>(`[data-column="${c}"]`);

/**
 * Drag a panel by its header. A copy follows the pointer while the others make
 * room, so what you see is where it will go. Escape puts it back.
 */
export function startDrag(e: PointerEvent<HTMLElement>, id: PanelId): void {
  if (e.button !== 0 || !getLayout().bench) return;
  const panel = e.currentTarget.closest<HTMLElement>('[data-panel]');
  if (!panel) return;
  const [x0, y0] = [e.clientX, e.clientY];
  const original = getLayout().now;
  let ghost: HTMLElement | null = null;
  let size = 1;

  const spotAt = (x: number, y: number): { column: Column; index: number } | null => {
    const column = COLUMNS.find((c) => { const r = columnEl(c)?.getBoundingClientRect(); return r && x >= r.left - 8 && x <= r.right + 8; });
    if (!column) return null;
    const el = columnEl(column)!;
    // Work out places as if the dragged panel were not there, so making room never changes the answer.
    let top = el.getBoundingClientRect().top - el.scrollTop;
    const gap = parseFloat(getComputedStyle(el).rowGap) || 0;
    const others = getLayout().now[column].filter((p) => p !== id);
    const index = others.findIndex((p) => {
      const height = el.querySelector<HTMLElement>(`[data-panel="${p}"]`)?.offsetHeight ?? 0;
      const before = y < top + height / 2;
      top += height + gap;
      return before;
    });
    return { column, index: index < 0 ? others.length : index };
  };

  const move = (m: globalThis.PointerEvent) => {
    const [dx, dy] = [m.clientX - x0, m.clientY - y0];
    if (!ghost) {
      if (Math.hypot(dx, dy) < START) return;
      ghost = ghostOf(panel);
      ghost.classList.add('lifted');
      const r = panel.getBoundingClientRect();
      // Wide panels shrink towards the pointer, so they stay on screen and show where they will land.
      size = Math.min(1.02, 380 / r.width);
      ghost.style.transformOrigin = `${x0 - r.left}px ${y0 - r.top}px`;
      setDragging(id);
    }
    ghost.style.transform = `translate(${dx}px, ${dy}px) scale(${size})`;
    const spot = spotAt(m.clientX, m.clientY);
    if (!spot) return;
    const box = columnEl(spot.column)!;
    const r = box.getBoundingClientRect();
    if (m.clientY < r.top + EDGE) box.scrollTop -= 10;
    else if (m.clientY > r.bottom - EDGE) box.scrollTop += 10;
    const { now } = getLayout();
    if (columnOf(now, id) === spot.column && now[spot.column].indexOf(id) === spot.index) return;
    arrange((a) => place(a, id, spot.column, spot.index));
  };
  const stop = (keep: boolean) => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', cancel);
    removeEventListener('keydown', key, true);
    if (!ghost) return;
    if (!keep) arrange(() => original);
    const lifted = ghost;
    setDragging(null);
    requestAnimationFrame(() => { lifted.classList.remove('lifted'); land(lifted, id); });
    // The press that ends a drag is not a click on the header.
    const swallow = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
    addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', swallow, true), 0);
  };
  const up = () => stop(true);
  const cancel = () => stop(false);
  const key = (k: KeyboardEvent) => { if (k.key === 'Escape' && ghost) { k.preventDefault(); stop(false); } };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', cancel);
  addEventListener('keydown', key, true);
}
