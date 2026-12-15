import { useEffect, useState } from "react";

import { ApiError, signedInOwner } from "./api";
import { type FacilitatedDetail, getFacilitated, listFacilitating } from "./facilitatingApi";
import { useClock } from "./clock";
import { FacilitatorBar } from "./FacilitatorBar";
import { goTo } from "./navigate";
import { minutesToStart, timeRange, weekdayDay } from "./pressDay";
import { firstWord, holdsLine } from "./roleChecks";
import { daysBetween, shortDay, today } from "./storyDraft";
import { Button, Kicker } from "./ui";

const SIGN_IN = "/sign-in/";
const NOT_OPEN = "Not open yet in the alpha.";
const OPENS_BEFORE_MINUTES = 30;

const practicePage = (id: number) => `/facilitating/${id}/practice/`;
const proofsPage = (id: number) => `/facilitating/${id}/proofs/`;
const consolePage = (id: number) => `/press-days/${id}/`;

export function rolesDetail(d: FacilitatedDetail): string {
  if (d.skeptic && d.outsider) return "Skeptic + outsider";
  if (d.skeptic) return "Skeptic";
  if (d.outsider) return "Outsider";
  return "No skeptic or outsider";
}

/** "9:30am", the time a number of minutes before a start "HH:MM". */
function before(start: string, minutes: number): string {
  const [h, m] = start.split(":").map(Number) as [number, number];
  const at = (h * 60 + m - minutes + 24 * 60) % (24 * 60);
  const hour = Math.floor(at / 60);
  return `${hour % 12 || 12}:${String(at % 60).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
}

function When({ d, now }: { d: FacilitatedDetail; now: string }) {
  const { date, start, minutes, n, budget_minutes } = d.schedule;
  const owner = firstWord(d.owner);
  if (date === null || start === null || minutes === null) {
    return (
      <section aria-labelledby={`fh-when-${d.id}`} className="fh-when">
        <span className="fh-when-text">
          <Kicker tone="dim">Not scheduled yet</Kicker>
          <h2 id={`fh-when-${d.id}`} className="fh-when-title">
            {d.confirmed_at === null ? `Confirm the setup, then ${owner} picks a date.` : `${owner} picks the date.`}
          </h2>
        </span>
      </section>
    );
  }
  return (
    <section aria-labelledby={`fh-when-${d.id}`} className="fh-when">
      <span className="fh-when-text">
        <Kicker tone="accent">✓ Press day scheduled</Kicker>
        <h2 id={`fh-when-${d.id}`} className="fh-when-title">
          {weekdayDay(date)} · {timeRange(start, minutes)}
        </h2>
        <span className="site-dim">
          {minutes} min booked · {budget_minutes} needed · {n} contributors · {daysBetween(date, d.commitment_date)} days before{" "}
          {owner} commits
        </span>
      </span>
      <span className="fh-countdown">
        <span className="fh-countdown-n">{Math.max(0, daysBetween(now, date))}</span>
        <span className="site-dim">days to go</span>
      </span>
    </section>
  );
}

function Proofs({ d }: { d: FacilitatedDetail }) {
  const { date, minutes, n } = d.schedule;
  const rows: [string, string][] = [
    ["The story", `${d.story_passed} of 8`],
    ["Owner pledge", d.pledged ? "Agreed" : "Not agreed"],
    ["The room", `${n} contributors`],
    ["Roles", rolesDetail(d)],
    ["Schedule", date && minutes ? `${minutes} min, ${daysBetween(date, d.commitment_date)} days early` : "Not set"],
  ];
  const owner = firstWord(d.owner);
  return (
    <section aria-labelledby={`fh-pre-${d.id}`} className="fh-proofs">
      <h2 id={`fh-pre-${d.id}`} className="fh-box-title">
        Proofs · preview
      </h2>
      <ul className="fh-rows">
        {rows.map(([name, detail]) => (
          <li key={name}>
            <span className="fh-tick" aria-hidden="true">
              ✓
            </span>
            <span className="fh-row-name">{name}</span>
            <span className="story-small">{detail}</span>
          </li>
        ))}
      </ul>
      <span className="story-small">
        Acknowledged holds: {d.holds.length ? holdsLine(d.holds, n) : "none."} Any {owner} acknowledges show here with their reason.
      </span>
    </section>
  );
}

function OnPressDay({ d }: { d: FacilitatedDetail }) {
  return (
    <section aria-labelledby={`fh-kit-${d.id}`} className="fh-kit">
      <h2 id={`fh-kit-${d.id}`} className="fh-box-title">
        On press day
      </h2>
      <ul className="fh-rows">
        <li>Your laptop runs the console.</li>
        <li>A shared screen shows the front page. Read-only link.</li>
        <li>Contributors join on their phones with the code on screen.</li>
      </ul>
      <span className="sc-actions">
        <Button variant="solid" disabled>
          Test the shared screen
        </Button>
        <Button href={practicePage(d.id)}>{d.practice === "" ? "Start practice" : "Redo practice"}</Button>
      </span>
      <span className="story-small">{NOT_OPEN}</span>
    </section>
  );
}

/** Whether proofs can be opened: from 30 minutes before the start, on the browser's clock. */
function proofsOpen(d: FacilitatedDetail, clock: Date): boolean {
  const { date, start } = d.schedule;
  return date !== null && start !== null && minutesToStart(date, start, clock) <= OPENS_BEFORE_MINUTES;
}

function Next({ d, clock }: { d: FacilitatedDetail; clock: Date }) {
  const { date, start } = d.schedule;
  if (d.press_day) {
    return (
      <section className="fh-next" aria-label="Next">
        <span className="fh-when-text">
          <Kicker tone="dim">Next · CTA 4 · Step 8</Kicker>
          <span className="home-next-title">Press day open</span>
        </span>
        <Button variant="primary" href={consolePage(d.press_day.id)}>
          Go to the console
        </Button>
      </section>
    );
  }
  const open = proofsOpen(d, clock);
  return (
    <section className="fh-next" aria-label="Next">
      <span className="fh-when-text">
        <Kicker tone="dim">Next · CTA 4 · Step 8</Kicker>
        <span className="home-next-title">Run the session</span>
        {date && start && !open && (
          <span className="story-small">
            Opens {OPENS_BEFORE_MINUTES} minutes before start: {shortDay(date)}, {before(start, OPENS_BEFORE_MINUTES)}.
          </span>
        )}
      </span>
      {open ? (
        <Button variant="primary" href={proofsPage(d.id)}>
          Open proofs
        </Button>
      ) : (
        <Button variant="primary" disabled>
          Open proofs
        </Button>
      )}
    </section>
  );
}

function Session({ d, now, clock }: { d: FacilitatedDetail; now: string; clock: Date }) {
  return (
    <article className="fh-session" aria-label={d.name}>
      <div className="story-intro">
        <h1 className="story-title">{d.name}</h1>
        <span className="story-standfirst">For {d.owner}</span>
      </div>
      <When d={d} now={now} />
      <div className="fh-columns">
        <Proofs d={d} />
        <OnPressDay d={d} />
      </div>
      <Next d={d} clock={clock} />
    </article>
  );
}

type Loaded = { state: "loading" } | { state: "ready"; name: string; sessions: FacilitatedDetail[] };

async function load(): Promise<Loaded> {
  const me = await signedInOwner();
  if (me.username === null) throw new ApiError("sign in first", 401);
  const list = await listFacilitating();
  const sessions = await Promise.all(list.map((p) => getFacilitated(p.id)));
  return { state: "ready", name: me.name ?? me.username, sessions };
}

/** The facilitator's home: each session they facilitate, when it is, and what is ready. */
export function Facilitating() {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    load().then(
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
  }, []);

  const clock = useClock();
  const now = today();
  return (
    <div className="site">
      {loaded.state === "ready" && <FacilitatorBar name={loaded.name}>· Facilitator</FacilitatorBar>}
      <main className="story fh">
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {loaded.state === "ready" && (
          <>
            <Kicker tone="dim">Sessions you're facilitating · {loaded.sessions.length}</Kicker>
            {loaded.sessions.length === 0 && <p className="story-standfirst">When an owner invites you, open their link.</p>}
            {loaded.sessions.map((d) => (
              <Session key={d.id} d={d} now={now} clock={clock} />
            ))}
          </>
        )}
      </main>
    </div>
  );
}
