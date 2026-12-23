/** Movement for the panels. Timings match --move and --ease in styles.css. */
const MOVE = { duration: 320, easing: 'cubic-bezier(0.4, 0, 0.15, 1)' };
const FADE = { duration: 170, easing: 'ease-out' };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const panels = () => new Map([...document.querySelectorAll<HTMLElement>('[data-panel]')].map((el) => [el.dataset.panel!, el]));
const columnOf = (el: HTMLElement) => el.closest('[data-column]')?.getAttribute('data-column');
const running = new WeakMap<HTMLElement, Animation>();
const ghosts = new Map<string, HTMLElement>();

/** A copy above the page, free of the column it came from. */
export function ghostOf(el: HTMLElement): HTMLElement {
  const { left, top, width, height } = el.getBoundingClientRect();
  const ghost = el.cloneNode(true) as HTMLElement;
  for (const e of [ghost, ...ghost.querySelectorAll('[data-guide]')]) e.removeAttribute('data-guide');
  delete ghost.dataset.panel;
  ghost.classList.add('ghost');
  ghost.inert = true;
  Object.assign(ghost.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  document.body.append(ghost);
  return ghost;
}

/** Slides a ghost onto the real panel, then swaps them. */
export function land(ghost: HTMLElement, id: string): void {
  const el = panels().get(id);
  if (!el || calm.matches) { ghost.remove(); return; }
  ghosts.get(id)?.remove();
  ghosts.set(id, ghost);
  const from = ghost.getBoundingClientRect();
  const to = el.getBoundingClientRect();
  ghost.style.transform = 'none';
  Object.assign(ghost.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px` });
  el.style.opacity = '0';
  const slide = ghost.animate([{ translate: `${from.left - to.left}px ${from.top - to.top}px`, width: `${from.width}px`, height: `${from.height}px` }, { translate: '0 0', width: `${to.width}px`, height: `${to.height}px` }], MOVE);
  const done = () => { ghost.remove(); if (ghosts.get(id) === ghost) { ghosts.delete(id); el.style.opacity = ''; } };
  slide.onfinish = done;
  slide.oncancel = done;
}

/**
 * Makes a change to the layout and animates the difference: panels that stay
 * slide to their new place, new ones fade in, `leaving` ones fade out. A change
 * made half-way through another carries on from what is on screen. Without
 * `travel`, panels that change column fade in there, so nothing flies across.
 */
export function movePanels(leaving: readonly string[], change: () => void, travel = true): void {
  if (calm.matches) return change();
  const before = new Map([...panels()].map(([id, el]) => [id, { rect: el.getBoundingClientRect(), column: columnOf(el) }]));
  for (const id of leaving) {
    const el = panels().get(id);
    if (!el || !before.get(id)!.rect.width) continue;
    const ghost = ghostOf(el);
    ghost.animate([{ opacity: 1 }, { opacity: 0, scale: 0.97 }], { ...FADE, fill: 'forwards' }).onfinish = () => ghost.remove();
  }
  change();
  // React has updated the page by the next frame, and nothing has been painted yet.
  requestAnimationFrame(() => {
    for (const [id, el] of panels()) {
      running.get(el)?.cancel();
      const now = el.getBoundingClientRect();
      if (el.dataset.held !== undefined || !now.width) continue;
      const old = before.get(id);
      if (!old?.rect.width || (!travel && old.column !== columnOf(el))) { running.set(el, el.animate([{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], MOVE)); continue; }
      const [dx, dy] = [old.rect.left - now.left, old.rect.top - now.top];
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      if (old.column === columnOf(el)) { running.set(el, el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], MOVE)); continue; }
      // Columns clip what is inside them, so a panel changing column travels as a copy.
      const ghost = ghostOf(el);
      Object.assign(ghost.style, { left: `${old.rect.left}px`, top: `${old.rect.top}px`, width: `${old.rect.width}px`, height: `${old.rect.height}px` });
      land(ghost, id);
    }
  });
}
