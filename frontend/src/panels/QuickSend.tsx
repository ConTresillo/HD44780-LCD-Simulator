import { DEMOS } from '@lcd/core';
import { Hinted } from '../components/Hinted';
import { Panel } from '../components/Panel';
import { useSimulator } from '../state/app-state';
import { useKept } from '../state/kept';
import { type } from '../state/screen';

/** Whole operations in one press: print text, jump to an address, run a demo. */
export function QuickSend() {
  const { sim, busy } = useSimulator('busy');
  const [text, setText] = useKept('text', '');
  const [address, setAddress] = useKept('address', '40');
  const [demo, setDemo] = useKept('demo', '');
  const at = /^(0x)?[\da-f]{1,2}$/i.test(address.trim()) ? parseInt(address, 16) : NaN;
  const jump = (base: number, last: number, label: string) => {
    const valid = at <= last;
    const byte = base | (valid ? at : 0);
    return <Hinted className="key" byte={byte} disabled={!valid} title={`Go to ${label.toLowerCase()} memory, 0x00 to 0x${last.toString(16).toUpperCase()}`} onClick={() => sim.act((lcd) => void lcd.instruction(byte))}>{label}</Hinted>;
  };

  return (
    <Panel id="quick">
    <div className="quick">
      <form data-guide="text" onSubmit={(e) => { e.preventDefault(); if (text) type(sim, text); }}>
        <label htmlFor="quick-text">Text</label>
        <input id="quick-text" value={text} maxLength={80} autoComplete="off" placeholder="Hello world" onChange={(e) => setText(e.target.value)} />
        <button className="key" disabled={!text}>Print</button>
      </form>
      <div className="jump" data-guide="address" role="group" aria-label="Go to an address">
        <label htmlFor="quick-address">Go to</label>
        <input id="quick-address" value={address} maxLength={4} autoComplete="off" autoCapitalize="off" spellCheck={false} title="In hex. Line 2 starts at 40." aria-invalid={Number.isNaN(at) || undefined}
          onFocus={(e) => e.target.select()} onChange={(e) => setAddress(e.target.value)} />
        {jump(0x80, 0x7f, 'Display')}
        {jump(0x40, 0x3f, 'Character')}
      </div>
      <div className="demos" data-guide="demos" role="group" aria-label="Demos">
        <span>Demos</span>
        <div>
          {DEMOS.map((d) => {
            const running = busy && demo === d.id;
            return <button key={d.id} className="chip" aria-pressed={running} onClick={() => { if (running) return sim.stop(); setDemo(d.id); void sim.script(d.script); }}>{running ? `Stop ${d.name.toLowerCase()}` : d.name}</button>;
          })}
        </div>
      </div>
    </div>
    </Panel>
  );
}
