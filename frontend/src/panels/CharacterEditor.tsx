import { useState } from 'react';
import { hex } from '../format';
import { useSimulator } from '../state/app-state';

export function CharacterEditor({ slot, onSlot, onClose }: { slot: number; onSlot(slot: number): void; onClose(): void }) {
  const { sim, view: { customGlyphs, registers } } = useSimulator();
  const [draft, setDraft] = useState<number[] | null>(null);
  const rows = draft ?? customGlyphs[slot]!;
  const setRow = (row: number, value: number) => setDraft(rows.map((r, i) => (i === row ? value : r)));
  const go = (to: number) => { setDraft(null); onSlot((to + 8) % 8); };
  return (
    <section className="card characters" data-guide="editor">
      <div className="editor-head">
        <button className="key" onClick={onClose}>← Controls</button>
        <button className="key square" onClick={() => go(slot - 1)} aria-label="Previous character">‹</button>
        <button className="key square" onClick={() => go(slot + 1)} aria-label="Next character">›</button>
      </div>
      <h2 className="label">Custom character {slot}{draft && <em>Not saved</em>}</h2>
      <div className="editor">
        {rows.map((r, row) => (
          <div key={row}>
            {[4, 3, 2, 1, 0].map((bit, col) => (
              <button key={bit} className="pixel" aria-pressed={((r >> bit) & 1) === 1} aria-label={`Row ${row + 1}, column ${col + 1}`} onClick={() => setRow(row, r ^ (1 << bit))} />
            ))}
            <code>{hex(r)}</code>
          </div>
        ))}
      </div>
      <div className="key-grid" data-columns="2">
        <button className="key live wide" disabled={!draft} onClick={() => { sim.act((lcd) => lcd.defineCharacter(slot, rows)); setDraft(null); }}>Latch to hardware</button>
        <button className="key" onClick={() => setDraft(Array(8).fill(0) as number[])}>Empty</button>
        <button className="key" disabled={!!draft} onClick={() => sim.act((lcd) => { if (!registers.displayOn) lcd.begin(); lcd.send(true, slot); })}>Print it</button>
      </div>
      <p className="note">Each row is one byte in character memory. Latching writes all eight.</p>
    </section>
  );
}
