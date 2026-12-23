import { INSTRUCTIONS } from '@lcd/core';
import { Hinted } from '../components/Hinted';
import { Panel } from '../components/Panel';
import { hex } from '../format';
import { useSimulator } from '../state/app-state';
import { rangeOf } from '../variants';

/** The whole instruction set on one small card, straight from the table the chip runs on. */
export function CommandList() {
  const { sim, shown } = useSimulator('shown');
  return (
    <Panel id="instructions">
      <div className="command-list">
        {INSTRUCTIONS.map((i) => {
          const [from, to] = rangeOf(i);
          return (
            <Hinted key={i.id} byte={from} aria-pressed={!shown.pins.rs && shown.decoded.id === i.id} aria-label={i.name}
              title={`${i.name}: ${hex(from)}${to > from ? ` to ${hex(to)}` : ''}`} onClick={() => sim.setPins({ data: from, rs: false, rw: false })}>
              <code>{hex(from)}</code>{i.short}
            </Hinted>
          );
        })}
      </div>
    </Panel>
  );
}
