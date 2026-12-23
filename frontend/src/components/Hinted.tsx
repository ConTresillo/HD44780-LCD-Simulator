import type { ButtonHTMLAttributes } from 'react';
import { useSimulator } from '../state/app-state';

/** A button that sends or loads a byte. Pointing at it explains that byte in the interpreter. */
export function Hinted({ byte, rs = false, onClick, ...rest }: { byte: number; rs?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const { sim } = useSimulator();
  return (
    <button {...rest}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') sim.hintSoon(byte, rs); }}
      onPointerLeave={() => sim.hintSoon(null)}
      onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) sim.hint(byte, rs); }}
      onBlur={() => sim.hint(null)}
      onClick={(e) => { sim.hint(null); onClick?.(e); }} />
  );
}
