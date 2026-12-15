import type { ComponentType, ReactNode } from "react";

import type { ConsoleState, JoinedPhoneState, PhoneState, ScreenState } from "../api";

/** The console's write: shows the state it returns, or the refusal. */
export type ConsoleAct = (action: () => Promise<ConsoleState>) => Promise<void>;

/** The console's write on the board: true if it landed. Refused because the board changed
 * elsewhere, it also reloads, so the board shows as it is now. */
export type BoardAct = (action: () => Promise<ConsoleState>) => Promise<boolean>;

/** A phone's write: shows the state it returns; false, with the reason shown, if it was refused. */
export type PhoneAct = (action: () => Promise<PhoneState>) => Promise<boolean>;

export interface ConsoleViewProps {
  id: number;
  state: ConsoleState;
  act: ConsoleAct;
  boardAct: BoardAct;
  /** Looking back at the phase once it has finished: no controls. */
  readOnly: boolean;
}

/** The live-check banner's rows run most urgent first, in this order. */
export const CHECK_ORDER = ["owner", "L4", "locked", "L1", "L2", "L3"] as const;

export type CheckKind = (typeof CHECK_ORDER)[number];

export interface Check {
  /** Unique among the open checks. */
  key: string;
  kind: CheckKind;
  row: ReactNode;
  under?: ReactNode;
}

/** The checks in banner order; checks of one kind keep the order they were found in. */
export function byCheckOrder(checks: Check[]): Check[] {
  return [...checks].sort((a, b) => CHECK_ORDER.indexOf(a.kind) - CHECK_ORDER.indexOf(b.kind));
}

export interface ConsoleChecksProps {
  id: number;
  state: ConsoleState;
  act: ConsoleAct;
  /** Back to the live phase, with this correction item worked on and this field focused. */
  goTo: (item: number, field: string) => void;
}

/** The pieces every phone branch places around its own content, each in the branch's own order. */
export interface PhoneChrome {
  lostConnection: ReactNode;
  alert: ReactNode;
  footer: ReactNode;
  joinedAs: ReactNode;
}

export interface PhoneViewProps {
  state: JoinedPhoneState;
  act: PhoneAct;
  chrome: PhoneChrome;
}

export interface ScreenViewProps {
  state: ScreenState;
}

/** What one phase shows on each surface; a surface it leaves out renders as it did before. */
export interface PhaseViews {
  /** The console's action title for the phase; without it, the phase's name. */
  title?: string;
  /** The line under that title. */
  intro?: string;
  Console?: ComponentType<ConsoleViewProps>;
  consoleChecks?: (props: ConsoleChecksProps) => Check[];
  Phone?: ComponentType<PhoneViewProps>;
  Screen?: ComponentType<ScreenViewProps>;
  /** Advance's text; without it, "Advance to [code] [name]" of the next phase. */
  advanceLabel?: ReactNode;
  /** The line under Advance. */
  advanceCaption?: (state: ConsoleState) => ReactNode;
  /** Whether a dim "Next · [code] [name]" kicker sits above Advance. */
  advanceNextKicker?: boolean;
  /** What sits between that kicker and Advance; `next` is the kicker's text. */
  AdvanceAbove?: ComponentType<{ state: ConsoleState; next: string }>;
}
