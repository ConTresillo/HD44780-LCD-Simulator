import { useLayoutEffect, useRef, type ReactNode } from 'react';

/** Grows and shrinks smoothly to fit whatever is inside. Closed means no height at all. */
export function AutoHeight({ open = true, className = '', children }: { open?: boolean; className?: string; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const fit = () => { outer.current!.style.height = open ? `${inner.current!.offsetHeight}px` : '0px'; };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(inner.current!);
    return () => watch.disconnect();
  }, [open]);
  return <div ref={outer} className="auto-height" data-open={open || undefined} inert={!open}><div ref={inner} className={className}>{children}</div></div>;
}
