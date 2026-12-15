import { useState } from "react";

import { primeCsrf } from "./api";
import { debriefPage } from "./OwnerPressDay";
import { openQuestion } from "./debriefModel";
import { type Debrief, type EditionDay as Saved, finishEditionDay } from "./debriefApi";
import {
  type Acts,
  ACTS,
  cameTrueLine,
  counts,
  DEFAULT_ACTS,
  draftNote,
  flagged,
  notShownUp,
  type Person,
  projectRecord,
  STATUS_WORDS,
  teamUpdate,
  thanksAnyway,
} from "./editionDayModel";
import { firstWord } from "./roleChecks";
import { shortDate } from "./storyDraft";
import { Button, Chip, CopyBlock, Kicker, NOTES_DELETED, PersonRow, StepTrack } from "./ui";

export const CREDIT_NOTE = "Only people marked “Credit in update” appear. Ask first if someone might prefer not to be named.";
export const LAST_EDITION = "This is the last edition for this decision.";
export const WORKSPACE_ONLY =
  "Saved in this team’s workspace only. Notes aren’t stored after you copy them; the edition day answers are.";
const STORY = "/story/";

export type Step = "front" | "signs" | "follow-up";

const STEPS: { key: Step; label: string }[] = [
  { key: "front", label: "Front page" },
  { key: "signs", label: "Each sign to watch" },
  { key: "follow-up", label: "Follow up with people" },
];

/** The three steps of edition day, the one on screen current. */
export function EditionDaySteps({ step }: { step: Step }) {
  const at = STEPS.findIndex((s) => s.key === step);
  return (
    <StepTrack
      label="Edition day steps"
      steps={STEPS.map((s, i) => ({ label: s.label, state: i < at ? "done" : i === at ? "now" : "later" }))}
    />
  );
}

const actsOf = (acts: Record<number, Acts>, p: Person) => acts[p.id] ?? DEFAULT_ACTS;
const answersOf = (saved: Saved) => Object.fromEntries(Object.entries(saved.signs).map(([id, s]) => [id, s.status]));

function PersonCard({
  d,
  saved,
  person,
  acts,
  active,
  onActs,
  onWrite,
}: {
  d: Debrief;
  saved: Saved;
  person: Person;
  acts: Acts;
  active: boolean;
  onActs: (acts: Acts) => void;
  onWrite: () => void;
}) {
  return (
    <section aria-label={person.name} className={active ? "edition-person edition-person-active" : "edition-person"}>
      <span className="edition-person-head">
        <PersonRow name={person.name} />
        <Button variant={active ? "solid" : "secondary"} onClick={onWrite}>
          {active ? "Editing note" : "Write note"}
        </Button>
      </span>
      <ul className="edition-pieces">
        {person.items.map((itemId) => {
          const item = d.items.find((i) => i.id === itemId)!;
          const status = saved.signs[itemId]!.status;
          return (
            <li key={itemId}>
              <span className="debrief-small debrief-ink2">
                {item.rank} · {item.title}
              </span>
              <span>
                <Chip level={status === "yes" ? "needed" : "note"}>{STATUS_WORDS[status]}</Chip> {item.sign.trim() || item.title}
              </span>
            </li>
          );
        })}
      </ul>
      <span className="edition-acts" role="group" aria-label={`Follow-up actions for ${person.name}`}>
        {ACTS.map((a) => (
          <Button
            key={a.key}
            variant="secondary"
            aria-pressed={acts[a.key]}
            onClick={() => onActs({ ...acts, [a.key]: !acts[a.key] })}
          >
            {acts[a.key] ? `✓ ${a.label}` : a.label}
          </Button>
        ))}
      </span>
    </section>
  );
}

function NotShownUp({ d, saved }: { d: Debrief; saved: Saved }) {
  const items = notShownUp(d, answersOf(saved));
  const [thanking, setThanking] = useState<number[]>([]);
  if (!items.length) return null;
  return (
    <section aria-labelledby="ed-not-yet" className="debrief-box">
      <h2 id="ed-not-yet" className="debrief-h2">
        Pieces that haven't shown up (yet)
      </h2>
      {items.map((item) => (
        <div key={item.id} className="edition-not-yet">
          <p>
            {flagged(item)} <span className="debrief-ink2">A short thanks still counts.</span>
          </p>
          {thanking.includes(item.id) ? (
            <CopyBlock label="Thanks to copy" text={thanksAnyway(d, item)} copyLabel="Copy note" />
          ) : (
            <Button variant="secondary" onClick={() => setThanking((had) => [...had, item.id])}>
              Thank them anyway
            </Button>
          )}
        </div>
      ))}
    </section>
  );
}

function OffTheRecord({ d }: { d: Debrief }) {
  const n = d.off_the_record;
  return (
    <section aria-labelledby="ed-off" className="debrief-box">
      <h2 id="ed-off" className="debrief-h2">
        Off the record, still gone.
      </h2>
      <p>
        {n} {n === 1 ? "note was" : "notes were"} written but never shared. {NOTES_DELETED}
      </p>
      <CopyBlock label="Re-send the open question to give them another way in." text={openQuestion(d)} copyLabel="Copy question" />
    </section>
  );
}

/** Step 3: the people behind the pieces that came true, a note to copy for each, the line for
 * the team update, and Finish, which closes the story. */
export function FollowUpPeople({
  d,
  id,
  saved,
  acts,
  onActs,
  onBack,
  onClosed,
}: {
  d: Debrief;
  id: number;
  saved: Saved;
  acts: Record<number, Acts>;
  onActs: (acts: Record<number, Acts>) => void;
  onBack: () => void;
  onClosed: (saved: Saved) => void;
}) {
  const people = saved.people;
  const [active, setActive] = useState(people[0]?.id ?? null);
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [followed, setFollowed] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const person = people.find((p) => p.id === active);
  const credited = people.filter((p) => actsOf(acts, p).credit);

  function changeActs(p: Person, next: Acts) {
    onActs({ ...acts, [p.id]: next });
    // A changed action rewrites the draft from it.
    setEdits(({ [p.id]: _dropped, ...rest }) => rest);
  }

  async function finish() {
    setBusy(true);
    setError(null);
    try {
      await primeCsrf();
      onClosed(await finishEditionDay(id));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="debrief checkin">
      <EditionDaySteps step="follow-up" />
      <div className="story-intro">
        <Kicker tone="accent">Edition day · the people behind the pieces</Kicker>
        <h1 className="story-title">
          They put it on the record. <span className="debrief-accent">It showed up.</span>
        </h1>
        {people.length > 0 && <p className="story-standfirst">{cameTrueLine(people.length)}</p>}
        <Button variant="link" onClick={onBack}>
          ← Each sign to watch
        </Button>
      </div>
      <div className="checkin-columns">
        <div className="checkin-main">
          {people.map((p) => (
            <PersonCard
              key={p.id}
              d={d}
              saved={saved}
              person={p}
              acts={actsOf(acts, p)}
              active={p.id === active}
              onActs={(next) => changeActs(p, next)}
              onWrite={() => setActive(p.id)}
            />
          ))}
          <NotShownUp d={d} saved={saved} />
          <OffTheRecord d={d} />
        </div>
        <aside aria-label="Draft and team credit" className="checkin-aside">
          {person && (
            <section aria-labelledby="ed-note" className="debrief-box">
              <h2 id="ed-note" className="debrief-h2">
                Note to {firstWord(person.name)}
              </h2>
              <span className="debrief-small debrief-ink2">Draft · edit freely</span>
              <CopyBlock
                label="Message draft"
                text={edits[person.id] ?? draftNote(d, saved, person, actsOf(acts, person))}
                onEdit={(text) => setEdits((had) => ({ ...had, [person.id]: text }))}
                copyLabel="Copy note"
                note={`Paste into email, chat or a DM. Copying marks ${firstWord(person.name)} as followed up; the note itself isn't stored.`}
                onCopied={() => setFollowed((had) => (had.includes(person.id) ? had : [...had, person.id]))}
              />
            </section>
          )}
          {people.length > 0 && (
            <section aria-labelledby="ed-credit" className="debrief-box">
              <h2 id="ed-credit" className="debrief-h2">
                Credit in your team update
              </h2>
              <CopyBlock
                label="Team update"
                text={teamUpdate(d, saved, credited)}
                copyLabel="Copy for team update"
                note={CREDIT_NOTE}
              />
            </section>
          )}
          <section aria-label="Finish" className="debrief-box">
            <p>
              <b className="checkin-rank">{followed.length}</b> of {people.length} followed up
            </p>
            <p className="debrief-small debrief-ink2">{LAST_EDITION}</p>
            <Button variant="primary" arrow onClick={finish} disabled={busy}>
              Finish edition day
            </Button>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}

/** Once finished: the counts, every note and the team update to copy, and the record of the
 * day. Nothing on it can change. */
export function EditionDayDone({
  d,
  id,
  saved,
  acts,
}: {
  d: Debrief;
  id: number;
  saved: Saved;
  acts: Record<number, Acts>;
}) {
  const c = counts(d, answersOf(saved));
  const notes = saved.people.map((p) => ({ person: p, text: draftNote(d, saved, p, actsOf(acts, p)) }));
  const [copied, setCopied] = useState<number[]>([]);
  const credited = saved.people.filter((p) => actsOf(acts, p).credit);
  const tally: [number, string][] = [
    [c.yes, "happened"],
    [c.partly, "partly"],
    [c.no, "not seen"],
    [c.early + c.open, "still open"],
  ];
  return (
    <main className="debrief checkin">
      <div className="story-intro">
        <Kicker tone="accent">Edition day · {shortDate(d.dates.edition_day)}</Kicker>
        <h1 className="story-title">
          Edition day saved. <span className="debrief-accent">The story is closed.</span>
        </h1>
        <p className="story-standfirst">Nothing has been sent. Everything you might want to share is below, ready to copy.</p>
        <ul className="checkin-tally" aria-label="Edition day results">
          {tally.map(([n, label]) => (
            <li key={label}>
              <b>{n}</b> {label}
            </li>
          ))}
        </ul>
      </div>
      {notes.length > 0 && (
        <section aria-labelledby="ed-notes" className="debrief-box">
          <h2 id="ed-notes" className="debrief-h2">
            Notes to the people who said it{" "}
            <span className="debrief-small debrief-ink2">
              · {copied.length} of {notes.length} copied
            </span>
          </h2>
          {notes.map(({ person, text }) => (
            <CopyBlock
              key={person.id}
              label={person.name}
              text={text}
              copyLabel="Copy note"
              onCopied={() => setCopied((had) => (had.includes(person.id) ? had : [...had, person.id]))}
            />
          ))}
          <CopyBlock
            label="All notes"
            text={notes.map((n) => n.text).join("\n\n---\n\n")}
            copyLabel="Copy all as one document"
            onCopied={() => setCopied(saved.people.map((p) => p.id))}
          />
        </section>
      )}
      {notes.length > 0 && (
        <section aria-labelledby="ed-team" className="debrief-box">
          <h2 id="ed-team" className="debrief-h2">
            For your team update
          </h2>
          <CopyBlock label="Team update" text={teamUpdate(d, saved, credited)} copyLabel="Copy for team update" />
        </section>
      )}
      <section aria-labelledby="ed-record" className="debrief-box">
        <h2 id="ed-record" className="debrief-h2">
          For the project record
        </h2>
        <CopyBlock label="Edition day record" text={projectRecord(d, saved)} copyLabel="Copy summary">
          <span className="edition-record-text">{projectRecord(d, saved)}</span>
        </CopyBlock>
      </section>
      <section aria-labelledby="ed-closed" className="debrief-box">
        <Kicker tone="ink">Pre-mortem closed</Kicker>
        <h2 id="ed-closed" className="debrief-h2">
          That was the last edition.
        </h2>
        <p className="debrief-ink2">Open signs stay on your record. The next big decision gets its own pre-mortem.</p>
        <span className="debrief-actions">
          <Button variant="secondary" href={debriefPage(id)}>
            Back to your debrief
          </Button>
          <Button variant="primary" arrow href={STORY}>
            Start a new pre-mortem
          </Button>
        </span>
      </section>
      <p className="debrief-small debrief-ink2">{WORKSPACE_ONLY}</p>
    </main>
  );
}
