import { useRef } from 'react';
import { columnOf, PANEL_IDS, PANELS, remove, STRIPS, VIEWS, type Strip, type ViewId } from '../state/arrangement';
import { arrange, bring, chooseView, resetView, toggleStrip, useLayout } from '../state/layout';

/** Ready-made layouts. Each remembers what you change in it. */
export function ViewSwitch() {
  const { view } = useLayout();
  const ids = Object.keys(VIEWS) as ViewId[];
  return (
    <div className="views" role="group" aria-label="View" style={{ '--at': ids.indexOf(view), '--of': ids.length }}>
      {ids.map((id) => <button key={id} aria-pressed={id === view} title={VIEWS[id].about} onClick={() => chooseView(id)}>{VIEWS[id].name}</button>)}
    </div>
  );
}

/** Every panel with a switch, so anything hidden can be brought back. */
export function PanelMenu() {
  const { now, view } = useLayout();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const place = () => {
    const r = button.current!.getBoundingClientRect();
    Object.assign(menu.current!.style, { top: `${r.bottom + 10}px`, left: `${Math.max(10, Math.min(r.left, innerWidth - 270))}px` });
  };
  const row = (key: string, title: string, on: boolean, flip: () => void) => (
    <li key={key}><button role="switch" aria-checked={on} onClick={flip}>{title}<i /></button></li>
  );
  return (
    <>
      <button ref={button} className="key" popoverTarget="panel-menu" onClick={place}>Panels</button>
      <div ref={menu} id="panel-menu" className="menu" popover="auto" role="group" aria-label="Panels">
        <p className="note">Drag a panel by its header to move it. Click its title to minimise it.</p>
        <ul>
          {PANEL_IDS.map((id) => { const on = !!columnOf(now, id); return row(id, PANELS[id].title, on, () => (on ? arrange((a) => remove(a, id)) : bring(id))); })}
          {(Object.keys(STRIPS) as Strip[]).map((s) => row(s, STRIPS[s], now.strips.includes(s), () => toggleStrip(s)))}
        </ul>
        <button className="key" onClick={resetView}>Reset the {VIEWS[view].name} view</button>
      </div>
    </>
  );
}
