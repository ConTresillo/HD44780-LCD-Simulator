import { LESSONS } from '@lcd/core';
import { Panel } from '../components/Panel';
import { useGuide, useSimulator } from '../state/app-state';

const PINS: [string, string][] = [
  ['RS', '0: the byte is an instruction. 1: it is a character.'],
  ['RW', '0 to write, 1 to read. Most projects wire it to ground.'],
  ['EN', 'The "now" signal. The chip reads the other pins as EN falls from 1 to 0.'],
  ['D7–D0', 'The byte, D7 being the biggest bit. 4-bit mode uses only D7 to D4.'],
  ['VO', 'Contrast. If a real display looks blank or shows blocks, turn this first.'],
  ['A, K', 'The backlight. Often needs a resistor.'],
];

export function GuidesPanel() {
  const { guide, completed, start } = useGuide();
  return (
    <Panel id="guides">
      <div className="guide">
      <p>Each one points at what to press and waits for you to press it.</p>
      <ol className="lessons">
        {LESSONS.map((l) => (
          <li key={l.id}>
            <button aria-current={guide?.id === l.id} data-done={completed.includes(l.id) || undefined} onClick={() => start(l.id)}>
              <b>{l.title}</b><span>{l.about} · {l.minutes}&nbsp;min{completed.includes(l.id) && ' · Done'}</span>
            </button>
          </li>
        ))}
      </ol>
      </div>
    </Panel>
  );
}

export function ReferencePanel() {
  const { model } = useSimulator('model');
  return (
    <Panel id="reference">
      <div className="guide">
      <h3 className="label">This display: {model.name}</h3>
      <p>{model.note}</p>
      <h3 className="label">What each pin does</h3>
      <dl className="pin-guide">{PINS.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>
      </div>
    </Panel>
  );
}
