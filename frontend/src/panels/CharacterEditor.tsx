import { useEffect, useRef, useState } from 'react';
import { hex } from '../format';
import { useSimulator } from '../state/app-state';

export function CharacterEditor({ slot, onSlot, onClose }: { slot: number; onSlot(slot: number): void; onClose(): void }) {
  const { sim, view: { customGlyphs, registers } } = useSimulator('view');
  const [draft, setDraft] = useState<number[] | null>(null);
  const top = useRef<HTMLDivElement>(null);
  // The editor is taller than the row of characters it replaces.
  useEffect(() => { const t = setTimeout(() => top.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 360); return () => clearTimeout(t); }, []);
  const rows = draft ?? customGlyphs[slot]!;
  const setRow = (row: number, value: number) => setDraft(rows.map((r, i) => (i === row ? value : r)));
  const go = (to: number) => { setDraft(null); onSlot((to + 8) % 8); };
  return (
    <div className="characters fade-in" data-guide="editor" ref={top}>
      <div className="editor-head">
        <button className="key" onClick={onClose}>← All</button>
        <p className="label">Character {slot}{draft && <em>Not saved</em>}</p>
        <button className="key square" onClick={() => go(slot - 1)} aria-label="Previous character">‹</button>
        <button className="key square" onClick={() => go(slot + 1)} aria-label="Next character">›</button>
      </div>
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
      <div className="key-grid editor-keys" data-columns="2">
        <button className="key live wide" disabled={!draft} onClick={() => { sim.act((lcd) => lcd.defineCharacter(slot, rows)); setDraft(null); }}>Latch to hardware</button>
        <button className="key" onClick={() => setDraft(Array(8).fill(0) as number[])}>Empty</button>
        <button className="key" disabled={!!draft} onClick={() => sim.act((lcd) => { if (!registers.displayOn) lcd.begin(); lcd.send(true, slot); })}>Print it</button>
      </div>
      <p className="note">Each row is one byte in character memory. Latching writes all eight.</p>
    </div>
  );
}
