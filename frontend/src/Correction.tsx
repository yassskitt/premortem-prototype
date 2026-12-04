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
  OwnersCall,
  Totals,
} from "./api";
import { failureHeadline } from "./headline";

/** A correction field saves this long after typing stops. */
export const SAVE_AFTER_MS = 300;
const MAX_FIX = 280;
const MAX_SIGN = 280;
const MAX_OWNER = 40;

export const REVISED_HEADLINE = "Plan revised before launch";
export const PRIVACY = "Nobody sees your number. The room sees only the total.";
export const TOO_FEW = "Too few answers to show";

export const CALLS: Record<OwnersCall, string> = {
  go: "Go ahead with the corrections",
  hold: "Hold until the corrections are in",
  rethink: "Rethink the decision",
};

const PART_NAMES: Record<CorrectionPart, string> = { fix: "a fix", owner: "an owner", sign: "a sign to watch" };

function list(parts: string[]): string {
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
      <h2 className="screen-title">{item.title}</h2>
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
    <div className="field field-wide">
      <label htmlFor={id}>{label}</label>
      <input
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
    </div>
  );
}

interface ConsoleCorrectionProps {
  correction: Correction<ConsoleCorrectionItem>;
  contributors: ConsoleContributor[];
  onSave: (item: number, change: CorrectionChange) => Promise<unknown>;
  onWorkOn: (item: number) => Promise<unknown>;
}

/** Each top item with its three fields, and which one the screen and phones show. */
export function ConsoleCorrection({ correction, contributors, onSave, onWorkOn }: ConsoleCorrectionProps) {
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
            {place === 0 && <span className="chip chip-needed">Lead story</span>}
          </p>
          <Pieces item={item} />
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
            <button type="button" className="pill pill-secondary" onClick={() => void onWorkOn(item.id)}>
              Show {item.title} on the screen
            </button>
          )}
        </section>
      ))}
    </>
  );
}

/** The room totals with the privacy sentence; each one too few answered says so. */
export function RoomTotals({ totals }: { totals: Totals }) {
  const { confidence, said_everything: said } = totals;
  return (
    <section aria-label="Room totals">
      <p className="kicker">The room</p>
      <ul className="rows">
        <li>
          <span>Confidence</span>
          <span>{confidence ? `${confidence.before} before, ${confidence.after} after` : TOO_FEW}</span>
        </li>
        <li>
          <span>Said everything?</span>
          <span>{said ? `${said.yes} of ${said.of} said yes` : TOO_FEW}</span>
        </li>
      </ul>
      <p className="hint">{PRIVACY}</p>
    </section>
  );
}

interface EditionProps {
  decisionName: string;
  closing: Closing;
  items: CorrectionItem[];
}

/** The corrected edition, once printed: the failure headline struck, the revised one above it,
 * the owner's call, the top items with their fixes, and the room totals. */
export function Edition({ decisionName, closing, items }: EditionProps) {
  return (
    <article className="edition" aria-label="Corrected edition">
      <h1 className="revised-headline">{REVISED_HEADLINE}</h1>
      <p className="failure-headline struck">
        <del>{failureHeadline(decisionName)}</del>
      </p>
      <p className="kicker">The owner's call</p>
      <p className="call">{closing.call ? CALLS[closing.call] : "The owner hasn't made the call"}</p>
      {items.length > 0 && (
        <section aria-label="The correction">
          <p className="kicker">The correction</p>
          {items.map((item) => (
            <div key={item.id} className="edition-item">
              <p className="result-title">{item.title}</p>
              <Fixes item={item} />
            </div>
          ))}
        </section>
      )}
      {closing.totals && <RoomTotals totals={closing.totals} />}
    </article>
  );
}

interface ConsoleClosingProps {
  decisionName: string;
  closing: ConsoleClosing;
  items: CorrectionItem[];
  onPrint: () => Promise<unknown>;
}

/** How many have answered each question, never what, then the printed edition. */
export function ConsoleClosingPanel({ decisionName, closing, items, onPrint }: ConsoleClosingProps) {
  if (closing.printed) return <Edition decisionName={decisionName} closing={closing} items={items} />;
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
      <button type="button" className="pill pill-primary" onClick={() => void onPrint()}>
        Print the corrected edition
      </button>
    </>
  );
}
