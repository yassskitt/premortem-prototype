import { type ReactNode, useEffect, useState } from "react";

import { ApiError, getRoles, getRoom, type KeptHold, listPreMortems, type Owner, type PreMortem, signedInOwner } from "./api";
import { listFacilitating } from "./facilitatingApi";
import { FacilitatorNext, TheRoom, type Waiting } from "./FacilitatorWait";
import { goTo } from "./navigate";
import { OwnerBar } from "./OwnerBar";
import { OwnerPressDay, PRESS_DAY_STEP, pressDayBar, SEND_STEP } from "./OwnerPressDay";
import { holdsLine } from "./roleChecks";
import { timeRange, weekdayDay } from "./pressDay";
import { isHold } from "./roomChecks";
import { draftOf, StoryFacts } from "./ownerStory";
import {
  type Check,
  checks,
  daysBetween,
  localDay,
  passedCount,
  shortDate,
  shortDay,
  subtractDays,
  today,
  withFullStop,
} from "./storyDraft";
import { Button, Chip, Kicker, ownerSteps, StepTrack } from "./ui";

const SIGN_IN = "/sign-in/";
const HOME = "/home/";
const STORY = "/story/";
const PRESS_DAY_LEAD_DAYS = 14;

const page = (id: number) => `/pre-mortems/${id}/`;
const pledgePage = (id: number) => `/pre-mortems/${id}/pledge/`;
const editPage = (id: number) => `/pre-mortems/${id}/edit/`;
const roomPage = (id: number) => `/pre-mortems/${id}/room/`;
const rolesPage = (id: number) => `/pre-mortems/${id}/roles/`;
const schedulePage = (id: number) => `/pre-mortems/${id}/schedule/`;
const pledged = (preMortem: PreMortem) => preMortem.pledged_at !== null;
/** Pledged with the room saved: roles come next. */
const atRoles = (preMortem: PreMortem) => pledged(preMortem) && preMortem.progress.room !== null;
/** Pledged with the roles saved: the facilitator's answer comes next. */
const atFacilitator = (preMortem: PreMortem) => pledged(preMortem) && preMortem.progress.roles !== null;
/** The facilitator has confirmed: scheduling is open. */
const atSchedule = (preMortem: PreMortem) => atFacilitator(preMortem) && preMortem.progress.schedule?.confirmed_at != null;
/** Press day is locked with the facilitator confirmed: the proofs come next. A replaced facilitator
 * keeps the date but must confirm again, so the home waits on them instead. */
const atProofs = (preMortem: PreMortem) => atSchedule(preMortem) && preMortem.progress.schedule?.date != null;

/** The owner's current step, 0-based, as the StepTrack counts it. */
function currentStep(preMortem: PreMortem): number {
  if (atProofs(preMortem)) return 7;
  if (atSchedule(preMortem)) return 6;
  if (atFacilitator(preMortem)) return 5;
  if (atRoles(preMortem)) return 4;
  return pledged(preMortem) ? 3 : 2;
}

type Loaded =
  | { state: "loading" }
  | { state: "not found"; owner: Owner }
  | {
      state: "ready";
      owner: Owner;
      preMortems: PreMortem[];
      current: PreMortem;
      waiting: Waiting | null;
      facilitating: boolean;
    };

/** The account's pre-mortems, each with the step it has reached, and a way to start another. */
function PreMortemList({ preMortems, current }: { preMortems: PreMortem[]; current: PreMortem }) {
  return (
    <nav aria-labelledby="home-list" className="home-list">
      <h2 id="home-list" className="home-list-title">
        Your pre-mortems
      </h2>
      <ul className="home-list-items">
        {preMortems.map((p) => (
          <li key={p.id} className={p.id === current.id ? "home-list-item home-list-current" : "home-list-item"}>
            <a href={page(p.id)} aria-current={p.id === current.id ? "page" : undefined} className="home-list-name">
              {p.name}
            </a>
            {p.press_day?.printed ? (
              <span className="home-list-step">Step {SEND_STEP + 1} of 11 · Send follow-ups</span>
            ) : p.press_day !== null ? (
              <span className="home-list-step">Step {PRESS_DAY_STEP + 1} of 11 · Press day</span>
            ) : atProofs(p) ? (
              <span className="home-list-step">Step 8 of 11 · Proofs</span>
            ) : atSchedule(p) ? (
              <span className="home-list-step">Step 7 of 11 · Schedule</span>
            ) : atFacilitator(p) ? (
              <span className="home-list-step">Step 6 of 11 · Facilitator</span>
            ) : atRoles(p) ? (
              <span className="home-list-step">Step 5 of 11 · Roles</span>
            ) : pledged(p) ? (
              <span className="home-list-step">Step 4 of 11 · The room</span>
            ) : (
              <a href={pledgePage(p.id)} className="home-list-step">
                Step 3 of 11 · Owner pledge
              </a>
            )}
          </li>
        ))}
      </ul>
      <a href={STORY} className="home-list-new">
        + New pre-mortem
      </a>
    </nav>
  );
}

/** The one thing to do next: the pledge until it's agreed, then the room, then the roles, then
 * the facilitator's answer. */
function NextStep({ preMortem, waiting }: { preMortem: PreMortem; waiting: Waiting | null }) {
  if (!pledged(preMortem)) {
    return (
      <section aria-label="Next" className="home-next">
        <div className="home-next-text">
          <Kicker tone="accent">Next · Owner pledge</Kicker>
        </div>
        <Button variant="primary" arrow href={pledgePage(preMortem.id)}>
          Agree to the pledge
        </Button>
      </section>
    );
  }
  if (atProofs(preMortem)) return <Locked preMortem={preMortem} />;
  if (waiting !== null) return <FacilitatorNext preMortem={preMortem} waiting={waiting} />;
  if (atRoles(preMortem)) {
    return (
      <section aria-label="Next" className="home-next">
        <div className="home-next-text">
          <Kicker tone="accent">Next · Roles</Kicker>
        </div>
        <Button variant="primary" arrow href={rolesPage(preMortem.id)}>
          Assign roles
        </Button>
      </section>
    );
  }
  return (
    <section aria-label="Next" className="home-next">
      <div className="home-next-text">
        <Kicker tone="accent">Next · CTA 2 · The contributors</Kicker>
        <span className="home-next-title">Test the room</span>
        <span className="home-next-sub">4–6 people who know the plan, with at least one likely to disagree.</span>
      </div>
      <Button variant="primary" arrow href={roomPage(preMortem.id)}>
        Test the room
      </Button>
    </section>
  );
}

/** "Thu, Dec 3 · 10:00–11:00am" for the locked press day. */
function pressDayLine(preMortem: PreMortem): string {
  const s = preMortem.progress.schedule;
  if (!s?.date || !s.start || !s.minutes) return "";
  return `${weekdayDay(s.date)} · ${timeRange(s.start, s.minutes)}`;
}

function Locked({ preMortem }: { preMortem: PreMortem }) {
  return (
    <section aria-label="Next" className="home-next">
      <div className="home-next-text">
        <Kicker tone="accent">Step 7 · scheduled</Kicker>
        <span className="home-next-title">Press day locked</span>
        <span className="home-next-sub">{pressDayLine(preMortem)}</span>
      </div>
      <Button variant="secondary" href={schedulePage(preMortem.id)}>
        Move the date
      </Button>
    </section>
  );
}

/** From today to the edition date, with the latest day press day can be. */
function Timeline({ preMortem, now }: { preMortem: PreMortem; now: string }) {
  const commit = preMortem.commitment_date;
  const marks = [
    {
      date: shortDate(now),
      label: "Today",
      sub: commit > now ? `${daysBetween(now, commit)} days to commitment` : "Commitment date passed",
    },
    {
      date: `By ${shortDate(subtractDays(commit, PRESS_DAY_LEAD_DAYS))}`,
      label: "Press day",
      sub: "At least 14 days before you commit",
    },
    { date: shortDate(commit), label: "Commitment", sub: "When it becomes hard to undo" },
    { date: shortDate(preMortem.edition_date), label: "Edition date", sub: "The date the story is printed for" },
  ];
  return (
    <section aria-labelledby="home-time" className="home-box">
      <h2 id="home-time" className="home-box-title">
        Timeline
      </h2>
      <ol className="home-timeline">
        {marks.map((m) => (
          <li key={m.label}>
            <span className="home-timeline-date">{m.date}</span>
            <span className="home-timeline-label">{m.label}</span>
            <span className="story-small">{m.sub}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The chip or chips for the Decision row: Needed (to Edit) before a Note, a tick when neither. */
function DecisionState({ rows, id }: { rows: Check[]; id: number }) {
  if (rows.some((r) => r.level === "needed")) {
    return (
      <a href={editPage(id)}>
        <Chip level="needed" />
      </a>
    );
  }
  return rows.some((r) => r.level === "note") ? <Chip level="note" /> : <Chip level="clear" />;
}

function StepRow({ n, name, detail, children }: { n: string; name: string; detail: string; children: ReactNode }) {
  return (
    <li className="home-step">
      <span className="home-step-num">{n}</span>
      <span className="home-step-name">{name}</span>
      <span className="home-step-detail">{detail}</span>
      <span className="home-step-state">{children}</span>
    </li>
  );
}

/** The room's row: its saved size with a way to edit it, or whether it is next. */
function RoomRow({ preMortem }: { preMortem: PreMortem }) {
  const room = preMortem.progress.room;
  if (room === null) {
    return (
      <StepRow n="04" name="The room" detail="Not started">
        {pledged(preMortem) ? <Chip className="home-chip-next">Next</Chip> : <Chip>Later</Chip>}
      </StepRow>
    );
  }
  return (
    <StepRow n="04" name="The room" detail={`${room.n} people`}>
      <a href={roomPage(preMortem.id)} className="home-step-edit">
        Edit the room
      </a>{" "}
      {isHold(room.n) ? <Chip level="hold" /> : <Chip>Done</Chip>}
    </StepRow>
  );
}

/** The roles' row: Needed while R1 or R2 fails, a Hold for each tag missing, else a tick. */
function RolesRow({ preMortem }: { preMortem: PreMortem }) {
  const roles = preMortem.progress.roles;
  if (roles === null) {
    return (
      <StepRow n="05" name="Roles" detail="Not started">
        {atRoles(preMortem) ? <Chip className="home-chip-next">Next</Chip> : <Chip>Later</Chip>}
      </StepRow>
    );
  }
  const missing = [roles.skeptic, roles.outsider].filter((who) => who === null).length;
  return (
    <StepRow n="05" name="Roles" detail="Facilitator, skeptic, outsider">
      {roles.needed.length > 0 ? (
        <Chip level="needed" />
      ) : missing > 0 ? (
        Array.from({ length: missing }, (_, i) => <Chip key={i} level="hold" />)
      ) : (
        <Chip level="clear" />
      )}
    </StepRow>
  );
}

const INVITE_DETAIL = { invited: "Waiting", declined: "Declined", expired: "Expired" };

/** The facilitator's row: F1 Needed until they accept, next once the roles are saved and pledged. */
function InviteRow({ preMortem }: { preMortem: PreMortem }) {
  const invite = preMortem.progress.invite;
  if (invite === null) {
    return (
      <StepRow n="06" name="Facilitator" detail="Not invited">
        <Chip>Later</Chip>
      </StepRow>
    );
  }
  if (invite.state === "accepted" && invite.accepted_at !== null) {
    return (
      <StepRow n="06" name="Facilitator" detail={`Accepted ${shortDay(localDay(invite.accepted_at))}`}>
        <Chip level="clear" />
      </StepRow>
    );
  }
  return (
    <StepRow n="06" name="Facilitator" detail={INVITE_DETAIL[invite.state as keyof typeof INVITE_DETAIL]}>
      <Chip level="needed" /> {atFacilitator(preMortem) ? <Chip className="home-chip-next">Next</Chip> : <Chip>Later</Chip>}
    </StepRow>
  );
}

/** The schedule's row: the locked date with Needed for S1 and a Hold for each of S2 and S3 open,
 * else a tick; next once the facilitator has confirmed. */
function ScheduleRow({ preMortem }: { preMortem: PreMortem }) {
  const schedule = preMortem.progress.schedule;
  if (!atProofs(preMortem) || schedule === null) {
    return (
      <StepRow n="07" name="Schedule" detail="Not set">
        {atSchedule(preMortem) ? <Chip className="home-chip-next">Next</Chip> : <Chip>Later</Chip>}
      </StepRow>
    );
  }
  const holds = schedule.open.filter((id) => id !== "S1");
  return (
    <StepRow n="07" name="Schedule" detail={pressDayLine(preMortem)}>
      {schedule.open.includes("S1") && <Chip level="needed" />}
      {holds.map((id) => (
        <Chip key={id} level="hold" />
      ))}
      {schedule.open.length === 0 && <Chip level="clear" />}
    </StepRow>
  );
}

/** Each hold the owner kept, with their reason: D6 for a committed decision, C3 for a big room,
 * R3 and R4 for going without a skeptic or an outsider, S2 and S3 for press day; then F2 as a
 * Note when the facilitator skipped practice. */
function acknowledgedHolds(preMortem: PreMortem): string {
  const holds: KeptHold[] = [];
  if (preMortem.status === "committed") holds.push({ id: "D6", reason: preMortem.committed_reason });
  const room = preMortem.progress.room;
  if (room?.hold_reason) holds.push({ id: "C3", reason: room.hold_reason });
  const roles = preMortem.progress.roles;
  if (roles?.skeptic === null && roles.skeptic_reason) holds.push({ id: "R3", reason: roles.skeptic_reason });
  if (roles?.outsider === null && roles.outsider_reason) holds.push({ id: "R4", reason: roles.outsider_reason });
  const schedule = preMortem.progress.schedule;
  if (schedule?.gap_reason) holds.push({ id: "S2", reason: schedule.gap_reason });
  if (schedule?.length_reason) holds.push({ id: "S3", reason: schedule.length_reason });
  const line = holds.length ? holdsLine(holds, room?.n ?? 0) : "none.";
  return schedule?.practice === "skipped" ? `${line} Note: F2 Facilitator skipped practice.` : line;
}

/** Each step up to the schedule: how far it has got, and which one is next. */
function ByStep({ preMortem, rows }: { preMortem: PreMortem; rows: Check[] }) {
  const agreed = preMortem.pledged_at;
  return (
    <section aria-labelledby="home-ready" className="home-box">
      <h2 id="home-ready" className="home-box-title">
        Before we go to print · by step
      </h2>
      <ul className="home-steps">
        <StepRow n="02" name="Decision" detail={`${passedCount(rows)} of 8`}>
          <DecisionState rows={rows} id={preMortem.id} />
        </StepRow>
        {agreed ? (
          <StepRow n="03" name="Account + pledge" detail={`Agreed ${shortDay(localDay(agreed))}`}>
            <Chip level="clear" />
          </StepRow>
        ) : (
          <StepRow n="03" name="Account + pledge" detail="Not agreed">
            <Chip level="needed" /> <Chip className="home-chip-next">Next</Chip>
          </StepRow>
        )}
        <RoomRow preMortem={preMortem} />
        <RolesRow preMortem={preMortem} />
        <InviteRow preMortem={preMortem} />
        <ScheduleRow preMortem={preMortem} />
      </ul>
      <p className="story-small">Acknowledged holds: {acknowledgedHolds(preMortem)}</p>
    </section>
  );
}

function TheStory({ preMortem }: { preMortem: PreMortem }) {
  return (
    <section aria-labelledby="home-story" className="home-box">
      <div className="home-story-head">
        <h2 id="home-story" className="home-box-title">
          The story
        </h2>
        <Button variant="link" href={editPage(preMortem.id)}>
          Edit
        </Button>
      </div>
      <p className="home-success">
        <span className="story-small">Success looks like</span> <span>{preMortem.success}</span>
      </p>
      <StoryFacts commit={preMortem.commitment_date} horizon={preMortem.edition_date} status={preMortem.status} />
    </section>
  );
}

function kicker(rows: Check[], preMortem: PreMortem): string {
  const parts = [];
  if (!rows.some((r) => r.level === "needed")) parts.push("✓ Story ready");
  if (pledged(preMortem)) parts.push("✓ Pledge agreed");
  return parts.join(" · ");
}

function HomeMain({ preMortem, waiting }: { preMortem: PreMortem; waiting: Waiting | null }) {
  const now = today();
  const rows = checks(draftOf(preMortem), now);
  const said = kicker(rows, preMortem);
  return (
    <div className="home-main">
      <div className="story-intro">
        {said && <Kicker tone="ink">{said}</Kicker>}
        <h1 className="story-title">{preMortem.name}</h1>
        <p className="story-standfirst">{withFullStop(preMortem.decision)}</p>
      </div>
      <StepTrack steps={ownerSteps(currentStep(preMortem))} label="Journey" />
      <NextStep preMortem={preMortem} waiting={waiting} />
      <div className="home-columns">
        <Timeline preMortem={preMortem} now={now} />
        <ByStep preMortem={preMortem} rows={rows} />
      </div>
      {waiting && <TheRoom preMortem={preMortem} waiting={waiting} />}
      <TheStory preMortem={preMortem} />
    </div>
  );
}

/** The invite and the room, which the home shows from the roles' save until the facilitator answers. */
async function waitingFor(preMortem: PreMortem): Promise<Waiting | null> {
  if (!atFacilitator(preMortem)) return null;
  const [roles, room] = await Promise.all([getRoles(preMortem.id), getRoom(preMortem.id)]);
  return { roles, room };
}

async function load(id: number | undefined): Promise<Loaded | null> {
  const [owner, preMortems, facilitated] = await Promise.all([signedInOwner(), listPreMortems(), listFacilitating()]);
  const current = id === undefined ? preMortems[0] : preMortems.find((p) => p.id === id);
  if (current) {
    const waiting = await waitingFor(current);
    return { state: "ready", owner, preMortems, current, waiting, facilitating: facilitated.length > 0 };
  }
  if (id !== undefined) return { state: "not found", owner };
  goTo(STORY);
  return null;
}

/** The owner's home: their pre-mortems, and where the one shown (`id`, else the newest) stands. */
export function Home({ id }: { id?: number }) {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    load(id).then(
      (result) => {
        if (live && result) setLoaded(result);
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
        <OwnerBar owner={loaded.owner} facilitating={loaded.state === "ready" && loaded.facilitating}>
          {loaded.state === "ready" && loaded.current.press_day !== null ? pressDayBar(loaded.current) : "· Home"}
        </OwnerBar>
      )}
      <main className="story home">
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {loaded.state === "not found" && (
          <div className="story-intro">
            <p role="alert">not found</p>
            <Button variant="link" href={HOME}>
              Go to your pre-mortems
            </Button>
          </div>
        )}
        {loaded.state === "ready" && (
          <>
            <PreMortemList preMortems={loaded.preMortems} current={loaded.current} />
            {loaded.current.press_day !== null ? (
              <OwnerPressDay preMortem={loaded.current} />
            ) : (
              <HomeMain preMortem={loaded.current} waiting={loaded.waiting} />
            )}
          </>
        )}
      </main>
    </div>
  );
}
