import { useEffect, useState } from "react";

import { ApiError, primeCsrf, signedInOwner } from "./api";
import { confirmSetup, type FacilitatedDetail, getFacilitated, recordPractice } from "./facilitatingApi";
import { FacilitatorBar } from "./FacilitatorBar";
import { goTo } from "./navigate";
import { firstWord, midSentence } from "./roleChecks";
import { longDay } from "./storyDraft";
import { Button, Kicker } from "./ui";

const SIGN_IN = "/sign-in/";
const FACILITATING = "/facilitating/";

type Kind = "big" | "accent" | "ink" | "dim";

interface Moment {
  label: string;
  kicker: string;
  title: string;
  body: string;
  say: string;
  lines: [string, Kind][];
}

/** The four moments, on example data with the story's name, owner and edition date filled in. */
export function moments(detail: Pick<FacilitatedDetail, "name" | "owner" | "edition_date">): Moment[] {
  const owner = firstWord(detail.owner) || "The owner";
  const year = detail.edition_date.slice(0, 4);
  return [
    {
      label: "Hold the frame",
      kicker: "03 · The headline",
      title: "Say it as a fact. Then stop talking.",
      body: "The headline is locked on every screen. Read it slowly, past tense. Don’t soften it with “imagine” or “what if”.",
      say: `“It’s ${longDay(detail.edition_date)}, ${year}. The ${midSentence(detail.name)} failed. Alone, in silence, write every reason it failed.”`,
      lines: [
        [`${detail.name} fails`, "big"],
        ["‖ Pause", "accent"],
        ["Alone, in silence, write every reason it failed.", "ink"],
        ["Avoid: “What could go wrong?”", "dim"],
      ],
    },
    {
      label: "Owner goes last",
      kicker: "05 · On the record",
      title: `${owner} goes last, every pass.`,
      body: `The order is fixed with ${owner} at the end. Replies stay locked while others are on the record. If ${owner} starts explaining, you’ll get a nudge; say so out loud, kindly.`,
      say: `“${owner}, hold that until the round ends. Next up, Ade.”`,
      lines: [
        [`Sam → Priya → Marcus → Jo → Ade → ${owner}`, "ink"],
        [`Note L2 · ${owner} is replying`, "accent"],
        ["Replies unlock when everyone has gone.", "dim"],
      ],
    },
    {
      label: "Nothing unowned",
      kicker: "08 · The correction",
      title: "Nothing goes to print without an owner.",
      body: "Each of the top three needs a fix or an accepted risk, a named owner, and a sign to watch. About six minutes each.",
      say: "“Who owns this one? What would we see first if it started happening?”",
      lines: [
        ["1 · Date held over pilot evidence  ✓ fix ✓ owner ✓ sign", "ink"],
        ["2 · Bill shock  ✓ fix ✓ owner ○ sign", "ink"],
        ["Not ready to print · 1 sign to watch needed (L4)", "accent"],
      ],
    },
    {
      label: "Off the record",
      kicker: "Throughout",
      title: "You see counts, never private answers.",
      body: "While people write, you see how many notes each has, not what they wrote. Confidence and “said everything?” show only as room totals, with four or more answers.",
      say: "“Your notes and ratings are private. Nobody here, including me, sees yours.”",
      lines: [
        ["Notes: Sam 4 · Priya 3 · Marcus 5", "ink"],
        ["Confidence: room total only", "ink"],
        ["Never: who rated what, who added a +1", "dim"],
      ],
    },
  ];
}

/** "5:00" */
export const clockOf = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function Steps({ list, step, onGo }: { list: Moment[]; step: number; onGo: (i: number) => void }) {
  return (
    <ol aria-label="Practice progress" className="pr-tabs">
      {list.map((m, i) => (
        <li key={m.label}>
          <button
            type="button"
            className={i === step ? "pr-tab pr-tab-now" : i < step ? "pr-tab pr-tab-done" : "pr-tab"}
            aria-current={i === step ? "step" : undefined}
            onClick={() => onGo(i)}
          >
            <span className="pr-tab-num">{String(i + 1).padStart(2, "0")}</span>
            <span className="pr-tab-label">{m.label}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function MomentView({ moment }: { moment: Moment }) {
  return (
    <section aria-live="polite" className="pr-moment">
      <div className="pr-moment-text">
        <Kicker tone="accent">{moment.kicker}</Kicker>
        <h2 className="pr-moment-title">{moment.title}</h2>
        <p>{moment.body}</p>
        <span className="pr-say">
          <span className="pr-say-label">Say</span>
          <span className="pr-say-line">{moment.say}</span>
        </span>
      </div>
      <div className="pr-see">
        <span className="pr-say-label">What you'll see</span>
        {moment.lines.map(([text, kind]) => (
          <span key={text} className={`pr-line pr-line-${kind}`}>
            {text}
          </span>
        ))}
      </div>
    </section>
  );
}

function Confirm({ detail, onPick, busy }: { detail: FacilitatedDetail; onPick: () => void; busy: boolean }) {
  const [ticked, setTicked] = useState(detail.confirmed_at !== null);
  const owner = firstWord(detail.owner);
  return (
    <section className="pr-confirm">
      <Kicker tone="dim">{detail.practice === "skipped" ? "Practice skipped" : "✓ Practice done"}</Kicker>
      <h2 className="pr-moment-title">Confirm the setup with {owner}.</h2>
      <div className="pr-tiles">
        <div>
          <span className="story-small">Off the record</span>
          <span className="pr-tile-value">{clockOf(detail.writing_seconds)}</span>
        </div>
        <div>
          <span className="story-small">Choosing the lead</span>
          <span className="pr-tile-value">3 votes, max 2</span>
        </div>
        <div>
          <span className="story-small">The correction</span>
          <span className="pr-tile-value">Top 3</span>
        </div>
      </div>
      <label className={ticked ? "pr-check pr-check-on" : "pr-check"}>
        <input type="checkbox" checked={ticked} onChange={() => setTicked(!ticked)} />
        <span>
          <b>I've read the story and these settings work for me.</b>
          {ticked && <span className="site-dim"> {owner} sees you're confirmed, and scheduling opens for you both.</span>}
        </span>
      </label>
      {ticked && (
        <Button variant="primary" arrow onClick={onPick} disabled={busy}>
          Pick a date with {owner}
        </Button>
      )}
    </section>
  );
}

function PracticeRun({ start }: { start: FacilitatedDetail }) {
  const [detail, setDetail] = useState(start);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = moments(detail);
  const finished = step >= list.length;

  async function run(write: () => Promise<FacilitatedDetail | void>) {
    setError(null);
    setBusy(true);
    try {
      await primeCsrf();
      const next = await write();
      if (next) setDetail(next);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  const finish = (practice: "done" | "skipped") =>
    run(async () => {
      const next = await recordPractice(detail.id, practice);
      setStep(list.length);
      return next;
    });

  const pick = () =>
    run(async () => {
      await confirmSetup(detail.id);
      goTo(FACILITATING);
    });

  return (
    <main className="story pr">
      <div className="story-intro">
        <Kicker tone="accent">Step 6 · about 5 minutes · example data</Kicker>
        <h1 className="story-title">
          Four moments <em>where your voice matters.</em>
        </h1>
        <p className="story-standfirst">The tool holds most of the rules. These four are yours.</p>
      </div>
      <Steps list={list} step={step} onGo={setStep} />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!finished && (
        <>
          <MomentView moment={list[step]!} />
          <div className="pr-nav">
            <Button onClick={() => setStep(Math.max(0, step - 1))}>← Back</Button>
            {step === list.length - 1 ? (
              <Button variant="solid" onClick={() => finish("done")} disabled={busy}>
                Finish practice
              </Button>
            ) : (
              <Button variant="solid" onClick={() => setStep(step + 1)}>
                Next →
              </Button>
            )}
          </div>
        </>
      )}
      {finished && <Confirm detail={detail} onPick={pick} busy={busy} />}
      <span className="story-small">
        Short on time?{" "}
        <Button variant="link" onClick={() => finish("skipped")} disabled={busy}>
          Skip practice
        </Button>
        . {firstWord(detail.owner)} sees a Note (F2); nothing is held up.
      </span>
    </main>
  );
}

type Loaded = { state: "loading" } | { state: "not found"; name: string } | { state: "ready"; name: string; detail: FacilitatedDetail };

async function load(id: number): Promise<Loaded> {
  const me = await signedInOwner();
  if (me.username === null) throw new ApiError("sign in first", 401);
  const name = me.name ?? me.username;
  try {
    return { state: "ready", name, detail: await getFacilitated(id) };
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return { state: "not found", name };
    throw e;
  }
}

/** Step 6 for the facilitator: a practice run on example data, then confirming the setup. */
export function Practice({ id }: { id: number }) {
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
      {loaded.state !== "loading" && <FacilitatorBar name={loaded.name}>· Practice run</FacilitatorBar>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {loaded.state === "not found" && (
        <main className="story">
          <div className="story-intro">
            <p role="alert">not found</p>
            <Button variant="link" href={FACILITATING}>
              Go to the sessions you facilitate
            </Button>
          </div>
        </main>
      )}
      {loaded.state === "ready" && <PracticeRun start={loaded.detail} />}
    </div>
  );
}
