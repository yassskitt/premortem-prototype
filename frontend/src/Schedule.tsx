import { useEffect, useState } from "react";

import {
  ApiError,
  getPreMortem,
  getSchedule,
  type Owner,
  type PreMortem,
  primeCsrf,
  saveSchedule,
  type Schedule as SavedSchedule,
  signedInOwner,
} from "./api";
import { goTo } from "./navigate";
import { ReadOnly, STORY_LOCKED, storyLocked } from "./storyLock";
import { OwnerBar } from "./OwnerBar";
import {
  canLock,
  icsFile,
  LENGTHS,
  MIN_REASON,
  nextEditions,
  roomMessage,
  type ScheduleCheck,
  scheduleChecks,
  type ScheduleDraft,
} from "./pressDay";
import { firstWord } from "./roleChecks";
import { daysBetween, REASON_MAX, shortDay, today } from "./storyDraft";
import { Button, CheckRow, Kicker, Monogram, ownerSteps, StepTrack } from "./ui";

const SIGN_IN = "/sign-in/";
const HOME = "/home/";
const DEFAULT_START = "10:00";
const DEFAULT_MINUTES = 60;

type Loaded =
  | { state: "loading" }
  | { state: "not found"; owner: Owner }
  | { state: "ready"; owner: Owner; preMortem: PreMortem; schedule: SavedSchedule };
type Ready = Extract<Loaded, { state: "ready" }>;

/** The browser's own time zone, named as it names it: the time is agreed as typed. */
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function dateHint(date: string, commit: string, now: string): string {
  if (date === "") return "Pick a day";
  const gap = daysBetween(date, commit);
  if (gap <= 0) return "After your commitment date";
  return `${gap} days before you commit · ${daysBetween(now, date)} days from today`;
}

function Reason({ id, onAcknowledge }: { id: string; onAcknowledge: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <span className="roles-reason">
      <input
        type="text"
        aria-label={`Reason for ${id}`}
        placeholder="Why this works anyway"
        value={reason}
        maxLength={REASON_MAX}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button variant="fix" disabled={reason.trim().length < MIN_REASON} onClick={() => onAcknowledge(reason.trim())}>
        Acknowledge
      </Button>
    </span>
  );
}

function Lengths({ minutes, budget, onPick }: { minutes: number; budget: number; onPick: (m: number) => void }) {
  return (
    <span role="radiogroup" aria-labelledby="sc-len" className="sc-lengths">
      {LENGTHS.map((o) => (
        <button
          key={o.minutes}
          type="button"
          role="radio"
          aria-checked={o.minutes === minutes}
          className={o.minutes < budget ? "sc-length sc-length-short" : "sc-length"}
          onClick={() => onPick(o.minutes)}
        >
          <span className="sc-length-label">{o.minutes} min</span>
          <span className="sc-length-sub">{o.sub}</span>
        </button>
      ))}
    </span>
  );
}

/** "Tell the room": the message to copy and the calendar file, both from the date as picked. */
function TellTheRoom({ message, ics }: { message: string | null; ics: string | null }) {
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function copy() {
    if (message === null) return;
    setError(null);
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setError("Couldn't copy. Select the text and copy it yourself.");
    }
  }

  return (
    <section aria-labelledby="sc-out" className="sc-section">
      <h2 id="sc-out" className="sc-section-title">
        Tell the room
      </h2>
      <p className="sc-message">{message ?? "Pick a day to write the message."}</p>
      <span className="sc-actions">
        <Button variant={copied ? "secondary" : "solid"} onClick={copy} disabled={message === null}>
          {copied ? "✓ Copied" : "Copy for the room"}
        </Button>
        {ics !== null && (
          <a
            className="ae-btn ae-btn-secondary"
            href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`}
            download="press-day.ics"
            onClick={() => setDownloaded(true)}
          >
            {downloaded ? "✓ Downloaded" : "Download .ics"}
          </a>
        )}
      </span>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <span className="story-small">Nothing is sent. The join code appears on the shared screen on the day.</span>
    </section>
  );
}

function Checks({ checks, onAcknowledge }: { checks: ScheduleCheck[]; onAcknowledge: (c: ScheduleCheck, reason: string) => void }) {
  return (
    <>
      <div className="story-checks-head">
        <h2 className="story-checks-title">Before we go to print</h2>
        <span className="room-criterion">Criteria 3 + 4</span>
      </div>
      {checks.map((c) => (
        <CheckRow key={c.id} level={c.level} title={c.title} hint={c.hint || undefined} checkId={c.id}>
          {c.level === "hold" && c.reason && <Reason id={c.id} onAcknowledge={(r) => onAcknowledge(c, r)} />}
        </CheckRow>
      ))}
    </>
  );
}

function initialDraft(saved: SavedSchedule): ScheduleDraft & { start: string } {
  return {
    date: saved.date ?? "",
    start: saved.start ?? DEFAULT_START,
    minutes: saved.minutes ?? DEFAULT_MINUTES,
    acked: { gap: saved.gap_reason || null, length: saved.length_reason || null },
  };
}

function Who({ schedule }: { schedule: SavedSchedule }) {
  const f = schedule.facilitator;
  if (f === null) return <span className="story-small">No facilitator has accepted yet</span>;
  const state =
    f.confirmed_at === null
      ? "not confirmed yet"
      : f.practice === "done"
        ? "✓ confirmed, practice done"
        : "✓ confirmed, practice skipped";
  return (
    <span className="sc-who">
      <Monogram name={f.name} />
      {firstWord(f.name)} · <span className="site-dim">{state}</span>
    </span>
  );
}

function SchedulePage({ id, loaded }: { id: number; loaded: Ready }) {
  const { preMortem } = loaded;
  const [saved, setSaved] = useState(loaded.schedule);
  const [draft, setDraft] = useState(() => initialDraft(loaded.schedule));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...change }));

  const now = today();
  const commit = preMortem.commitment_date;
  const facilitator = saved.facilitator;
  const first = firstWord(facilitator?.name ?? "the facilitator");
  const confirmed = facilitator !== null && facilitator.confirmed_at !== null;
  const checks = scheduleChecks(draft, {
    commit,
    now,
    n: saved.n,
    budget: saved.budget_minutes,
    practice: facilitator?.practice ?? "",
  });
  const open = confirmed && canLock(checks) && draft.start !== "";
  const picked = draft.date !== "" && draft.start !== "";
  const message = picked
    ? roomMessage({
        name: preMortem.name,
        date: draft.date,
        start: draft.start,
        minutes: draft.minutes,
        facilitator: first,
        edition: preMortem.edition_date,
        commit,
      })
    : null;
  const ics =
    message === null
      ? null
      : icsFile({ name: preMortem.name, date: draft.date, start: draft.start, minutes: draft.minutes, description: message });

  async function onLock() {
    setError(null);
    setBusy(true);
    try {
      await primeCsrf();
      const next = await saveSchedule(id, {
        date: draft.date,
        start: draft.start,
        minutes: draft.minutes,
        gap_reason: draft.acked.gap ?? "",
        length_reason: draft.acked.length ?? "",
      });
      setSaved(next);
      goTo(`/pre-mortems/${id}/`);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  function acknowledge(check: ScheduleCheck, reason: string) {
    if (check.reason) set({ acked: { ...draft.acked, [check.reason]: reason } });
  }

  const gateText = storyLocked(preMortem)
    ? STORY_LOCKED
    : !confirmed
    ? `Scheduling opens once ${facilitator?.name ?? "the facilitator"} accepts and confirms the story.`
    : open
      ? `Locks the date for you and ${first}. You can move it later.`
      : "Resolve the checks above to lock it.";

  return (
    <main className="story sc">
      <div className="story-form">
        <div className="story-intro">
          <Kicker tone="accent">Schedule · CTA 3</Kicker>
          <h1 className="story-title">
            When is <em>press day?</em>
          </h1>
          <p className="story-standfirst">
            Agree a time with {first}, then lock it here. Leave at least two weeks before {shortDay(commit)}.
          </p>
        </div>
        <section aria-labelledby="sc-when" className="sc-section sc-when">
          <div className="sc-head">
            <h2 id="sc-when" className="sc-section-title">
              Date and length
            </h2>
            <Who schedule={saved} />
          </div>
          <div className="sc-fields">
            <span className="sc-field">
              <label htmlFor="sc-date">Date</label>
              <input
                id="sc-date"
                type="date"
                value={draft.date}
                onChange={(e) => set({ date: e.target.value, acked: { ...draft.acked, gap: null } })}
              />
              <span className="story-small">{dateHint(draft.date, commit, now)}</span>
            </span>
            <span className="sc-field">
              <label htmlFor="sc-time">Start time</label>
              <input id="sc-time" type="time" value={draft.start} onChange={(e) => set({ start: e.target.value })} />
              <span className="story-small">{zone()}</span>
            </span>
          </div>
          <span className="sc-field">
            <span id="sc-len" className="sc-label">
              Length
            </span>
            <Lengths
              minutes={draft.minutes}
              budget={saved.budget_minutes}
              onPick={(minutes) => set({ minutes, acked: { ...draft.acked, length: null } })}
            />
            <span className="story-small">
              {saved.budget_minutes} min for {saved.n} people.
            </span>
          </span>
        </section>
        <TellTheRoom message={message} ics={ics} />
      </div>
      <aside aria-label="Before we go to print" className="story-checks">
        <Checks checks={checks} onAcknowledge={acknowledge} />
        <div className="story-gate">
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <Button variant="primary" arrow disabled={!open || busy} onClick={onLock}>
            Lock press day
          </Button>
          <p className="story-gate-text">{gateText}</p>
        </div>
        <div className="sc-next">
          <Kicker tone="dim">Then · next editions</Kicker>
          <span className="story-small">
            {draft.date
              ? nextEditions(draft.date, commit, preMortem.edition_date)
              : "Set from press day: follow-ups, a follow-up edition, go/no-go and edition day."}
          </span>
        </div>
      </aside>
    </main>
  );
}

async function load(id: number): Promise<Loaded> {
  const owner = await signedInOwner();
  try {
    const [preMortem, schedule] = await Promise.all([getPreMortem(id), getSchedule(id)]);
    return { state: "ready", owner, preMortem, schedule };
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return { state: "not found", owner };
    throw e;
  }
}

/** Step 7: the owner picks press day's date, start and length with the facilitator, and locks it. */
export function Schedule({ id }: { id: number }) {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    load(id).then(
      (result) => {
        if (live) setLoaded(result);
      },
      (e: unknown) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 401) goTo(SIGN_IN);
        else setError((e as Error).message);
      },
    );
    return () => {
      live = false;
    };
  }, [id]);

  return (
    <div className="site">
      {loaded.state !== "loading" && (
        <OwnerBar owner={loaded.owner} home={`/pre-mortems/${id}/`}>
          · The contributors · Step 7 of 11
        </OwnerBar>
      )}
      <StepTrack steps={ownerSteps(6)} label="Your journey" className="story-track" />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {loaded.state === "not found" && (
        <main className="story">
          <div className="story-intro">
            <p role="alert">not found</p>
            <Button variant="link" href={HOME}>
              Go to your pre-mortems
            </Button>
          </div>
        </main>
      )}
      {loaded.state === "ready" && (
        <ReadOnly locked={storyLocked(loaded.preMortem)}>
          <SchedulePage id={id} loaded={loaded} />
        </ReadOnly>
      )}
    </div>
  );
}
