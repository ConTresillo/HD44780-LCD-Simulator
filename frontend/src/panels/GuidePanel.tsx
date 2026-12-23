import { LESSONS } from '@lcd/core';
import { useGuide, useSimulator } from '../state/app-state';

const PINS: [string, string][] = [
  ['RS', '0: the byte is an instruction. 1: it is a character.'],
  ['RW', '0 to write, 1 to read. Most projects wire it to ground.'],
  ['EN', 'The "now" signal. The chip reads the other pins as EN falls from 1 to 0.'],
  ['D7–D0', 'The byte, D7 being the biggest bit. 4-bit mode uses only D7 to D4.'],
  ['VO', 'Contrast. If a real display looks blank or shows blocks, turn this first.'],
  ['A, K', 'The backlight. Often needs a resistor.'],
];

export function GuidePanel() {
  const { model } = useSimulator();
  const { guide, completed, start } = useGuide();
  return (
    <div className="guide">
      <section className="card">
      <h2 className="label">Step-by-step guides</h2>
      <p>Each one points at what to press and waits for you to press it.</p>
      <ol className="lessons">
        {LESSONS.map((l) => (
          <li key={l.id}>
            <button aria-current={guide?.id === l.id} data-done={completed.includes(l.id) || undefined} onClick={() => start(l.id)}>
              <b>{l.title}</b><span>{l.about}, about {l.minutes} min{completed.includes(l.id) && '. Done'}</span>
            </button>
          </li>
        ))}
      </ol>
      </section>
      <section className="card">
      <h2 className="label">This display: {model.name}</h2>
      <p>{model.note}</p>
      </section>
      <section className="card">
      <h2 className="label">What each pin does</h2>
      <dl className="pin-guide">{PINS.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>
      </section>
    </div>
  );
}
