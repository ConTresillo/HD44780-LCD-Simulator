import { COMMAND_GROUPS, INIT, type Command } from '@lcd/core';
import { dots } from '../components/LcdDisplay';
import { Hinted } from '../components/Hinted';
import { useSimulator } from '../state/app-state';
import { setUi, useUi } from '../state/ui';
import { CharacterEditor } from './CharacterEditor';

export function ControlPanel() {
  const { sim, view: { customGlyphs } } = useSimulator();
  const { slot } = useUi();
  const setSlot = (next: number | null) => setUi({ slot: next });
  if (slot !== null) return <CharacterEditor slot={slot} onSlot={setSlot} onClose={() => setSlot(null)} />;
  return (
    <div className="controls">
      {COMMAND_GROUPS.map((g) => (
        <section className="card" key={g.title}>
          <h2 className="label">{g.title}</h2>
          <div className="key-grid" data-columns={g.columns}>
            {g.commands.map((c) => <CommandKey key={c.id} command={c} />)}
          </div>
          {g.title === 'Setup' && (
            <div className="key-grid second" data-columns="3">
              <button className="key live" data-guide="start" onClick={() => sim.act((lcd) => lcd.begin())} title="Two lines, display on, clear, write to the right">Start</button>
              <button className="key danger" data-guide="reset" onClick={() => sim.reset()} title="Like switching the power off and on">Reset</button>
              <CommandKey command={INIT} />
            </div>
          )}
        </section>
      ))}
      <section className="card" data-guide="characters">
        <h2 className="label">Custom characters</h2>
        <div className="slots">
          {customGlyphs.map((g, i) => (
            <button key={i} data-guide={`character-${i}`} aria-label={`Edit character ${i}`} title={`Edit character ${i}`} onClick={() => setSlot(i)}>
              <svg viewBox="0 0 49 79" aria-hidden="true"><path className="slot-off" d={dots(Array(8).fill(31) as number[])} /><path className="slot-on" d={dots(g)} /></svg>
              <span>{i}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function CommandKey({ command: c }: { command: Command }) {
  const { sim, view: { registers: r } } = useSimulator();
  const byte = c.byte(r);
  return (
    <Hinted className="key" data-guide={c.id} byte={byte} aria-pressed={c.on?.(r)} onClick={() => sim.act((lcd) => { for (let i = 0; i < (c.times ?? 1); i++) lcd.instruction(byte); })}>
      {c.on && <i className="led" />}{c.label(r)}
    </Hinted>
  );
}
