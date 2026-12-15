import { useEffect, useState } from "react";

import { ApiError, primeCsrf, signedInOwner } from "./api";
import { useClock } from "./clock";
import { rolesDetail } from "./Facilitating";
import { type FacilitatedDetail, getFacilitated, openPressDay } from "./facilitatingApi";
import { FacilitatorBar } from "./FacilitatorBar";
import { goTo } from "./navigate";
import { clockTime, minutesToStart, weekdayDay } from "./pressDay";
import { firstWord, holdsLine } from "./roleChecks";
import { daysBetween, localDay, shortDay, today } from "./storyDraft";
import { Button, Chip, Kicker, ownerSteps, StepTrack } from "./ui";

const SIGN_IN = "/sign-in/";
const PROOFS_STEP = 7;
const NOT_CONNECTED = "Connect the shared screen first. It shows the join code.";
const CONNECTED = "Shows the join code on the shared screen. Phones can join from here on.";

const consolePage = (id: number) => `/press-days/${id}/`;

/** The site bar's middle: the join code once the press day is open, and when it starts. */
function Bar({ d, now }: { d: FacilitatedDetail; now: Date }) {
  const { date, start } = d.schedule;
  const code = d.press_day?.join_code;
  const minutes = date && start ? minutesToStart(date, start, now) : null;
  return (
    <span className="pf-bar">
      <span className="pf-code">{code ?? "not open"}</span>
      <span className="site-dim">
        {weekdayDay(today()).replace(",", "")} · {clockTime(now)}
        {minutes !== null && minutes > 0 && (
          <>
            {" "}
            · starts in <span className="site-ink">{minutes} min</span>
          </>
        )}
      </span>
    </span>
  );
}

function Rows({ d }: { d: FacilitatedDetail }) {
  const { date, minutes, n, budget_minutes } = d.schedule;
  const rows: [string, string, string][] = [
    ["02", "The story", `${d.story_passed} of 8 · locked`],
    ["03", "Owner pledge", d.pledged_at ? `Agreed ${shortDay(localDay(d.pledged_at))}` : "Not agreed"],
    ["04", "The room", `${n} contributors · ~${budget_minutes} min`],
    ["05", "Roles", d.skeptic || d.outsider ? `${rolesDetail(d)} named` : rolesDetail(d)],
    ["06", "Facilitator", d.practice ? `Accepted · practice ${d.practice}` : "Accepted"],
    ["07", "Schedule", date && minutes ? `${minutes} min · ${daysBetween(date, d.commitment_date)} days early` : "Not set"],
  ];
  return (
    <ul className="fh-rows">
      {rows.map(([step, name, detail]) => (
        <li key={name}>
          <span className="fh-tick" aria-hidden="true">
            ✓
          </span>
          <span className="pf-step site-dim">{step}</span>
          <span className="fh-row-name">{name}</span>
          <span className="story-small">{detail}</span>
        </li>
      ))}
    </ul>
  );
}

function FromPrep({ d }: { d: FacilitatedDetail }) {
  const owner = firstWord(d.owner);
  return (
    <section aria-labelledby="pf-prep" className="pf-box">
      <span className="pf-head">
        <h2 id="pf-prep" className="fh-box-title">
          Before we go to print · from prep
        </h2>
        <span className="story-small">
          {d.needed.length} needed · {d.open_holds.length} open holds
        </span>
      </span>
      <Rows d={d} />
      <p className="pf-holds story-small">
        <Chip>Ack’d holds</Chip>{" "}
        {d.holds.length
          ? holdsLine(d.holds, d.schedule.n)
          : `None. Any ${owner} acknowledged would show here with their reason, so you can name it before the headline.`}
      </p>
    </section>
  );
}

/** The room in the order planned from the owner's list, the owner last, with the role tags. */
function Order({ d }: { d: FacilitatedDetail }) {
  const tag = (name: string) => (name === d.skeptic ? "Skeptic" : name === d.outsider ? "Outsider" : null);
  const people = [...d.room.map((m) => ({ name: m.name, tag: tag(m.name) })), { name: d.owner, tag: "Owner · last" }];
  return (
    <section aria-labelledby="pf-order" className="pf-box">
      <h2 id="pf-order" className="fh-box-title">
        On the record · planned order
      </h2>
      <ol className="pf-order">
        {people.map((p, i) => (
          <li key={p.name} className={i === people.length - 1 ? "pf-owner" : undefined}>
            <span className="pf-order-n">{String(i + 1).padStart(2, "0")}</span>
            <span className="pf-order-name">{p.name}</span>
            {p.tag && <span className="pf-order-tag">{p.tag}</span>}
          </li>
        ))}
      </ol>
      <span className="story-small">Planned from your room. Whoever joins sets the final order, owner last.</span>
      <span className="story-small">Skeptic and outsider tags are only on your screen. Phones and the shared screen show names.</span>
    </section>
  );
}

function RoomCheck({ d, onOpened }: { d: FacilitatedDetail; onOpened: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const opened = d.press_day;

  async function openScreen() {
    setError(null);
    setBusy(true);
    // Opened before the request, so the browser counts it as the click's own tab.
    const tab = window.open("", "_blank");
    try {
      const { screen_url } = await openPressDay(d.id);
      if (tab) {
        tab.opener = null;
        tab.location.href = screen_url;
      }
      onOpened();
    } catch (e) {
      tab?.close();
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <section aria-labelledby="pf-room" className="pf-box pf-room">
      <h2 id="pf-room" className="fh-box-title">
        Room check
      </h2>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <Button variant="solid" block onClick={openScreen} disabled={busy}>
        Open the shared screen on the projector
      </Button>
      {opened ? (
        <>
          <Button variant="primary" block href={consolePage(opened.id)}>
            Open the room
          </Button>
          <span className="story-small">{CONNECTED}</span>
        </>
      ) : (
        <>
          <Button variant="secondary" block disabled>
            Open the room
          </Button>
          <span className="pf-warn">{NOT_CONNECTED}</span>
        </>
      )}
    </section>
  );
}

function Practice({ owner }: { owner: string }) {
  return (
    <section aria-labelledby="pf-practice" className="pf-practice">
      <Kicker tone="dim">
        <span id="pf-practice">From your practice run</span>
      </Kicker>
      <p>Say the headline as fact, then stop talking.</p>
      <p>If {owner} replies while others are on the record: “Hold that until the round ends.”</p>
      <p>Every top risk leaves with an owner and a sign to watch.</p>
    </section>
  );
}

function Page({ d, onOpened }: { d: FacilitatedDetail; onOpened: () => void }) {
  const owner = firstWord(d.owner);
  return (
    <main className="story pf">
      <StepTrack steps={ownerSteps(PROOFS_STEP)} />
      <div className="pf-columns">
        <div className="pf-main">
          <div className="story-intro">
            <Kicker>Proofs · CTA 4</Kicker>
            <h1 className="story-title">
              One last look <em>before we print.</em>
            </h1>
            <span className="story-standfirst">
              Everything was checked during prep. The story, the room and the headline are locked, so the room gets exactly what {owner}{" "}
              prepared.
            </span>
          </div>
          <FromPrep d={d} />
          <Order d={d} />
        </div>
        <div className="pf-side">
          <RoomCheck d={d} onOpened={onOpened} />
          <Practice owner={owner} />
        </div>
      </div>
    </main>
  );
}

/** Step 8, proofs: one last look at what prep checked, then the shared screen and the room. */
export function Proofs({ id }: { id: number }) {
  const [detail, setDetail] = useState<FacilitatedDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  function load() {
    return getFacilitated(id).then(setDetail);
  }

  useEffect(() => {
    let live = true;
    Promise.all([signedInOwner(), primeCsrf()])
      .then(([me]) => {
        if (me.username === null) throw new ApiError("sign in first", 401);
        return getFacilitated(id);
      })
      .then(
        (d) => {
          if (live) setDetail(d);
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

  const now = useClock();
  return (
    <div className="site">
      {detail && (
        <FacilitatorBar name={detail.facilitator_name} role="Facilitator · not a contributor" aside={<Bar d={detail} now={now} />}>
          · Press day · Step 8 of 11
        </FacilitatorBar>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {detail && <Page d={detail} onOpened={() => void load().catch((e: Error) => setError(e.message))} />}
    </div>
  );
}
