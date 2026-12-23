import { INSTRUCTIONS } from '@lcd/core';
import { Hinted } from '../components/Hinted';
import { hex } from '../format';
import { useSimulator } from '../state/app-state';
import { rangeOf } from '../variants';

/** The whole instruction set, straight from the table the chip runs on. */
export function CommandList() {
  const { sim, shown } = useSimulator();
  return (
    <div className="variants">
      {INSTRUCTIONS.map((i) => {
        const [from, to] = rangeOf(i);
        return (
          <Hinted key={i.id} byte={from} aria-pressed={!shown.pins.rs && shown.decoded.id === i.id} onClick={() => sim.setPins({ data: from, rs: false, rw: false })}>
            <code>{hex(from)}{to > from && `–${hex(to).slice(2)}`}</code><span>{i.name}</span>
          </Hinted>
        );
      })}
    </div>
  );
}
