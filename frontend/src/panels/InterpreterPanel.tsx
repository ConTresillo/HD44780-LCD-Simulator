import { Panel } from '../components/Panel';
import { hex } from '../format';
import { useSimulator } from '../state/app-state';
import { choicesOf } from '../variants';

/** Explains one byte: the one under the pointer, otherwise the one on the pins. */
export function InterpreterPanel() {
  const { sim, pins, shown: { pins: at, decoded, hint }, view } = useSimulator('pins', 'shown', 'view');
  const whole = hint || view.registers.busWidth === 8;
  const choices = !at.rs && !at.rw && whole ? choicesOf(at.data) : [];
  const flip = (bit: number) => sim.setPins({ data: pins.data ^ (1 << bit) });

  return (
    <Panel id="explain" guide="explain" hint={hint}>
    <div className="explain">
      <header>
        <h3 key={decoded.name} className="fade-in">{decoded.name}</h3>
        <button className="key live" disabled={decoded.id === 'invalid'} onClick={() => sim.pulse()}>{whole ? `Send ${hex(at.data)}` : 'Send half'}</button>
      </header>
      <div className="bitfield" role="group" aria-label="What each bit means">
        {decoded.bits.map((b, i) => {
          const bit = 7 - i;
          return (
            <button key={i} disabled={!whole && bit < 4} data-on={((at.data >> bit) & 1) === 1 || undefined} title={b.meaning ?? 'Fixed for this instruction'}
              aria-label={`${b.label}: ${b.meaning ?? 'fixed'}`} data-option={!!b.meaning || undefined} onClick={() => flip(bit)}>
              <span>{b.label}</span><b>{(at.data >> bit) & 1}</b>
            </button>
          );
        })}
      </div>
      <p key={decoded.summary} className="fade-in">{decoded.summary}</p>
      {choices.length > 0 && (
        <div className="choices fade-in" key={decoded.id}>
          {choices.map((c) => (
            <div key={c.bit} role="group" aria-label={c.label}>
              <code>{c.label}</code>
              {c.values.map((text, value) => <button key={value} aria-pressed={c.on === (value === 1)} onClick={() => { if (c.on !== (value === 1)) flip(c.bit); }}>{text}</button>)}
            </div>
          ))}
        </div>
      )}
    </div>
    </Panel>
  );
}
