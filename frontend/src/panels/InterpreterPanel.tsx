import { variantsOf } from '../variants';
import { Hinted } from '../components/Hinted';
import { bin, hex } from '../format';
import { useSimulator } from '../state/app-state';
import { CommandList } from './CommandList';

/** Explains one byte: the one under the pointer, otherwise the one on the pins. */
export function InterpreterPanel() {
  const { sim, pins, shown: { pins: at, decoded, hint }, view } = useSimulator();
  const whole = hint || view.registers.busWidth === 8;
  const variants = !at.rs && !at.rw && whole ? variantsOf(at.data) : [];
  const unused = decoded.bits.reduce((mask, b, i) => (b.label === 'x' ? mask | (1 << (7 - i)) : mask), 0);
  const options = decoded.bits.filter((b) => b.meaning && !/^(x|A\d)$/.test(b.label));

  return (
    <div className="interpreter">
      <section className="card explain" data-guide="explain" data-hint={hint || undefined}>
        <h2>{decoded.name}</h2>
        <p className="explain-byte">{hex(at.data)} <span>{bin(at.data)}</span> <span>RS {at.rs ? 1 : 0}</span></p>
        <div className="bitfield" role="group" aria-label="What each bit means">
          {decoded.bits.map((b, i) => {
            const bit = 7 - i;
            return (
              <button key={i} disabled={!whole && bit < 4} data-on={((at.data >> bit) & 1) === 1 || undefined} title={b.meaning ?? 'Fixed for this instruction'}
                aria-label={`${b.label}: ${b.meaning ?? 'fixed'}`} data-option={!!b.meaning || undefined} onClick={() => sim.setPins({ data: pins.data ^ (1 << bit) })}>
                <span>{b.label}</span><b>{(at.data >> bit) & 1}</b>
              </button>
            );
          })}
        </div>
        <p>{decoded.summary}</p>
        {options.length > 0 && <ul className="flags">{options.map((b) => <li key={b.label}><b>{b.label}</b>{b.meaning}</li>)}</ul>}
      </section>
      {variants.length > 0 ? (
        <section className="card">
          <h3 className="label">Other versions of this</h3>
          <div className="variants">
            {variants.map((v) => (
              <Hinted key={v.value} byte={v.value} aria-pressed={v.value === (at.data & ~unused)} onClick={() => sim.setPins({ data: v.value, rs: false, rw: false })}>
                <code>{hex(v.value)}</code><span>{v.text}</span>
              </Hinted>
            ))}
          </div>
        </section>
      ) : decoded.id === 'invalid' && <section className="card"><h3 className="label">All commands</h3><CommandList /></section>}
    </div>
  );
}
