import { useEffect, useState } from "react";

import { ApiError, type Owner, signedInOwner } from "./api";
import {
  calendarFile,
  correctionTitle,
  isYours,
  type Measure,
  measures,
  nextEditions,
  openQuestion,
  ownerFirst,
  topItems,
  watchItems,
  youOwn,
} from "./debriefModel";
import { type Debrief as DebriefData, getDebrief } from "./debriefApi";
import { CALLS, REVISED_HEADLINE, TOO_FEW } from "./edition";
import { formatEditionDate } from "./headline";
import { goTo } from "./navigate";
import { OwnerBar } from "./OwnerBar";
import { shortDay } from "./storyDraft";
import { Button, Chip, CopyBlock, Headline, Masthead } from "./ui";

const SIGN_IN = "/sign-in/";

export const ONLY_YOU = "Only you can open this page";
export const PRIVACY =
  "Unshared notes are deleted after the sharing round. Only the count is kept. Measures from fewer than 4 people are hidden.";
export const NO_EMAILS = "No emails. Add these to your calendar; each links back here.";

export const intro = (first: string) =>
  `${first}, here's how the room went. The team saw totals at close; this adds a read on how freely they disagreed. It never names anyone. Copy what you want to share.`;

type Loaded =
  | { state: "loading" }
  | { state: "refused"; owner: Owner; message: string }
  | { state: "ready"; owner: Owner; debrief: DebriefData };

function Stat({ label, children, accent }: { label: string; children: string; accent?: boolean }) {
  return (
    <div className="debrief-stat">
      <span className="debrief-stat-label">{label}</span>
      <span className={accent ? "debrief-stat-value debrief-accent" : "debrief-stat-value"}>{children}</span>
    </div>
  );
}

function roomConfidence(d: DebriefData): string {
  const c = d.totals.confidence;
  return c ? `${c.before} → ${c.after}` : TOO_FEW;
}

function MeasureRow({ m }: { m: Measure }) {
  return (
    <li className={m.good ? "debrief-measure" : "debrief-measure debrief-measure-note"}>
      <span className="debrief-measure-head">
        <span className="debrief-measure-name">{m.name}</span>
        <Chip level={m.good ? "clear" : "note"} />
      </span>
      <span className="debrief-measure-figure">
        <span className="debrief-measure-value">{m.value}</span>
        <span className="debrief-small">{m.context}</span>
      </span>
      <span className="debrief-measure-read">{m.read}</span>
    </li>
  );
}

function HowFreely({ d }: { d: DebriefData }) {
  return (
    <section aria-labelledby="debrief-read" className="debrief-section">
      <h2 id="debrief-read" className="debrief-h2">
        How freely the room disagreed
      </h2>
      <p className="debrief-small">Each measure compares something inside this one session. Totals only.</p>
      <ul className="debrief-measures">
        {measures(d).map((m) => (
          <MeasureRow key={m.name} m={m} />
        ))}
      </ul>
    </section>
  );
}

function ThingsToDo({ d }: { d: DebriefData }) {
  const things = [];
  if (d.off_the_record > 0) {
    const n = d.off_the_record;
    things.push(
      <>
        <span>
          <strong>Invite what wasn't said.</strong>{" "}
          <span className="debrief-ink2">
            {n} {n === 1 ? "note" : "notes"} stayed off the record. Send contributors one optional question.
          </span>
        </span>
        <CopyBlock label="Question to send" text={openQuestion(d)}>
          “{openQuestion(d)}”
        </CopyBlock>
      </>,
    );
  }
  things.push(
    <span>
      <strong>Say what changed your mind.</strong>{" "}
      <span className="debrief-ink2">
        In your next team update, name the piece that changed the plan. Disagreement that visibly lands tends to get
        repeated.
      </span>
    </span>,
  );
  return (
    <section aria-labelledby="debrief-next" className="debrief-section">
      <h2 id="debrief-next" className="debrief-h2">
        Three things worth doing this week
      </h2>
      <ol className="debrief-things">
        {things.map((thing, i) => (
          <li key={i}>
            <span className="debrief-thing-num">{i + 1}</span>
            <span className="debrief-thing">{thing}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function CopyLink() {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function copy() {
    setError(null);
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setError("Couldn't copy. Copy the address from your browser instead.");
    }
  }
  return (
    <>
      <Button variant="secondary" onClick={copy}>
        {copied ? "✓ Copied" : "Copy link to this debrief"}
      </Button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  );
}

function NextEditions({ d, id }: { d: DebriefData; id: number }) {
  const ics = calendarFile(d, id, window.location.href, new Date());
  return (
    <section aria-labelledby="debrief-cal" className="debrief-box">
      <h2 id="debrief-cal" className="debrief-kicker">
        Next editions
      </h2>
      <p className="debrief-small debrief-ink2">{NO_EMAILS}</p>
      <ul className="debrief-dates">
        {nextEditions(d).map((e) => (
          <li key={e.key}>
            <b>{shortDay(e.date)}</b>
            <span className="debrief-ink2">{e.label}</span>
          </li>
        ))}
      </ul>
      <span className="debrief-actions">
        <a
          className="ae-btn ae-btn-solid"
          href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`}
          download="next-editions.ics"
        >
          Download calendar file (.ics)
        </a>
        <CopyLink />
      </span>
    </section>
  );
}

function TheCorrection({ d }: { d: DebriefData }) {
  const watching = watchItems(d);
  return (
    <section aria-labelledby="debrief-own" className="debrief-correction">
      <h2 id="debrief-own" className="debrief-kicker">
        {correctionTitle(d)}
      </h2>
      <ul className="debrief-items">
        {topItems(d).map((item) => (
          <li key={item.id}>
            <span>
              <b className="debrief-rank">{item.rank}</b> {item.title}
            </span>
            {isYours(d, item) ? <b>You</b> : <span className="debrief-ink2">{item.owner_name}</span>}
          </li>
        ))}
      </ul>
      {watching.length > 0 && (
        <p className="debrief-small">
          Watching: {watching.map((w) => w.title).join(" · ")}.
        </p>
      )}
    </section>
  );
}

function DebriefPage({ d, id }: { d: DebriefData; id: number }) {
  const first = ownerFirst(d);
  return (
    <main className="debrief">
      <Masthead date={`Corrected edition · ${formatEditionDate(d.press_date)} · for ${first} only`} />
      <Headline name={d.decision_name} revised={REVISED_HEADLINE} />
      <p className="debrief-intro">{intro(first)}</p>
      <div className="debrief-stats">
        <Stat label="Your call" accent>
          {d.call ? CALLS[d.call].label : "No call"}
        </Stat>
        <Stat label="Room confidence">{roomConfidence(d)}</Stat>
        <Stat label="You own">{youOwn(d)}</Stat>
      </div>
      <HowFreely d={d} />
      <ThingsToDo d={d} />
      <NextEditions d={d} id={id} />
      <TheCorrection d={d} />
      <p className="debrief-small debrief-foot">{PRIVACY}</p>
    </main>
  );
}

async function load(id: number): Promise<Loaded> {
  const owner = await signedInOwner();
  try {
    return { state: "ready", owner, debrief: await getDebrief(id) };
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 409)) {
      return { state: "refused", owner, message: e.message };
    }
    throw e;
  }
}

/** The owner's private debrief, once press day has printed: the edition, how freely the room
 * disagreed, what to do this week and the next editions' dates. */
export function Debrief({ id }: { id: number }) {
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
          · Your debrief
        </OwnerBar>
      )}
      <p className="debrief-lock">
        <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="3.5" y="9" width="13" height="9" rx="1.5" />
          <path d="M6.5 9V6a3.5 3.5 0 0 1 7 0v3" />
        </svg>
        {ONLY_YOU}
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {loaded.state === "refused" && (
        <main className="debrief">
          <p role="alert">{loaded.message}</p>
          <Button variant="link" href={`/pre-mortems/${id}/`}>
            Back to your home
          </Button>
        </main>
      )}
      {loaded.state === "ready" && <DebriefPage d={loaded.debrief} id={id} />}
    </div>
  );
}
