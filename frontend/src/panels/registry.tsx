import type { ComponentType } from 'react';
import type { PanelId } from '../state/arrangement';
import { CharactersPanel } from './CharactersPanel';
import { CommandList } from './CommandList';
import { DisplayPanel, MovePanel, SetupPanel } from './ControlPanels';
import { GuidesPanel, ReferencePanel } from './GuidePanel';
import { InterpreterPanel } from './InterpreterPanel';
import { QuickSend } from './QuickSend';
import { SignalHub } from './SignalHub';

/** What fills each panel. Names, homes and views are in state/arrangement.ts. */
export const PANEL_VIEWS: Record<PanelId, ComponentType> = {
  explain: InterpreterPanel, instructions: CommandList, guides: GuidesPanel, reference: ReferencePanel,
  pins: SignalHub, quick: QuickSend,
  display: DisplayPanel, move: MovePanel, setup: SetupPanel, characters: CharactersPanel,
};
