import { useState } from 'react';
import { AccountDialog } from './components/AccountDialog';
import { LcdDisplay } from './components/LcdDisplay';
import { Status } from './components/Status';
import { Navbar } from './components/Navbar';
import { SettingsDialog } from './components/SettingsDialog';
import { AssistantWidget } from './panels/AssistantWidget';
import { LogDrawer } from './panels/LogDrawer';
import { PANEL_VIEWS } from './panels/registry';
import { Spotlight } from './components/Spotlight';
import { GuideProvider } from './state/app-state';
import { NavIcon, type NavIconName } from './components/NavIcon';
import { PANELS, type PanelId, type Side } from './state/arrangement';
import { toggleSide, useLayout } from './state/layout';
import { reveal, setUi, showTab, useUi, type Tab } from './state/ui';

/** Phones use Pins, Text, Controls and Learn. Tablets have room to merge Text into Pins and keep Learn open beside it. */
const TABS: [Tab & NavIconName, string][] = [['pins', 'Pins'], ['text', 'Text'], ['controls', 'Controls'], ['guide', 'Learn'], ['logs', 'Logs']];
/** The parts of Learn on a phone. */
const LEARN: [Tab, string][] = [['guide', 'Guides'], ['decode', 'This byte'], ['logs', 'Log']];

/**
 * With room, the bench: panels in three columns that can be moved, minimised and
 * hidden (state/layout.ts). On tablets and phones: tabs, one section at a time
 * under the display, which always stays in view.
 */
export function App() {
  const { tab, left, logsOpen } = useUi();
  const { bench, now, dragging } = useLayout();
  const about = (id: PanelId) => id === 'guides' || id === 'reference';
  const panels = (ids: PanelId[]) => ids.map((id) => { const View = PANEL_VIEWS[id]; return <View key={id} />; });
  const closed = (side: Side) => bench && (now.closed.includes(side) || (now[side].length === 0 && !dragging));
  const [dialog, setDialog] = useState<'settings' | 'account' | null>(() =>
    new URLSearchParams(location.search).get('signin') === 'failed' ? 'account' : null);

  return (
    <GuideProvider>
      <div className="app" data-tab={tab} data-dragging={dragging ? true : undefined}>
        <Navbar onSettings={() => setDialog('settings')} onAccount={() => setDialog('account')} />
        <main className="workspace" data-left={closed('left') ? 'closed' : 'open'} data-right={closed('right') ? 'closed' : 'open'}>
          <div className="lcd-area"><LcdDisplay />{now.strips.includes('status') && <Status />}</div>
          {!bench && LEARN.some(([id]) => id === tab) && <div className="segments learn-switch" role="group" aria-label="Learn">
            {LEARN.map(([id, name]) => <button key={id} aria-pressed={tab === id} onClick={() => showTab(id)}>{name}</button>)}
          </div>}
          <aside className="left" data-column="left" inert={closed('left')} aria-label="Left panels">
            {!bench && <div className="segments left-switch" role="group" aria-label="Left panel">
              <button aria-pressed={left === 'decode'} onClick={() => setUi({ left: 'decode' })}>Explain</button>
              <button aria-pressed={left === 'guide'} onClick={() => setUi({ left: 'guide' })}>Guide</button>
            </div>}
            {panels(bench ? now.left : now.left.filter((id) => about(id) === (left === 'guide')))}
          </aside>
          <section className="center" data-column="center" aria-label="Middle panels">
            {panels(now.center)}
          </section>
          <aside className="right" data-column="right" inert={closed('right')} aria-label="Right panels">
            {panels(now.right)}
          </aside>
          {bench && (['left', 'right'] as const).map((side) => now[side].length > 0 && (
            <button key={side} className="side-toggle" data-side={side} aria-expanded={!closed(side)} title={closed(side) ? `Bring back the ${side} panels` : `Push the ${side} panels away`} aria-label={`${side === 'left' ? 'Left' : 'Right'} panels`} onClick={() => toggleSide(side)}>
              <svg viewBox="0 0 12 12" aria-hidden="true"><path d="m7.5 3-3 3 3 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              {closed(side) && <span>{PANELS[now[side][0]!].title}{now[side].length > 1 && ` +${now[side].length - 1}`}</span>}
            </button>
          ))}
          {now.strips.includes('logs') && <LogDrawer open={logsOpen} onToggle={() => setUi({ logsOpen: !logsOpen })} />}
        </main>
        <nav className="tabs" aria-label="Sections">
          {TABS.map(([id, name]) => <button key={id} className={`tab-${id}`} aria-current={tab === id || undefined} data-learn={(id === 'guide' && LEARN.some(([part]) => part === tab)) || undefined} onClick={() => showTab(id)}><NavIcon name={id} />{name}</button>)}
          <button onClick={() => setUi({ chat: true })}><NavIcon name="chat" />Chat</button>
        </nav>
        <AssistantWidget onSignIn={() => setDialog('account')} onLog={() => reveal('logs')} />
      </div>
      <SettingsDialog open={dialog === 'settings'} onClose={() => setDialog(null)} />
      <Spotlight />
      <AccountDialog open={dialog === 'account'} onClose={() => setDialog(null)} />
    </GuideProvider>
  );
}
