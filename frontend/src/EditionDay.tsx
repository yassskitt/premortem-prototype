import { useState } from "react";

import { primeCsrf } from "./api";
import { fixOwner } from "./checkIns";
import { CheckInDates } from "./CheckInDates";
import type { Debrief, DebriefItem, EditionDay as Saved, SignStatus } from "./debriefApi";
import { saveEditionDay } from "./debriefApi";
import {
  type Acts,
  cameTrue,
  counts,
  EDITION_STATUSES,
  fullDay,
  LINE_MAX,
  peopleOf,
  reminderFile,
  roomSet,
  signOf,
  SUMMARY_MAX,
  UNPREDICTED_MAX,
  unanswered,
} from "./editionDayModel";
import { EditionDayDone, EditionDaySteps, FollowUpPeople, type Step } from "./EditionDayFollowUp";
import { OwnerDebriefShell } from "./OwnerDebriefShell";
import { ownerFirst } from "./debriefModel";
import { midSentence } from "./roleChecks";
import { longDay, shortDay, today } from "./storyDraft";
import { Button, Choices, Field, Kicker, Monogram } from "./ui";

export const NOTHING_EMAILED = "Nothing is emailed. Your calendar file sets the dates; this page shows whichever one is due.";
export const AUTHORS = "Authors. Who added a +1 stays private.";
export const ONLY_YOU = "Only you see this list. Names come from what was said on the record; private ratings stay private.";
export const FROM_THE_WATCH_LIST = "From the watch list";

/** "1 · Date held over pilot evidence · You", or "Watching · metering accuracy". */
function itemLine(d: Debrief, item: DebriefItem): string {
  if (item.watch) return `Watching · ${midSentence(item.title)}`;
  const owner = fixOwner(d, item);
  return owner ? `${item.rank} · ${item.title} · ${owner}` : `${item.rank} · ${item.title}`;
}

function FrontPage({ d, id, onStart }: { d: Debrief; id: number; onStart: () => void }) {
  const ics = reminderFile(d, id, window.location.href, today(), new Date());
  return (
    <main className="debrief checkin">
      <div className="story-intro">
        <Kicker tone="accent">Edition day · {fullDay(d.dates.edition_day)}</Kicker>
        <CheckInDates d={d} current="edition-day" />
        <h1 className="story-title">
          It's {shortDay(d.dates.edition_day)}, {ownerFirst(d)}.{" "}
          <span className="debrief-accent">How does the story compare?</span>
        </h1>
      </div>
      <section aria-label="The story" className="debrief-box">
        <Kicker tone="ink">Printed in advance, {longDay(d.press_date)}</Kicker>
        <h2 className="debrief-h2">{d.decision_name} fails</h2>
        <p>Today is the date it was written for. Compare it with what actually happened.</p>
        <p className="debrief-ink2">{roomSet(d)}</p>
      </section>
      <section aria-labelledby="ed-signs" className="debrief-box">
        <h2 id="ed-signs" className="debrief-kicker">
          {d.items.length} {d.items.length === 1 ? "sign" : "signs"} to watch
        </h2>
        <ul className="edition-signs">
          {d.items.map((item) => (
            <li key={item.id}>
              <span className="debrief-small debrief-ink2">{itemLine(d, item)}</span>
              <span>{signOf(item)}</span>
            </li>
          ))}
        </ul>
        <span className="debrief-actions">
          <Button variant="primary" arrow onClick={onStart}>
            Start edition day
          </Button>
        </span>
      </section>
      <p className="debrief-small debrief-ink2">{NOTHING_EMAILED}</p>
      <p className="debrief-small">
        Not ready?{" "}
        <a
          className="site-link"
          href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`}
          download="edition-day-reminder.ics"
        >
          Remind me in a week (.ics)
        </a>
      </p>
    </main>
  );
}

function Sign({
  item,
  status,
  note,
  onStatus,
  onNote,
}: {
  item: DebriefItem;
  status: SignStatus | undefined;
  note: string;
  onStatus: (s: SignStatus) => void;
  onNote: (note: string) => void;
}) {
  const sign = signOf(item);
  return (
    <div className="edition-sign">
      <strong>{sign}</strong>
      <Choices choices={EDITION_STATUSES} value={status} onChange={onStatus} label={`Status for: ${sign}`} />
      {cameTrue(status) && (
        <>
          <Field
            label="What did you see?"
            placeholder="One line is enough"
            value={note}
            maxLength={LINE_MAX}
            onChange={(e) => onNote(e.target.value)}
          />
          {item.watch ? (
            <span className="debrief-small debrief-ink2">{FROM_THE_WATCH_LIST}</span>
          ) : (
            item.raised_by.length > 0 && (
              <div className="edition-record">
                <span className="debrief-kicker">On the record from</span>
                <span className="edition-names">{item.raised_by.map((p) => p.name).join(", ")}</span>
                <span className="debrief-small debrief-ink2">{AUTHORS}</span>
              </div>
            )
          )}
        </>
      )}
    </div>
  );
}

function Unpredicted({ lines, onChange }: { lines: string[]; onChange: (lines: string[]) => void }) {
  const [draft, setDraft] = useState("");
  function add() {
    if (!draft.trim()) return;
    onChange([...lines, draft.trim()]);
    setDraft("");
  }
  return (
    <section aria-labelledby="ed-unpredicted" className="debrief-box">
      <h2 id="ed-unpredicted" className="debrief-h2">
        Anything go wrong that nobody wrote down?
      </h2>
      <p className="debrief-small debrief-ink2">Pieces the room couldn't see. Saved to this pre-mortem's record.</p>
      <ul className="edition-unpredicted" aria-label="Unpredicted problems">
        {lines.map((line, i) => (
          <li key={`${i}-${line}`}>
            <span>{line}</span>
            <Button variant="link" onClick={() => onChange(lines.filter((_, j) => j !== i))} aria-label={`Remove: ${line}`}>
              Remove
            </Button>
          </li>
        ))}
      </ul>
      {lines.length < UNPREDICTED_MAX && (
        <span className="edition-add">
          <Field
            label="Unpredicted problem"
            placeholder="e.g. A partner integration double-counted usage"
            value={draft}
            maxLength={LINE_MAX}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") add();
            }}
          />
          <Button variant="secondary" onClick={add} disabled={!draft.trim()}>
            Add
          </Button>
        </span>
      )}
    </section>
  );
}

function SoFar({ d, answers }: { d: Debrief; answers: Record<string, SignStatus> }) {
  const c = counts(d, answers);
  const rows: [string, number][] = [
    ["It happened", c.yes],
    ["Partly", c.partly],
    ["Not seen", c.no],
    ["Too early to tell", c.early],
    ["Unanswered", c.open],
  ];
  return (
    <section aria-labelledby="ed-so-far" className="debrief-box">
      <h2 id="ed-so-far" className="debrief-h2">
        So far
      </h2>
      <ul className="edition-tally">
        {rows.map(([label, n]) => (
          <li key={label}>
            <span>{label}</span>
            <b>{n}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface SignsDraft {
  answers: Record<string, SignStatus>;
  notes: Record<string, string>;
  unpredicted: string[];
  summary: string;
}

function draftFrom(saved: Saved): SignsDraft {
  const entries = Object.entries(saved.signs);
  return {
    answers: Object.fromEntries(entries.map(([id, s]) => [id, s.status])),
    notes: Object.fromEntries(entries.map(([id, s]) => [id, s.note])),
    unpredicted: saved.unpredicted,
    summary: saved.summary,
  };
}

function SignsPage({ d, id, saved, onSaved }: { d: Debrief; id: number; saved: Saved; onSaved: (s: Saved) => void }) {
  const [draft, setDraft] = useState(() => draftFrom(saved));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const people = peopleOf(d, draft.answers);
  const open = counts(d, draft.answers).open;
  const set = (changes: Partial<SignsDraft>) => setDraft((had) => ({ ...had, ...changes }));

  async function save() {
    setBusy(true);
    setError(null);
    // Only notes on signs that came true are kept: the field shows for those alone.
    const notes = Object.fromEntries(
      Object.entries(draft.notes).filter(([item]) => cameTrue(draft.answers[item])),
    );
    try {
      await primeCsrf();
      onSaved(await saveEditionDay(id, { signs: draft.answers, notes, unpredicted: draft.unpredicted, summary: draft.summary }));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="debrief checkin">
      <EditionDaySteps step="signs" />
      <div className="story-intro">
        <Kicker tone="accent">Edition day · {fullDay(d.dates.edition_day)}</Kicker>
        <h1 className="story-title">
          How does the story <span className="debrief-accent">compare with what happened?</span>
        </h1>
        <p className="story-standfirst">Mark each sign. When one showed up, you'll see who raised the piece behind it.</p>
      </div>
      <div className="checkin-columns">
        <div className="checkin-main">
          {d.items.map((item) => (
            <section key={item.id} aria-label={item.title} className="checkin-fix">
              <div className="checkin-fix-head">
                <span className="checkin-fix-text">
                  <strong>
                    {item.watch ? "·" : item.rank} {item.title}
                  </strong>
                  {!item.watch && item.fix && <span className="debrief-ink2">Fix: {item.fix}</span>}
                </span>
                <span className="debrief-small debrief-ink2">
                  {item.watch ? "Watching" : fixOwner(d, item) && `Owner: ${fixOwner(d, item)}`}
                </span>
              </div>
              <Sign
                item={item}
                status={draft.answers[item.id]}
                note={draft.notes[item.id] ?? ""}
                onStatus={(s) => set({ answers: { ...draft.answers, [item.id]: s } })}
                onNote={(note) => set({ notes: { ...draft.notes, [item.id]: note } })}
              />
            </section>
          ))}
          <Unpredicted lines={draft.unpredicted} onChange={(unpredicted) => set({ unpredicted })} />
        </div>
        <aside aria-label="Edition day summary" className="checkin-aside">
          <SoFar d={d} answers={draft.answers} />
          <section aria-labelledby="ed-people" className="debrief-box">
            <h2 id="ed-people" className="debrief-h2">
              People to follow up with
            </h2>
            <p>
              <b className="checkin-rank">{people.length}</b> raised a piece that showed up
            </p>
            <span className="edition-monograms">
              {people.map((p) => (
                <Monogram key={p.id} name={p.name} />
              ))}
            </span>
          </section>
          <Field
            multiline
            label="Edition day summary"
            value={draft.summary}
            maxLength={SUMMARY_MAX}
            onChange={(e) => set({ summary: e.target.value })}
          />
          {open > 0 && <p className="debrief-accent">{unanswered(open)}</p>}
          <Button variant="primary" arrow onClick={save} disabled={busy}>
            Follow up with people
          </Button>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <p className="debrief-small debrief-ink2">{ONLY_YOU}</p>
        </aside>
      </div>
    </main>
  );
}

function Flow({ d, id }: { d: Debrief; id: number }) {
  const [saved, setSaved] = useState(d.edition_day);
  const [step, setStep] = useState<Step>("front");
  const [acts, setActs] = useState<Record<number, Acts>>({});

  if (saved.closed_at) return <EditionDayDone d={d} id={id} saved={saved} acts={acts} />;
  if (step === "front") return <FrontPage d={d} id={id} onStart={() => setStep("signs")} />;
  if (step === "signs") {
    return (
      <SignsPage
        d={d}
        id={id}
        saved={saved}
        onSaved={(s) => {
          setSaved(s);
          setStep("follow-up");
        }}
      />
    );
  }
  return (
    <FollowUpPeople
      d={d}
      id={id}
      saved={saved}
      acts={acts}
      onActs={setActs}
      onBack={() => setStep("signs")}
      onClosed={setSaved}
    />
  );
}

/** Edition day, on the date the story was printed for: the front page, each sign to watch, then
 * the people behind the pieces that came true. Once finished, the closed story's record. */
export function EditionDay({ id }: { id: number }) {
  return (
    <OwnerDebriefShell id={id} bar="· Next editions · 3 of 3 · edition day">
      {(d) => <Flow d={d} id={id} />}
    </OwnerDebriefShell>
  );
}
