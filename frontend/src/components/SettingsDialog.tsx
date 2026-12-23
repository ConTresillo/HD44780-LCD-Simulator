import { useState } from 'react';
import { applyTheme, loadTheme, THEMES } from '../themes';
import { Dialog } from './Dialog';

export function SettingsDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const [active, setActive] = useState(loadTheme);
  return (
    <Dialog open={open} onClose={onClose} title="Settings">
      <h3 className="label">Theme</h3>
      <div className="theme-list" role="radiogroup" aria-label="Theme">
        {THEMES.map((t) => (
          <button key={t.id} role="radio" aria-checked={t === active} onClick={() => { applyTheme(t); setActive(t); }}
            style={{ background: t.surface, color: t === active ? t.accent : t.secondary, borderColor: t === active ? t.accent : t.border, boxShadow: t === active ? `0 0 14px ${t.accent}55` : 'none' }}>
            <span className="swatch" style={{ background: t.lcd.glass, color: t.lcd.on, borderColor: t.lcd.pcb, textShadow: `0 0 8px ${t.lcd.on}` }}>LCD</span>
            {t.name}
            {t === active && <span className="active-mark">✓ Active</span>}
          </button>
        ))}
      </div>
    </Dialog>
  );
}
