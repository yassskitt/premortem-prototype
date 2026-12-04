import type * as React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary = the one accent next action per screen · solid = ink, in-place (Add, Copy) · secondary = ink outline · fix = accent outline on a check row · link = underlined text */
  variant?: 'primary' | 'solid' | 'secondary' | 'fix' | 'link';
  /** Full width (phones). */
  block?: boolean;
  /** Appends a → after the label (primary next actions). */
  arrow?: boolean;
  /** Renders an <a> instead of a <button>. */
  href?: string;
}
export declare function Button(props: ButtonProps): React.ReactElement;

export interface ChipProps {
  /** needed · hold · acked · note · clear (check levels) · ai (Suggested edit · AI) · owner · role · tag · status · status-on */
  level?: 'needed' | 'hold' | 'acked' | 'note' | 'clear' | 'ai' | 'owner' | 'role' | 'tag' | 'status' | 'status-on';
  /** Defaults to the level's word (Needed, Hold, Ack’d, Note, ✓, Suggested edit · AI). */
  children?: React.ReactNode;
  className?: string;
}
export declare function Chip(props: ChipProps): React.ReactElement;

export interface KickerProps { tone?: 'accent' | 'dim' | 'ink'; children?: React.ReactNode; className?: string }
export declare function Kicker(props: KickerProps): React.ReactElement;

export interface TitleProps {
  as?: 'h1' | 'h2' | 'h3';
  size?: 'sm' | 'md' | 'lg';
  /** The italic second half, at most one per title. */
  turn?: React.ReactNode;
  kicker?: React.ReactNode;
  standfirst?: React.ReactNode;
  id?: string;
  children?: React.ReactNode;
  className?: string;
}
export declare function Title(props: TitleProps): React.ReactElement;

export interface MastheadProps { name?: string; /** The edition date, e.g. “Thursday, April 1, 2027”. */ date?: string; className?: string }
export declare function Masthead(props: MastheadProps): React.ReactElement;

export interface HeadlineProps {
  /** The decision's short name, set by the owner (≤40 characters). Renders “[name] fails”. */
  name: string;
  /** The line under the failure headline, e.g. “It's April. It failed. Each of you may hold a piece of why.” */
  line?: React.ReactNode;
  /** Corrected edition: the revised headline shown above the struck failure headline. */
  revised?: string;
  size?: 'md' | 'lg';
  as?: 'h1' | 'h2';
  className?: string;
}
export declare function Headline(props: HeadlineProps): React.ReactElement;

export interface FieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label: React.ReactNode;
  hint?: React.ReactNode;
  multiline?: boolean;
  rows?: number;
  /** Display face, larger: for the decision's name. */
  display?: boolean;
  invalid?: boolean;
  /** Shows “n / maxLength” beside the hint. */
  showCount?: boolean;
}
export declare function Field(props: FieldProps): React.ReactElement;

export interface CheckRowProps {
  level: 'needed' | 'hold' | 'acked' | 'note' | 'clear';
  title: React.ReactNode;
  hint?: React.ReactNode;
  /** A Button (fix or secondary) on the row. */
  action?: React.ReactNode;
  /** The check's id, e.g. D5, C3, L4. */
  checkId?: string;
  children?: React.ReactNode;
  className?: string;
}
export declare function CheckRow(props: CheckRowProps): React.ReactElement;

export interface Step { label: string; state?: 'done' | 'now' | 'later'; /** e.g. “1 Hold”, “1 Needed”. */ badge?: string }
export interface StepTrackProps { steps: Step[]; label?: string; className?: string }
export declare function StepTrack(props: StepTrackProps): React.ReactElement;

export interface CopyBlockProps { text: string; label?: React.ReactNode | false; buttonLabel?: string; onCopy?: () => void; className?: string }
export declare function CopyBlock(props: CopyBlockProps): React.ReactElement;

export interface OffRecordCardProps { /** Replaces the middle line only; the privacy sentence is fixed. */ children?: React.ReactNode; className?: string }
export declare function OffRecordCard(props: OffRecordCardProps): React.ReactElement;

export interface SuggestedEditProps { text: string; /** Name of the person who accepted it. */ acceptedBy?: string; onAccept?: () => void; onIgnore?: () => void; className?: string }
export declare function SuggestedEdit(props: SuggestedEditProps): React.ReactElement;

export interface PersonRowProps { name: string; initials?: string; role?: string; tag?: string; tagKind?: 'owner' | 'role' | 'tag'; className?: string }
export declare function PersonRow(props: PersonRowProps): React.ReactElement;

export interface StatProps {
  value: React.ReactNode;
  label: React.ReactNode;
  /** Answers counted. Below `min`, the value is hidden and a dash shows with why. */
  count?: number;
  min?: number;
  note?: React.ReactNode;
  className?: string;
}
export declare function Stat(props: StatProps): React.ReactElement;

export interface Phase { label: string; state?: 'done' | 'now' | 'later'; /** Defaults to the session numbering, starting at 02. */ num?: string }
export interface PhaseStripProps { phases: Phase[]; label?: string; className?: string }
export declare function PhaseStrip(props: PhaseStripProps): React.ReactElement;

export interface PhaseTimerProps {
  /** Seconds left in the phase. Negative = over budget (shows +m:ss in accent and a Note). */
  secondsLeft: number;
  /** The phase's time budget in seconds. */
  budget: number;
  label?: string;
  /** lg for the shared screen. */
  size?: 'md' | 'lg';
  className?: string;
}
export declare function PhaseTimer(props: PhaseTimerProps): React.ReactElement;

export interface ConfidenceRatingProps { value?: number; defaultValue?: number; onChange?: (v: number) => void; /** After saving: shows “✓ Rating saved, off the record.” */ sealed?: boolean; question?: string; className?: string }
export declare function ConfidenceRating(props: ConfidenceRatingProps): React.ReactElement;

export interface PieceProps { text: string; /** The contributor who shared it, by name. */ author?: string; plusOnes?: number; /** A suggested edit that a named person accepted. */ ai?: boolean; acceptedBy?: string; id?: string; className?: string }
export declare function Piece(props: PieceProps): React.ReactElement;

export interface TurnCardProps { name: string; role?: string; /** The piece being shared; omit while they choose. */ text?: string; pass?: number; /** e.g. “4 of 6”. */ position?: string; next?: string; className?: string }
export declare function TurnCard(props: TurnCardProps): React.ReactElement;

export interface Group { id?: string; name: string; pieces: PieceProps[] }
export interface GroupBoardProps { groups: Group[]; /** Pieces kept on their own. */ loose?: PieceProps[]; className?: string }
export declare function GroupBoard(props: GroupBoardProps): React.ReactElement;

export interface VoteItem { id?: string; name: string; votes: number; rank?: number; meta?: string; /** lead = the top item · top = in the correction · tied · watch = watch list */ state?: 'lead' | 'top' | 'tied' | 'watch' }
export interface VoteBarsProps { items: VoteItem[]; /** False until everyone has voted: shows only how many are in. */ revealed?: boolean; voters?: number; voted?: number; className?: string }
export declare function VoteBars(props: VoteBarsProps): React.ReactElement;

export interface VoteStepperProps { items: { id: string; name: string }[]; votes?: Record<string, number>; defaultVotes?: Record<string, number>; onChange?: (votes: Record<string, number>) => void; total?: number; perItemMax?: number; className?: string }
export declare function VoteStepper(props: VoteStepperProps): React.ReactElement;

declare global {
  interface Window {
    AdvanceEdition: {
      Button: typeof Button; Chip: typeof Chip; Kicker: typeof Kicker; Title: typeof Title; Masthead: typeof Masthead;
      Headline: typeof Headline; Field: typeof Field; CheckRow: typeof CheckRow; StepTrack: typeof StepTrack;
      CopyBlock: typeof CopyBlock; OffRecordCard: typeof OffRecordCard; SuggestedEdit: typeof SuggestedEdit;
      PersonRow: typeof PersonRow; Stat: typeof Stat; PhaseStrip: typeof PhaseStrip; PhaseTimer: typeof PhaseTimer;
      ConfidenceRating: typeof ConfidenceRating; Piece: typeof Piece; TurnCard: typeof TurnCard; GroupBoard: typeof GroupBoard;
      VoteBars: typeof VoteBars; VoteStepper: typeof VoteStepper;
      /** “Unshared notes are deleted after the sharing round. Only the count is kept.” */
      PRIVACY: string;
    };
  }
}
