import { useEffect, useRef, useState } from "react";

import type {
  Closing,
  ConsoleClosing,
  ConsoleContributor,
  ConsoleCorrectionItem,
  Correction,
  CorrectionChange,
  CorrectionItem,
  CorrectionPart,
  Metrics,
  OwnersCall,
  PhaseTaken,
  Totals,
} from "./api";
import { Button, Chip, Field, Headline, Kicker, Title } from "./ui";
import { voteCount } from "./Vote";

/** A correction field saves this long after typing stops. */
export const SAVE_AFTER_MS = 300;
const MAX_FIX = 280;
const MAX_SIGN = 280;
const MAX_OWNER = 40;

export const REVISED_HEADLINE = "Plan revised before launch";
export const PRIVACY = "Nobody sees your number. The room sees only the total.";
export const TOO_FEW = "Too few answers to show";
export const ONE_OWNER = "One person, not a team.";

export const CALLS: Record<OwnersCall, string> = {
  go: "Go ahead with the corrections",
  hold: "Hold until the corrections are in",
  rethink: "Rethink the decision",
};

const PART_NAMES: Record<CorrectionPart, string> = { fix: "a fix", owner: "an owner", sign: "a sign to watch" };

/** "A", "A and B", "A, B and C". */
export function list(parts: string[]): string {
  if (parts.length < 2) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/** L4: what each top item still needs, or null when the edition is ready to print. */
export function notReadyToPrint(correction: Correction): string | null {
  const needs = correction.items
    .filter((i) => i.missing.length > 0)
    .map((i) => `${i.title} needs ${list(i.missing.map((p) => PART_NAMES[p]))}`);
  return needs.length > 0 ? needs.join("; ") : null;
}

function Pieces({ item }: { item: CorrectionItem }) {
  return (
    <ul className="rows pieces" aria-label={`Pieces in ${item.title}`}>
      {item.pieces.map((p) => (
        <li key={p.id}>
          <span>
            <strong>{p.speaker}</strong>: {p.text}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A top item's fix, owner and sign to watch, read-only. */
function Fixes({ item }: { item: CorrectionItem }) {
  const rows: [string, string][] = [
    ["Fix", item.fix],
    ["Owner", item.owner],
    ["Sign to watch", item.sign],
  ];
  return (
    <dl className="fixes" aria-label={`Correction for ${item.title}`}>
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="label">{label}</dt>
          <dd>{value || <span className="hint">Not yet</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The item being worked on, as the screen and the phones follow it. */
export function WorkingItem({ correction }: { correction: Correction }) {
  const item = correction.items.find((i) => i.id === correction.working);
  if (!item) return <p className="hint">Nothing to correct</p>;
  return (
    <>
      <Title as="h2">{item.title}</Title>
      <Pieces item={item} />
      <Fixes item={item} />
    </>
  );
}

interface SavedFieldProps {
  id: string;
  label: string;
  value: string;
  maxLength: number;
  list?: string;
  onSave: (text: string) => Promise<unknown>;
}

/** A text field that saves itself once typing stops. What's typed stays shown while the field is
 * in use, so a poll can't overwrite it; then the field shows the saved value again. */
function SavedField({ id, label, value, maxLength, list, onSave }: SavedFieldProps) {
  const [draft, setDraft] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const editing = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  function settle() {
    if (!editing.current && timer.current === undefined) setDraft(undefined);
  }

  function onChange(text: string) {
    setDraft(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      // Empty would be refused; the saved value comes back once the field is left.
      if (text.trim()) void onSave(text.trim()).then(settle);
      else settle();
    }, SAVE_AFTER_MS);
  }

  return (
    <Field
      className="field-wide"
      label={label}
      id={id}
      list={list}
      maxLength={maxLength}
      value={draft ?? value}
      onFocus={() => {
        editing.current = true;
      }}
      onBlur={() => {
        editing.current = false;
        settle();
      }}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

interface ConsoleCorrectionProps {
  correction: Correction<ConsoleCorrectionItem>;
  contributors: ConsoleContributor[];
  onSave: (item: number, change: CorrectionChange) => Promise<unknown>;
  onWorkOn: (item: number) => Promise<unknown>;
  /** Looking back at a finished 08: each item's fix, owner and sign as text, and no controls. */
  readOnly?: boolean;
}

/** Each top item with its three fields, and which one the screen and phones show. */
export function ConsoleCorrection({
  correction,
  contributors,
  onSave,
  onWorkOn,
  readOnly = false,
}: ConsoleCorrectionProps) {
  if (correction.items.length === 0) return <p className="hint">Nothing to correct</p>;
  /** A name in the room is saved as that contributor; any other as someone not in the room. */
  const owner = (text: string): CorrectionChange => {
    const found = contributors.find((c) => c.name === text);
    return found ? { owner_id: found.id } : { owner_name: text };
  };
  return (
    <>
      <datalist id="in-the-room">
        {contributors.map((c) => (
          <option key={c.id} value={c.name} />
        ))}
      </datalist>
      {correction.items.map((item, place) => (
        <section key={item.id} className="paper correction-item" aria-label={item.title}>
          <p className="result-title">
            {item.title}
            {place === 0 && <Chip level="needed">Lead story</Chip>}
          </p>
          <Pieces item={item} />
          {readOnly ? (
            <Fixes item={item} />
          ) : (
            <>
              <SavedField
                id={`fix-${item.id}`}
                label={`Fix for ${item.title}`}
                value={item.fix}
                maxLength={MAX_FIX}
                onSave={(fix) => onSave(item.id, { fix })}
              />
              <SavedField
                id={`owner-${item.id}`}
                label={`Owner for ${item.title}`}
                value={item.owner}
                maxLength={MAX_OWNER}
                list="in-the-room"
                onSave={(text) => onSave(item.id, owner(text))}
              />
              <p className="hint">{ONE_OWNER}</p>
              <SavedField
                id={`sign-${item.id}`}
                label={`Sign to watch for ${item.title}`}
                value={item.sign}
                maxLength={MAX_SIGN}
                onSave={(sign) => onSave(item.id, { sign })}
              />
              {item.id === correction.working ? (
                <p className="hint">On the screen and phones</p>
              ) : (
                <Button variant="secondary" onClick={() => void onWorkOn(item.id)}>
                  Show {item.title} on the screen
                </Button>
              )}
            </>
          )}
        </section>
      ))}
    </>
  );
}

function confidenceShift({ before, after, scale }: NonNullable<Totals["confidence"]>): string {
  const unit = scale === 100 ? "%" : "";
  return `${before}${unit} before, ${after}${unit} after`;
}

function saidEverything(said: NonNullable<Totals["said_everything"]>): string {
  return said.average === null ? `${said.yes} of ${said.of} said yes` : `${said.average} of 5`;
}

/** The room totals with the privacy sentence; each one too few answered says so. */
export function RoomTotals({ totals }: { totals: Totals }) {
  const { confidence, said_everything: said } = totals;
  return (
    <section aria-label="Room totals">
      <Kicker tone="dim">The room</Kicker>
      <ul className="rows">
        <li>
          <span>Confidence</span>
          <span>{confidence ? confidenceShift(confidence) : TOO_FEW}</span>
        </li>
        <li>
          <span>Said everything?</span>
          <span>{said ? saidEverything(said) : TOO_FEW}</span>
        </li>
      </ul>
      <p className="hint">{PRIVACY}</p>
    </section>
  );
}

interface EditionProps {
  decisionName: string;
  closing: Closing;
  /** The console's items carry their votes, which it shows. */
  items: (CorrectionItem | ConsoleCorrectionItem)[];
  /** lg on the shared screen. */
  size?: "md" | "lg";
}

/** The corrected edition, once printed: the failure headline struck, the revised one above it,
 * the owner's call, the top items with their fixes, and the room totals. */
export function Edition({ decisionName, closing, items, size }: EditionProps) {
  return (
    <article className="edition" aria-label="Corrected edition">
      <Headline name={decisionName} revised={REVISED_HEADLINE} size={size} />
      <Kicker tone="dim">The owner's call</Kicker>
      <p className="call">{closing.call ? CALLS[closing.call] : "The owner hasn't made the call"}</p>
      {items.length > 0 && (
        <section aria-label="The correction">
          <Kicker tone="dim">The correction</Kicker>
          {items.map((item) => (
            <div key={item.id} className="edition-item">
              <p className="result-title">{item.title}</p>
              {"votes" in item && <p className="hint">{voteCount(item.votes)}</p>}
              <Fixes item={item} />
            </div>
          ))}
        </section>
      )}
      {closing.totals && <RoomTotals totals={closing.totals} />}
    </article>
  );
}

/** A phase's time against its budget, with the overrun marked once it is a whole minute, as
 * the console's live over-time check does. */
function PhaseTime({ phase }: { phase: PhaseTaken }) {
  const minutes = Math.floor(phase.seconds / 60);
  const over = Math.floor((phase.seconds - phase.budget_minutes * 60) / 60);
  return (
    <>
      {minutes} of {phase.budget_minutes} min
      {over >= 1 && (
        <>
          {" "}
          <Chip level="note">+{over} min</Chip>
        </>
      )}
    </>
  );
}

/** How the session went, kept at print: counts, and each phase's time against its budget. */
export function HowItWent({ metrics }: { metrics: Metrics }) {
  const { people, notes, board, ballots } = metrics;
  const counts: [string, number][] = [
    ["Joined", people.joined],
    ["Joined late", people.joined_late],
    ["Removed", people.removed],
    ["Pieces shared", notes.shared],
    ["Notes deleted unshared", notes.deleted_unshared],
    ["Marked already said", notes.already_said],
    ["Board items", board.items],
    ["Questions asked", board.questions_asked],
    ["Questions answered", board.questions_answered],
    ["Ballots cast", ballots.cast],
  ];
  return (
    <section aria-label="How it went">
      <Kicker tone="dim">How it went</Kicker>
      <ul className="rows">
        {counts.map(([label, n]) => (
          <li key={label}>
            <span>{label}</span>
            <span>{n}</span>
          </li>
        ))}
      </ul>
      <table className="phase-times" aria-label="Time taken">
        <thead>
          <tr>
            <th scope="col">Phase</th>
            <th scope="col">Time taken</th>
          </tr>
        </thead>
        <tbody>
          {metrics.phases.map((p) => (
            <tr key={p.phase}>
              <th scope="row">
                {p.phase} {p.name}
              </th>
              <td>
                <PhaseTime phase={p} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

interface ConsoleClosingProps {
  decisionName: string;
  closing: ConsoleClosing;
  items: ConsoleCorrectionItem[];
  /** Kept at print; null before. */
  metrics: Metrics | null;
  onPrint: () => Promise<unknown>;
}

/** How many have answered each question, never what, then the printed edition beside how the
 * session went. */
export function ConsoleClosingPanel({ decisionName, closing, items, metrics, onPrint }: ConsoleClosingProps) {
  if (closing.printed) {
    return (
      <div className="columns">
        <Edition decisionName={decisionName} closing={closing} items={items} />
        {metrics && (
          <aside>
            <HowItWent metrics={metrics} />
          </aside>
        )}
      </div>
    );
  }
  return (
    <>
      <ul className="rows" aria-label="Answers in">
        <li>
          <span>Closing confidence</span>
          <span>
            {closing.confidence_in} of {closing.confidence_of}
          </span>
        </li>
        <li>
          <span>Said everything?</span>
          <span>
            {closing.said_in} of {closing.said_of}
          </span>
        </li>
        <li>
          <span>The owner's call</span>
          <span>{closing.call_made ? "Made" : "Not yet"}</span>
        </li>
      </ul>
      <Button variant="primary" onClick={() => void onPrint()}>
        Print the corrected edition
      </Button>
    </>
  );
}
