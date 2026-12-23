import { useRef, useState } from 'react';
import { useStrobe } from '../components/strobe';
import { charCode, glyphFor } from '@lcd/core';
import { dots } from '../components/LcdDisplay';
import { Panel } from '../components/Panel';
import { bin } from '../format';
import { useSimulator } from '../state/app-state';

const BITS = [7, 6, 5, 4, 3, 2, 1, 0];

/** The pins, and the same byte as hex, decimal, binary and a character. Change any and the rest follow. */
export function SignalHub() {
  const { sim, pins, shown, view } = useSimulator('pins', 'shown', 'view');
  const fourBit = view.registers.busWidth === 4;

  return (
    <Panel id="pins">
    <div className="hub">
        <div className="bus" data-guide="bus" role="group" aria-label="Data bus">
          {BITS.map((bit) => {
            const off = fourBit && bit < 4;
            const on = !off && ((pins.data >> bit) & 1) === 1;
            return (
              <div className="bit" key={bit}>
                <button className="cap" aria-pressed={on} data-guide={`D${bit}`} aria-label={`D${bit}`} disabled={off}
                  data-hint={(shown.hint && ((shown.pins.data >> bit) & 1) === 1) || undefined}
                  onClick={() => sim.setPins({ data: pins.data ^ (1 << bit) })}>{off ? '–' : on ? 1 : 0}</button>
                <span>D{bit}</span>
              </div>
            );
          })}
        </div>
        <div className="signals">
          <Signal pin="RS" name={pins.rs ? 'Character' : 'Command'} on={pins.rs} onToggle={() => sim.setPins({ rs: !pins.rs })} />
          <Signal pin="RW" name={pins.rw ? 'Read' : 'Write'} on={pins.rw} onToggle={() => sim.setPins({ rw: !pins.rw })} />
          <EnablePin />
        </div>
      <PulseButton />
      <Values fourBit={fourBit} />
    </div>
    </Panel>
  );
}

/** Click to raise EN and look, click again to let it fall. */
function EnablePin() {
  const { sim, enable, ...strobe } = useStrobe();
  return (
    <div className="signal">
      <button className="cap strobe" {...strobe} aria-pressed={enable} aria-label={`EN: ${enable ? 'High' : 'Low'}`} data-guide="EN" onClick={() => sim.setEnable(!enable)}>EN</button>
      <span>{enable ? 'High' : 'Low'}</span>
    </div>
  );
}

/** The same line as one press: EN is high while the button is down, and the chip reads when it is let go. */
function PulseButton() {
  const { sim, enable, ...strobe } = useStrobe();
  const raised = useRef(false);
  const slideOff = () => { if (raised.current) sim.releaseEnable(); raised.current = false; };
  return (
    <button className="pulse strobe" {...strobe} data-guide="pulse"
      onPointerDown={(e) => { if (e.button === 0 && !enable) { raised.current = true; sim.setEnable(true); } }}
      onPointerLeave={slideOff} onPointerCancel={slideOff}
      onClick={() => { raised.current = false; sim.pulse(); }}>Pulse EN</button>
  );
}

function Signal({ pin, name, on, onToggle }: { pin: string; name: string; on: boolean; onToggle(): void }) {
  return (
    <div className="signal">
      <button className="cap" aria-pressed={on} aria-label={`${pin}: ${name}`} data-guide={pin} onClick={onToggle}>{pin}</button>
      <span>{name}</span>
    </div>
  );
}

const FIELDS = {
  Hex: { max: 4, show: (v: number, short: boolean) => v.toString(16).toUpperCase().padStart(short ? 1 : 2, '0'), read: (t: string) => (/^(0x)?[\da-f]+$/i.test(t) ? parseInt(t, 16) : NaN) },
  Dec: { max: 3, show: (v: number) => String(v), read: (t: string) => (/^\d+$/.test(t) ? Number(t) : NaN) },
  Binary: { max: 8, show: (v: number, short: boolean) => bin(v, short ? 4 : 8), read: (t: string) => (/^[01]+$/.test(t) ? parseInt(t, 2) : NaN) },
  Char: { max: 2, show: (v: number) => (v >= 0x20 && v < 0x7e && v !== 0x5c ? String.fromCharCode(v) : ''), read: (t: string) => (t ? charCode([...t].at(-1)!) : NaN) },
};
type Field = keyof typeof FIELDS;

function Values({ fourBit }: { fourBit: boolean }) {
  const { sim, pins, shown, view } = useSimulator('pins', 'shown', 'view');
  const [draft, setDraft] = useState<{ field: Field; text: string; value: number } | null>(null);
  const value = fourBit ? pins.data >> 4 : pins.data;
  // What is being typed wins, until something else changes the pins.
  const typing = draft && (Number.isNaN(draft.value) || draft.value === value) ? draft : null;
  return (
    <div className="values" data-guide="values">
      {(Object.keys(FIELDS) as Field[]).map((field) => {
        const { max, show, read } = FIELDS[field];
        return (
          <label key={field} data-field={field}><span>{field}</span>
            <input value={typing?.field === field ? typing.text : show(value, fourBit)} maxLength={max} autoComplete="off" autoCapitalize="off" spellCheck={false}
              aria-invalid={(typing?.field === field && typing.text !== '' && Number.isNaN(typing.value)) || undefined}
              onFocus={(e) => e.target.select()} onBlur={() => setDraft(null)}
              onKeyDown={(e) => { if (e.key === 'Enter') { sim.pulse(); setDraft(null); e.currentTarget.select(); } }}
              onChange={(e) => {
                const n = read(e.target.value);
                const valid = Number.isInteger(n) && n >= 0 && n <= (fourBit ? 15 : 255);
                setDraft({ field, text: e.target.value, value: valid ? n : NaN });
                if (valid) sim.setPins({ data: fourBit ? n << 4 : n });
              }} />
          </label>
        );
      })}
      <svg viewBox="-7 -7 62 92" aria-hidden="true">
        <path className="dots-off" d={dots(Array(8).fill(31) as number[])} /><path className="dots-on" d={dots(glyphFor(shown.pins.data, view.customGlyphs))} />
      </svg>
    </div>
  );
}
