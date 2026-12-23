/**
 * Every colour in the app comes from here, as CSS variables. To add a theme,
 * add an entry: nothing else needs to change.
 */
export interface Theme {
  id: string;
  name: string;
  bg: string; surface: string; raised: string; border: string;
  text: string; secondary: string; muted: string;
  /** Headings, live pins, focus and links. */
  accent: string;
  /** Text on top of the accent. */
  onAccent: string;
  /** Log colour for characters. */
  data: string;
  /** EN and everything that pulses it, so the clock line stands out from the data. */
  pulse: string; onPulse: string;
  /** The module: circuit board, glass, and pixels when on and off. */
  lcd: { pcb: string; glass: string; on: string; off: string };
}

const YELLOW = { pulse: '#facc15', onPulse: '#00010a' };

export const THEMES: Theme[] = [
  { id: 'neonBlue', name: 'Neon Blue', bg: '#0f172a', surface: '#172136', raised: '#1c2941', border: '#2a3a56',
    text: '#e5e7eb', secondary: '#b7c9de', muted: '#94a8c2', accent: '#22d3ee', onAccent: '#00111a', data: '#7fdca0', ...YELLOW,
    lcd: { pcb: '#0c2f3a', glass: '#10201f', on: '#4dd0e1', off: '#1a302f' } },
  { id: 'classicGreen', name: 'Classic Green', bg: '#0a100b', surface: '#131d15', raised: '#1c2a1f', border: '#2c4131',
    text: '#e0ecdf', secondary: '#b2ccb3', muted: '#8dab90', accent: '#86dd78', onAccent: '#08170a', data: '#a9e4cf', pulse: '#f98080', onPulse: '#200606',
    lcd: { pcb: '#14532f', glass: '#a3c22c', on: '#1c2708', off: '#9ab827' } },
  { id: 'blueBacklight', name: 'Blue Backlight', bg: '#0d0f1b', surface: '#171a2c', raised: '#22263e', border: '#343a5a',
    text: '#e5e7f5', secondary: '#bcc1e0', muted: '#9aa1c8', accent: '#a3b1ff', onAccent: '#0f1330', data: '#86dccf', ...YELLOW,
    lcd: { pcb: '#12386b', glass: '#2342c4', on: '#f2f6ff', off: '#2c4dd0' } },
  { id: 'amber', name: 'Amber Terminal', bg: '#120e0a', surface: '#1f1912', raised: '#2d241a', border: '#463828',
    text: '#f1e7d8', secondary: '#d4c0a3', muted: '#b39d7e', accent: '#f5b95f', onAccent: '#201404', data: '#e4d98f', pulse: '#ff8f66', onPulse: '#230b02',
    lcd: { pcb: '#14532f', glass: '#1a1007', on: '#ffbb4d', off: '#2e2010' } },
  { id: 'crimson', name: 'Crimson', bg: '#130d10', surface: '#20161a', raised: '#2f2026', border: '#4a323b',
    text: '#f3e5e9', secondary: '#d8bbc4', muted: '#b8969f', accent: '#f78b9d', onAccent: '#260a11', data: '#f3be96', ...YELLOW,
    lcd: { pcb: '#26262b', glass: '#1b080c', on: '#ff6b76', off: '#331218' } },
];

const KEY = 'lcd-theme';

export function loadTheme(): Theme {
  let id: string | null = null;
  try { id = localStorage.getItem(KEY); } catch { /* private mode */ }
  return THEMES.find((t) => t.id === id) ?? THEMES[0]!;
}

export function applyTheme(theme: Theme): void {
  const { lcd, id, name: _, ...core } = theme;
  const { style } = document.documentElement;
  for (const [key, value] of Object.entries(core)) style.setProperty(`--${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, value);
  style.setProperty('--pcb', lcd.pcb);
  style.setProperty('--glass', lcd.glass);
  style.setProperty('--dot-on', lcd.on);
  style.setProperty('--dot-off', lcd.off);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme.bg);
  try { localStorage.setItem(KEY, id); } catch { /* the choice lasts for this visit */ }
}
