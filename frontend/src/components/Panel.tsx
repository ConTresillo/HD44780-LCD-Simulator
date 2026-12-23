import type { ReactNode } from 'react';
import { startDrag } from '../drag';
import { PANELS, remove, step, type PanelId } from '../state/arrangement';
import { arrange, toggleCollapsed, useLayout } from '../state/layout';
import { AutoHeight } from './AutoHeight';

interface Props {
  id: PanelId;
  /** Shown in the header, beside the title. */
  aside?: ReactNode;
  /** The name guides point at it by. */
  guide?: string;
  hint?: boolean;
  children: ReactNode;
}

/** The frame every section of the page lives in: drag the header, press the title to minimise, × to hide. */
export function Panel({ id, aside, guide, hint, children }: Props) {
  const { bench, now, dragging } = useLayout();
  const open = !bench || !now.collapsed.includes(id);
  const { title } = PANELS[id];
  const onArrow = (key: string) => {
    arrange((a) => step(a, id, key));
    // Changing column makes a new element, so follow it with the keyboard.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-panel="${id}"] .panel-title`)?.focus());
  };
  return (
    <section className="card panel" data-panel={id} data-collapsed={!open || undefined} data-held={dragging === id || undefined} data-guide={guide} data-hint={hint || undefined}>
      <header className="panel-head" onPointerDown={(e) => { if (!(e.target as Element).closest('input, .panel-hide')) startDrag(e, id); }}>
        {bench && <svg className="grip" viewBox="0 0 8 14" aria-hidden="true"><path d="M2 2h.01M6 2h.01M2 7h.01M6 7h.01M2 12h.01M6 12h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>}
        <h2 className="label">
          {!bench ? title : <button className="panel-title" aria-expanded={open} onClick={() => toggleCollapsed(id)}
            title="Click to minimise or open. Drag to move, or use Alt and the arrow keys."
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"
            onKeyDown={(e) => { if (e.altKey && e.key.startsWith('Arrow')) { e.preventDefault(); onArrow(e.key); } }}>
            {title}<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m3 4.5 3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>}
        </h2>
        {open && aside}
        {bench && <button className="panel-hide" aria-label={`Hide ${title}`} title="Hide. Bring it back from Panels." onClick={() => arrange((a) => remove(a, id))}>×</button>}
      </header>
      <AutoHeight open={open} className="panel-body">{children}</AutoHeight>
    </section>
  );
}
