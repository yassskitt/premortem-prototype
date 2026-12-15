import { useEffect, useRef, useState } from "react";

import type {
  ConsoleContributor,
  ConsoleCorrectionItem,
  ConsoleWatchItem,
  Correction,
  CorrectionChange,
  CorrectionItem,
  CorrectionPart,
} from "../../api";
import { Fixes, textLabel } from "../../edition";
import { Button, Chip, Choices, Field, Kicker, Title, voteCount } from "../../ui";

/** A correction field saves this long after typing stops. */
export const SAVE_AFTER_MS = 300;
const MAX_FIX = 280;
const MAX_SIGN = 280;
const MAX_OWNER = 40;

export const ONE_OWNER = "One person, not a team.";

export const NO_SIGN_ON_SCREEN = "What would tell us early that this is happening anyway?";
export const NO_SIGN_ON_PHONE = "No sign to watch yet. What would tell us early?";
export const WATCH_ONLY = "Signs to watch only. No owner, no fix.";
export const SIGN_TO_COME = "Sign to watch to come";
export const READY_RULE =
  "The corrected edition prints only when each top item has a fix or an accepted risk, a named owner and a sign to watch.";

/** "The lead" for the first top item, "No. N" for the others. */
function rank(place: number): string {
  return place === 0 ? "The lead" : `No. ${place + 1}`;
}

const MORE = ["The lead", "The lead and one more", "The lead and two more", "The lead and three more"];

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
        {correction.watch.length > 0 && (
          <>
            <Kicker tone="dim">Watch list</Kicker>
            <ul className="rows" aria-label="Watch list">
              {correction.watch.map((w) => (
                <li key={w.id}>{w.title}</li>
              ))}
            </ul>
          </>
        )}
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
      {correction.watch.length > 0 && (
        <>
          <Kicker tone="dim">Watch list · no owner</Kicker>
          <ul className="correction-list" aria-label="Watch list">
            {correction.watch.map((w) => (
              <li key={w.id} aria-label={w.title}>
                <p className="result-title">
                  {w.rank} · {w.title}
                </p>
                <p className="hint">{w.sign ? `Watch: ${w.sign}` : SIGN_TO_COME}</p>
              </li>
            ))}
          </ul>
        </>
      )}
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
  return (
    <Choices
      label="Response"
      choices={[
        { value: false, label: "Fix it" },
        { value: true, label: "Accept the risk" },
      ]}
      value={item.accepted}
      onChange={onChange}
    />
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

/** "Watch list · ranks 4–5", or "Watch list · rank 4" for one item. */
function watchHeading(watch: ConsoleWatchItem[]): string {
  const first = watch[0]!.rank;
  const last = watch.at(-1)!.rank;
  return first === last ? `Watch list · rank ${first}` : `Watch list · ranks ${first}–${last}`;
}

interface WatchListProps {
  watch: ConsoleWatchItem[];
  onSave: (item: number, change: CorrectionChange) => Promise<unknown>;
  readOnly: boolean;
}

/** The items after the top items, each with only a sign to watch; nothing when there are none. */
export function WatchList({ watch, onSave, readOnly }: WatchListProps) {
  if (watch.length === 0) return null;
  return (
    <section className="ae-paper" aria-label="Watch list">
      <Kicker>{watchHeading(watch)}</Kicker>
      <p className="hint">{WATCH_ONLY}</p>
      {watch.map((w) => (
        <div key={w.id}>
          <p className="result-title">
            {w.rank} · {w.title} <span className="hint">· {voteCount(w.votes)}</span>
          </p>
          {readOnly ? (
            <p className="hint">{w.sign ? `Watch: ${w.sign}` : SIGN_TO_COME}</p>
          ) : (
            <SavedField
              id={`watch-${w.id}`}
              label={`Sign to watch: ${w.title}`}
              placeholder="Add a sign to watch…"
              value={w.sign}
              maxLength={MAX_SIGN}
              onSave={(sign) => onSave(w.id, { sign })}
            />
          )}
        </div>
      ))}
    </section>
  );
}

interface ConsoleCorrectionProps {
  correction: Correction<ConsoleCorrectionItem, ConsoleWatchItem>;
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
          <section key={item.id} className="ae-paper correction-item" aria-label={item.title}>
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
      <section key={item.id} className="ae-paper correction-item" aria-label={item.title}>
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
