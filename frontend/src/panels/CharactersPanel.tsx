import { dots } from '../components/LcdDisplay';
import { Panel } from '../components/Panel';
import { useSimulator } from '../state/app-state';
import { setUi, useUi } from '../state/ui';
import { CharacterEditor } from './CharacterEditor';

const BLANK = dots(Array(8).fill(31) as number[]);

export function CharactersPanel() {
  const { view: { customGlyphs } } = useSimulator('view');
  const { slot } = useUi();
  const setSlot = (next: number | null) => setUi({ slot: next });
  return (
    <Panel id="characters" guide="characters">
      {slot !== null ? <CharacterEditor slot={slot} onSlot={setSlot} onClose={() => setSlot(null)} /> : (
        <div className="slots">
          {customGlyphs.map((g, i) => (
            <button key={i} data-guide={`character-${i}`} aria-label={`Edit character ${i}`} title={`Edit character ${i}`} onClick={() => setSlot(i)}>
              <svg viewBox="0 0 49 79" aria-hidden="true"><path className="slot-off" d={BLANK} /><path className="slot-on" d={dots(g)} /></svg>
              <span>{i}</span>
            </button>
          ))}
        </div>
      )}
    </Panel>
  );
}
