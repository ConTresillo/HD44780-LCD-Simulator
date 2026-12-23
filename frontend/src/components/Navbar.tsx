import { models } from '@lcd/core';
import { chooseModel, useSession, useSimulator } from '../state/app-state';

export function Navbar({ onSettings, onAccount }: { onSettings(): void; onAccount(): void }) {
  const { sim, model, canUndo, busy } = useSimulator();
  const { me, offline } = useSession();
  return (
    <header className="navbar">
      <h1 className="neon-title">HD44780 <span>LCD Simulator</span></h1>
      <div className="navbar-right">
        <span className="pill status" data-state={busy ? 'busy' : 'ready'}>{busy ? 'Running' : 'Ready'}</span>
        <span className="pill link-state" data-state={me ? 'online' : 'offline'} title="The assistant's server">{me ? 'Connected' : offline ? 'Offline' : 'Connecting'}</span>
        <select className="key" value={model.id} aria-label="Display model" onChange={(e) => chooseModel(e.target.value)}>
          {models.list().map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <button className="key square" onClick={() => sim.undo()} disabled={!canUndo} aria-label="Undo" title="Undo">↶</button>
        <button className="key account" onClick={onAccount}>{me?.signedIn ? me.name : 'Sign in'}</button>
        <button className="key square" onClick={onSettings} aria-label="Settings and themes" title="Settings and themes">⚙</button>
      </div>
    </header>
  );
}
