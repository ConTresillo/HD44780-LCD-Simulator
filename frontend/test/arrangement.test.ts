import { describe, expect, it } from 'vitest';
import { COLUMNS, columnOf, PANEL_IDS, place, remove, repair, shown, sideAfter, startOf, step, VIEWS, withOneSide, type Arrangement, type ViewId } from '../src/state/arrangement';

const bench = () => startOf('bench');
const all = (a: Arrangement) => COLUMNS.flatMap((c) => a[c]);

describe('panel layout', () => {
  it('starts every view with known panels, each at most once', () => {
    for (const view of Object.keys(VIEWS) as ViewId[]) {
      const a = startOf(view);
      expect(repair(a, bench())).toEqual(a);
    }
    expect(all(bench()).sort()).toEqual([...PANEL_IDS].sort());
  });
  it('moves within and between columns, and opens the column it lands in', () => {
    expect(place(bench(), 'pins', 'center', 1).center).toEqual(['quick', 'pins']);
    const moved = place({ ...bench(), closed: ['right'] }, 'pins', 'right', 1);
    expect(moved.center).toEqual(['quick']);
    expect(moved.right.slice(0, 2)).toEqual(['display', 'pins']);
    expect(moved.closed).toEqual([]);
  });
  it('steps with the arrow keys and stops at the edges', () => {
    const a = bench();
    expect(step(a, 'pins', 'ArrowDown').center).toEqual(['quick', 'pins']);
    expect(columnOf(step(a, 'pins', 'ArrowLeft'), 'pins')).toBe('left');
    expect(step(a, 'instructions', 'ArrowUp')).toBe(a);
    expect(step(a, 'instructions', 'ArrowLeft')).toBe(a);
    expect(step(a, 'display', 'ArrowRight')).toBe(a);
  });
  it('brings back a hidden panel to its home, open', () => {
    const hidden = remove({ ...bench(), collapsed: ['setup'], closed: ['right'] }, 'setup');
    expect(columnOf(hidden, 'setup')).toBeUndefined();
    const back = shown(hidden, 'setup');
    expect(back.right.at(-1)).toBe('setup');
    expect([back.collapsed, back.closed]).toEqual([[], []]);
    expect(shown(back, 'setup')).toBe(back);
  });
  it('opens a minimised panel where it was', () => {
    const a = place(bench(), 'setup', 'left', 0);
    expect(shown({ ...a, collapsed: ['setup'] }, 'setup').left[0]).toBe('setup');
  });
  it('keeps one side open at a time in a small window', () => {
    const a = withOneSide(bench(), 'right');
    expect(a.closed).toEqual(['left']);
    expect(sideAfter(a, shown(a, 'explain'), 'right')).toBe('left');
    expect(sideAfter(a, { ...a, closed: ['left', 'right'] }, 'right')).toBeNull();
    expect(sideAfter(a, remove(a, 'setup'), 'right')).toBe('right');
  });
  it('repairs damaged saved layouts', () => {
    expect(repair(null, bench())).toEqual(bench());
    const a = repair({ left: ['pins', 'pins', 'gone'], center: ['pins', 'quick'], right: 7, closed: ['center'] }, bench());
    expect([a.left, a.center, a.right, a.closed]).toEqual([['pins'], ['quick'], [], []]);
  });
});
