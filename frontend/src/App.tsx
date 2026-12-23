import { useState } from 'react';
import { AccountDialog } from './components/AccountDialog';
import { LcdDisplay } from './components/LcdDisplay';
import { Status } from './components/Status';
import { Navbar } from './components/Navbar';
import { SettingsDialog } from './components/SettingsDialog';
import { AssistantWidget } from './panels/AssistantWidget';
import { CommandList } from './panels/CommandList';
import { ControlPanel } from './panels/ControlPanel';
import { GuidePanel } from './panels/GuidePanel';
import { InterpreterPanel } from './panels/InterpreterPanel';
import { LogDrawer } from './panels/LogDrawer';
import { SignalHub } from './panels/SignalHub';
import { Spotlight } from './components/Spotlight';
import { GuideProvider } from './state/app-state';
import { setUi, showTab, useUi, type Tab } from './state/ui';

const TABS: [Tab, string][] = [['pins', 'Pins'], ['decode', 'Explain'], ['guide', 'Guide'], ['controls', 'Controls'], ['logs', 'Logs']];

/**
 * Laptop: interpreter | display and bus | controls, with the log drawer below.
 * Tablet: the left panel stays and tabs swap the rest. Phone: one tab at a time
 * under the display. The CSS decides; `tab` is ignored where everything fits.
 */
export function App() {
  const { tab, left, logsOpen } = useUi();
  const [dialog, setDialog] = useState<'settings' | 'account' | null>(() =>
    new URLSearchParams(location.search).get('signin') === 'failed' ? 'account' : null);

  return (
    <GuideProvider>
      <div className="app" data-tab={tab}>
        <Navbar onSettings={() => setDialog('settings')} onAccount={() => setDialog('account')} />
        <main className="workspace">
          <div className="lcd-area"><LcdDisplay /><Status /></div>
          <aside className="left" aria-label="Explanations and guide">
            <div className="segments left-switch" role="group" aria-label="Left panel">
              <button aria-pressed={left === 'decode'} onClick={() => setUi({ left: 'decode' })}>Explain</button>
              <button aria-pressed={left === 'commands'} onClick={() => setUi({ left: 'commands' })}>Commands</button>
              <button aria-pressed={left === 'guide'} onClick={() => setUi({ left: 'guide' })}>Guide</button>
            </div>
            {left === 'decode' ? <InterpreterPanel /> : left === 'commands' ? <section className="card"><h2 className="label">All commands</h2><CommandList /></section> : <GuidePanel />}
          </aside>
          <section className="center" aria-label="Pins">
            <SignalHub />
          </section>
          <aside className="right" aria-label="Controls">
            <ControlPanel />
          </aside>
          <LogDrawer open={logsOpen} onToggle={() => setUi({ logsOpen: !logsOpen })} />
        </main>
        <nav className="tabs" aria-label="Sections">
          {TABS.map(([id, name]) => <button key={id} className={`tab-${id}`} aria-current={tab === id} onClick={() => showTab(id)}>{name}</button>)}
        </nav>
        <AssistantWidget onSignIn={() => setDialog('account')} onLog={() => showTab('logs')} />
      </div>
      <SettingsDialog open={dialog === 'settings'} onClose={() => setDialog(null)} />
      <Spotlight />
      <AccountDialog open={dialog === 'account'} onClose={() => setDialog(null)} />
    </GuideProvider>
  );
}
