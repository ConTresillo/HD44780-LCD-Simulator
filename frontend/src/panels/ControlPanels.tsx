import type { ReactNode } from 'react';
import { COMMAND_GROUPS, INIT, type Command, type CommandGroup } from '@lcd/core';
import { Hinted } from '../components/Hinted';
import { Panel } from '../components/Panel';
import { useSimulator } from '../state/app-state';
import type { PanelId } from '../state/arrangement';
import { useKept } from '../state/kept';

const count = (text: string) => Math.min(40, Math.max(1, Math.floor(Number(text)) || 1));
const group = (title: string) => COMMAND_GROUPS.find((g) => g.title === title)!;

export const DisplayPanel = () => <Group id="display" group={group('Display')} />;
export const MovePanel = () => <Group id="move" group={group('Move')} />;

export function SetupPanel() {
  const { sim } = useSimulator();
  return (
    <Group id="setup" group={group('Setup')}>
      <CommandKey command={INIT} times={INIT.times} />
      <button className="key live" data-guide="start" onClick={() => sim.act((lcd) => lcd.begin())} title="Two lines, display on, clear, write to the right">Start</button>
      <button className="key danger" data-guide="reset" onClick={() => sim.reset()} title="Like switching the power off and on">Reset</button>
    </Group>
  );
}

function Group({ id, group: g, children }: { id: PanelId; group: CommandGroup; children?: ReactNode }) {
  const [times, setTimes] = useKept('times', '1');
  const repeats = g.commands.some((c) => c.repeats);
  return (
    <Panel id={id} aside={repeats && (
      <label className="times">Times <input type="number" inputMode="numeric" min={1} max={40} value={times} onFocus={(e) => e.target.select()} onChange={(e) => setTimes(e.target.value)} onBlur={() => setTimes(String(count(times)))} /></label>
    )}>
      <div className="key-grid" data-columns={g.columns}>
        {g.commands.map((c) => <CommandKey key={c.id} command={c} times={c.repeats ? count(times) : c.times} />)}
        {children}
      </div>
    </Panel>
  );
}

function CommandKey({ command: c, times = 1 }: { command: Command; times?: number | undefined }) {
  const { sim, view: { registers: r } } = useSimulator('view');
  const byte = c.byte(r);
  return (
    <Hinted className="key" data-guide={c.id} byte={byte} aria-pressed={c.on?.(r)} onClick={() => sim.act((lcd) => { for (let i = 0; i < times; i++) lcd.instruction(byte); })}>
      {c.on && <i className="led" />}{c.label(r)}
    </Hinted>
  );
}
