import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LESSONS, nextMove } from '@lcd/core';
import { useGuide, useSimulator } from '../state/app-state';
import { reveal, setUi } from '../state/ui';
import { type as typeText } from '../state/screen';

interface Box { left: number; top: number; width: number; height: number }
const PAD = 8;
const GAP = 14;
const EDGE = 10;

const find = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-guide="${id}"]`)].find((e) => e.getClientRects().length > 0);
/** The thing inside a target that takes the keyboard. */
const focusable = (el: HTMLElement) => (el.matches('button, input') ? el : el.querySelector<HTMLElement>('button:not(:disabled), input'));

/**
 * Focus mode: everything goes dark except the one thing to press, and the guide
 * moves on when it is really pressed. Clicks anywhere else are caught.
 */
export function Spotlight() {
  const { guide, stepIndex, passed, pass, start, next, quit } = useGuide();
  const { sim, pins, view } = useSimulator('pins', 'view');
  const card = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const measure = useRef(() => {});
  const [box, setBox] = useState<Box | null>(null);
  const [cardAt, setCardAt] = useState<{ left: number; top: number } | null>(null);

  const step = guide?.steps[stepIndex];
  const move = step && !passed ? nextMove(step, pins, view) : null;
  const targets = move?.targets ?? ['screen'];
  const key = guide ? `${guide.id}/${stepIndex}/${passed}/${targets.join()}` : '';
  const isPress = !!step?.use && !step.done && !passed;

  // Open the right panel, bring the target into view, and give it the keyboard.
  useEffect(() => {
    if (!key) return;
    const last = targets.at(-1)!;
    setUi({ chat: false });
    reveal(targets[0]!);
    const timer = setTimeout(() => {
      const el = targets.map(find).findLast(Boolean);
      el?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      measure.current();
      if (passed || step?.look || !el || last === 'screen') card.current?.querySelector<HTMLElement>('[data-main]')?.focus({ preventScroll: true });
      else focusable(el)?.focus({ preventScroll: true });
    }, 60);
    // Panels may still be opening, so look again once they have settled.
    const settle = setTimeout(() => targets.map(find).findLast(Boolean)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 340);
    return () => { clearTimeout(timer); clearTimeout(settle); };
  }, [key]); // eslint-disable-line -- key covers targets, step and passed

  // Follow the target while the page scrolls, resizes or changes under it.
  useLayoutEffect(() => {
    if (!key) { setBox(null); setCardAt(null); return; }
    let frame = 0;
    const place = () => {
      const r = targets.map(find).findLast(Boolean)?.getBoundingClientRect();
      if (!r || !card.current) return;
      const b = { left: r.left - PAD, top: r.top - PAD, width: r.width + 2 * PAD, height: r.height + 2 * PAD };
      setBox((old) => (old && old.left === b.left && old.top === b.top && old.width === b.width && old.height === b.height ? old : b));
      const { offsetWidth: w, offsetHeight: h } = card.current;
      const view = window.visualViewport;
      const bottom = view ? view.height + view.offsetTop : innerHeight;
      const clamp = (v: number, max: number) => Math.max(EDGE, Math.min(v, max - EDGE));
      let at = { left: clamp(b.left + b.width / 2 - w / 2, innerWidth - w), top: b.top + b.height + GAP };
      if (at.top + h > bottom - EDGE) {
        if (b.top - GAP - h >= EDGE) at.top = b.top - GAP - h;
        else if (b.left + b.width + GAP + w <= innerWidth - EDGE) at = { left: b.left + b.width + GAP, top: clamp(b.top, bottom - h) };
        else if (b.left - GAP - w >= EDGE) at = { left: b.left - GAP - w, top: clamp(b.top, bottom - h) };
        // No free side: sit at whichever end covers less of it.
        else at.top = EDGE + h - b.top < b.top + b.height - (bottom - h - EDGE) ? EDGE : bottom - h - EDGE;
      }
      setCardAt((old) => (old && Math.abs(old.left - at.left) < 1 && Math.abs(old.top - at.top) < 1 ? old : at));
    };
    const follow = () => { place(); frame = requestAnimationFrame(follow); };
    measure.current = place;
    follow();
    addEventListener('scroll', place, true);
    addEventListener('resize', place);
    return () => { cancelAnimationFrame(frame); removeEventListener('scroll', place, true); removeEventListener('resize', place); };
  }, [key]); // eslint-disable-line -- key covers targets

  useEffect(() => {
    if (!key) return;
    const target = () => targets.map(find).findLast(Boolean);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); quit(); return; }
      if (e.key !== 'Tab') return;
      // Tab goes round the target and this card only.
      const stops = [target(), card.current].flatMap((el) => (el ? [...(el.matches('button, input') ? [el] : []), ...el.querySelectorAll<HTMLElement>('button:not(:disabled), input')] : []));
      const now = stops.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      stops[(now + (e.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
    };
    const onClick = (e: MouseEvent) => { if (isPress && target()?.contains(e.target as Node)) pass(); };
    addEventListener('keydown', onKey, true);
    addEventListener('click', onClick);
    return () => { removeEventListener('keydown', onKey, true); removeEventListener('click', onClick); };
  }, [key, isPress]); // eslint-disable-line -- key covers targets

  if (!guide || !step) return null;

  const nudge = () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    ring.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 260, iterations: 2 });
  };
  const doIt = () => {
    if (move?.pins) return sim.setPins(move.pins);
    if (step.type !== undefined) return typeText(sim, step.type);
    if (step.use) { const el = targets.map(find).findLast(Boolean); if (el) focusable(el)?.click(); return; }
    sim.pulse();
  };
  const last = stepIndex === guide.steps.length - 1;
  const following = last ? LESSONS[LESSONS.findIndex((l) => l.id === guide.id) + 1] : undefined;
  const offer = LESSONS.some((l) => l.id === guide.id) ? following : undefined;
  const canDoIt = !step.look && targets.at(-1) !== 'editor';

  return (
    <div className="spotlight">
      {box && <>
        <div className="shade" onClick={nudge} style={{ inset: `0 0 auto 0`, height: Math.max(0, box.top) }} />
        <div className="shade" onClick={nudge} style={{ inset: `${box.top + box.height}px 0 0 0` }} />
        <div className="shade" onClick={nudge} style={{ left: 0, top: box.top, width: Math.max(0, box.left), height: box.height }} />
        <div className="shade" onClick={nudge} style={{ left: box.left + box.width, right: 0, top: box.top, height: box.height }} />
        {(passed || step.look) && <div className="shade" style={{ ...box }} />}
        <div className="ring" ref={ring} data-press={(!passed && !step.look) || undefined} style={{ ...box }} />
      </>}
      <div className="guide-card" ref={card} role="dialog" aria-label={guide.title} style={cardAt ?? { left: 0, top: 0, visibility: 'hidden' }}>
        <header>
          <p>{guide.title}</p>
          <span>{stepIndex + 1} of {guide.steps.length}</span>
          <button className="key square small" onClick={quit} aria-label="Leave the guide">×</button>
        </header>
        <div className="guide-progress" aria-hidden="true">{guide.steps.map((s, i) => <i key={i} data-done={i < stepIndex || (i === stepIndex && passed) || undefined} />)}</div>
        <div aria-live="polite">
          <h2>{passed && '✓ '}{step.title}</h2>
          {passed ? <p>{step.why ?? 'That worked.'}</p> : <>
            {step.body && <p>{step.body}</p>}
            {move?.say && <p className="do-this">{move.say}</p>}
          </>}
        </div>
        <footer>
          {passed || step.look
            ? <>
              <button className="key live" data-main onClick={next}>{last ? 'Finish' : 'Next'}</button>
              {offer && <button className="link" onClick={() => { next(); start(offer.id); }}>Next guide: {offer.title}</button>}
            </>
            : <>
              {canDoIt && <button className="link" data-main onClick={doIt}>Do this one for me</button>}
              <button className="link quiet" data-main={canDoIt ? undefined : true} onClick={next}>Skip step</button>
            </>}
        </footer>
      </div>
    </div>
  );
}
