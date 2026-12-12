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

export const FIX_LABEL = "What we'll do differently";
export const REASON_LABEL = "Why we accept this risk";
export const NO_SIGN_ON_SCREEN = "What would tell us early that this is happening anyway?";
export const NO_SIGN_ON_PHONE = "No sign to watch yet. What would tell us early?";
export const READY_RULE =
  "The corrected edition prints only when each top item has a fix or an accepted risk, a named owner and a sign to watch.";

/** The label over an item's text: its fix, or the reason the risk is accepted. */
export function textLabel(item: CorrectionItem): string {
  return item.accepted ? REASON_LABEL : FIX_LABEL;
}

function partName(item: CorrectionItem, part: CorrectionPart): string {
  if (part === "fix") return item.accepted ? "a reason to accept the risk" : "a fix";
  return part === "owner" ? "an owner" : "a sign to watch";
}

/** "A", "A and B", "A, B and C". */
export function list(parts: string[]): string {
  if (parts.length < 2) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

export const READY_HINT = "Every top item needs a fix or an accepted risk, an owner and a sign to watch.";

/** The order a missing part is filled in, and so the field "Go to" focuses first. */
const PART_ORDER: CorrectionPart[] = ["fix", "owner", "sign"];

/** L4: the first top item still missing a part, its place (the lead is 1), what it needs, and the
 * field to fill first; null when the edition is ready to print. */
export function notReadyToPrint(
  correction: Correction,
): { place: number; item: CorrectionItem; needs: string; field: string } | null {
  const index = correction.items.findIndex((i) => i.missing.length > 0);
  if (index < 0) return null;
  const item = correction.items[index]!;
  const missing = PART_ORDER.filter((p) => item.missing.includes(p));
  return {
    place: index + 1,
    item,
    needs: list(missing.map((p) => partName(item, p))),
    field: `${missing[0]}-${item.id}`,
  };
}

/** "The lead" for the first top item, "No. N" for the others. */
function rank(place: number): string {
  return place === 0 ? "The lead" : `No. ${place + 1}`;
}

const MORE = ["The lead", "The lead and one more", "The lead and two more"];

type Tag = "Done" | "Now" | "Next";

/** Where an item stands as the room works down the list: the working item is Now; any other is
 * Done when it needs nothing, else Next. */
function tag(correction: Correction, item: CorrectionItem): Tag {
  if (item.id === correction.working) return "Now";
  return item.missing.length === 0 ? "Done" : "Next";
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

/** A top item's fix (or reason), owner and sign to watch, read-only. */
function Fixes({ item, sign = ["Sign to watch", "Not yet"] }: { item: CorrectionItem; sign?: [string, string] }) {
  const [signLabel, noSign] = sign;
  const rows: [string, string, string][] = [
    [textLabel(item), item.fix, "Not yet"],
    ["Owner", item.owner, "Not yet"],
    [signLabel, item.sign, noSign],
  ];
  return (
    <dl className="fixes" aria-label={`Correction for ${item.title}`}>
      {rows.map(([label, value, empty]) => (
        <div key={label}>
          <dt className="label">{label}</dt>
          <dd>{value || <span className="hint">{empty}</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The working item on the shared screen, with the rail of every top item in order. */
export function ScreenCorrection({ correction }: { correction: Correction }) {
  const item = correction.items.find((i) => i.id === correction.working);
  if (!item) return <p className="hint">Nothing to correct</p>;
  return (
    <div className="columns">
      <div>
        <Title as="h2">{item.title}</Title>
        <Pieces item={item} />
        <Fixes item={item} sign={["Early signs", NO_SIGN_ON_SCREEN]} />
      </div>
      <aside aria-label="Corrections in order">
        <Kicker tone="dim">{MORE[correction.items.length - 1]}</Kicker>
        <ol className="rows correction-rail">
          {correction.items.map((i, place) => (
            <li key={i.id}>
              <span>
                <span className="label">{rank(place)}</span> {i.title}
                {i.owner && <span className="hint"> · Owner · {i.owner}</span>}
              </span>
              <Chip level={tag(correction, i) === "Now" ? "status-on" : "status"}>{tag(correction, i)}</Chip>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}

/** Every top item in order on a phone, read-only, each tagged Done, Now or Next. */
export function PhoneCorrection({ correction }: { correction: Correction }) {
  if (correction.items.length === 0) return <p className="hint">Nothing to correct</p>;
  return (
    <>
      <p>A fix and an owner on each.</p>
      <ol className="correction-list" aria-label="Corrections in order">
        {correction.items.map((item, place) => (
          <li key={item.id} aria-label={item.title}>
            <p className="label">
              {rank(place)} ·{" "}
              <Chip level={tag(correction, item) === "Now" ? "status-on" : "status"}>{tag(correction, item)}</Chip>
            </p>
            <p className="result-title">{item.title}</p>
            <Fixes item={item} sign={["Sign to watch", NO_SIGN_ON_PHONE]} />
          </li>
        ))}
      </ol>
    </>
  );
}

interface SavedFieldProps {
  id: string;
  label: string;
  value: string;
  maxLength: number;
  placeholder: string;
  hint?: string;
  list?: string;
  onSave: (text: string) => Promise<unknown>;
}

/** A text field that saves itself once typing stops. What's typed stays shown while the field is
 * in use, so a poll can't overwrite it; then the field shows the saved value again. */
function SavedField({ id, label, value, maxLength, placeholder, hint, list, onSave }: SavedFieldProps) {
  const [draft, setDraft] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const editing = useRef(false);
  /** The save waiting on its timer, sent at once if the field goes away first. */
  const pending = useRef<() => void>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      pending.current?.();
    },
    [],
  );

  function settle() {
    if (!editing.current && timer.current === undefined) setDraft(undefined);
  }

  function onChange(text: string) {
    setDraft(text);
    clearTimeout(timer.current);
    // Empty would be refused; the saved value comes back once the field is left.
    pending.current = text.trim() ? () => void onSave(text.trim()) : undefined;
    timer.current = setTimeout(() => {
      timer.current = undefined;
      pending.current = undefined;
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
      placeholder={placeholder}
      hint={hint}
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

/** "Fix it" or "Accept the risk"; the text typed stays either way. */
function Response({ item, onChange }: { item: CorrectionItem; onChange: (accepted: boolean) => void }) {
  const choices: [string, boolean][] = [
    ["Fix it", false],
    ["Accept the risk", true],
  ];
  return (
    <div role="radiogroup" aria-label="Response" className="response">
      {choices.map(([label, accepted]) => (
        <button
          key={label}
          type="button"
          role="radio"
          aria-checked={item.accepted === accepted}
          onClick={() => {
            if (item.accepted !== accepted) onChange(accepted);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Before we go to print: how many top items are complete, and what each has. */
function Readiness({ items }: { items: CorrectionItem[] }) {
  const complete = items.filter((i) => i.missing.length === 0).length;
  return (
    <aside aria-label="Before we go to print">
      <Kicker tone="dim">Before we go to print</Kicker>
      <p className="label">
        {complete}/{items.length} top items complete
      </p>
      <ul className="readiness">
        {items.map((item, place) => {
          const parts: [CorrectionPart, string][] = [
            ["fix", item.accepted ? "Risk accepted" : "Fix"],
            ["owner", "Owner"],
            ["sign", "Sign to watch"],
          ];
          return (
            <li key={item.id}>
              <p className="result-title">
                {place + 1} · {item.title}
              </p>
              <ul className="readiness-parts">
                {parts.map(([part, label]) => (
                  <li key={part}>
                    {item.missing.includes(part) ? "○" : "✓"} {label}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      <p className="hint">{READY_RULE}</p>
    </aside>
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

/** The working item's editor, stepping through the top items, beside what is still needed. Looking
 * back, every item read-only. */
export function ConsoleCorrection({
  correction,
  contributors,
  onSave,
  onWorkOn,
  readOnly = false,
}: ConsoleCorrectionProps) {
  const { items } = correction;
  if (items.length === 0) return <p className="hint">Nothing to correct</p>;
  if (readOnly) {
    return (
      <>
        {items.map((item, place) => (
          <section key={item.id} className="paper correction-item" aria-label={item.title}>
            <Kicker tone="dim">{rank(place)}</Kicker>
            <p className="result-title">{item.title}</p>
            <Pieces item={item} />
            <Fixes item={item} />
          </section>
        ))}
      </>
    );
  }
  const place = Math.max(
    0,
    items.findIndex((i) => i.id === correction.working),
  );
  const item = items[place]!;
  const previous = items[place - 1];
  const next = items[place + 1];
  /** A name in the room is saved as that contributor; any other as someone not in the room. */
  const owner = (text: string): CorrectionChange => {
    const found = contributors.find((c) => c.name === text);
    return found ? { owner_id: found.id } : { owner_name: text };
  };
  return (
    <div className="columns">
      <section key={item.id} className="paper correction-item" aria-label={item.title}>
        <datalist id="in-the-room">
          {contributors.map((c) => (
            <option key={c.id} value={c.name} />
          ))}
        </datalist>
        <Kicker>
          {rank(place)} · {voteCount(item.votes)}
        </Kicker>
        <Title as="h2">{item.title}</Title>
        <Pieces item={item} />
        <Response item={item} onChange={(accepted) => void onSave(item.id, { accepted })} />
        <SavedField
          id={`fix-${item.id}`}
          label={textLabel(item)}
          placeholder={
            item.accepted
              ? "e.g. Preventing it costs more than it would if it happened, because…"
              : "A concrete change to the plan, not “communicate better”"
          }
          value={item.fix}
          maxLength={MAX_FIX}
          onSave={(fix) => onSave(item.id, { fix })}
        />
        <SavedField
          id={`owner-${item.id}`}
          label="Owner"
          placeholder="Choose a named owner…"
          hint={ONE_OWNER}
          value={item.owner}
          maxLength={MAX_OWNER}
          list="in-the-room"
          onSave={(text) => onSave(item.id, owner(text))}
        />
        <h3 className="label">
          Signs to watch
        </h3>
        <SavedField
          id={`sign-${item.id}`}
          label="Sign to watch"
          placeholder="We'd know it's happening when…"
          value={item.sign}
          maxLength={MAX_SIGN}
          onSave={(sign) => onSave(item.id, { sign })}
        />
        <div className="actions">
          <Button variant="secondary" disabled={!previous} onClick={() => previous && void onWorkOn(previous.id)}>
            <span aria-hidden="true">←</span> Previous
          </Button>
          <Button variant="secondary" disabled={!next} onClick={() => next && void onWorkOn(next.id)}>
            Next item <span aria-hidden="true">→</span>
          </Button>
        </div>
      </section>
      <Readiness items={items} />
    </div>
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
