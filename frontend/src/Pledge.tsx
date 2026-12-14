import { useEffect, useState } from "react";

import {
  ApiError,
  getPreMortem,
  type PreMortem,
  pledge,
  primeCsrf,
  signedInOwner,
} from "./api";
import { failureHeadline } from "./headline";
import { goTo } from "./navigate";
import { Button, Chip, Kicker, Monogram, PersonRow } from "./ui";

const SIGN_IN = "/sign-in/";
const HOME = "/home/";

const PROMISES = [
  {
    key: "goLast",
    title: "I’ll go last.",
    body: "I hear everyone else’s pieces before I give mine.",
    why: "When the senior voice goes first, everyone anchors to it.",
  },
  {
    key: "noRebuttal",
    title: "I won’t rebut.",
    body: "While others are on the record, I listen. No defending, no “actually…”.",
    why: "One rebuttal shows the room what happens to disagreement.",
  },
] as const;

type Ticks = Record<(typeof PROMISES)[number]["key"], boolean>;

type Loaded =
  | { state: "loading" }
  | { state: "not found" }
  | { state: "ready"; owner: string; preMortem: PreMortem };

function PledgeBar({ owner }: { owner?: string }) {
  return (
    <header className="site-bar">
      <span>
        Pre-Mortem{" "}
        <span className="site-dim">· Step 3 of 11 · Owner pledge</span>
      </span>
      {owner && <PersonRow name={owner} />}
    </header>
  );
}

/** What contributors' phones will show about the owner before the headline. */
function PhonePreview({
  name,
  owner,
  agreed,
}: {
  name: string;
  owner: string;
  agreed: boolean;
}) {
  return (
    <aside aria-labelledby="pledge-room" className="pledge-room">
      <h2 id="pledge-room" className="pledge-room-title">
        Contributors will see this
      </h2>
      <div className="pledge-phone">
        <p className="pledge-phone-paper">The Advance Edition</p>
        <p className="pledge-phone-headline">{failureHeadline(name)}</p>
        <div
          className={
            agreed
              ? "pledge-phone-owner pledge-phone-agreed"
              : "pledge-phone-owner"
          }
        >
          <p className="pledge-phone-person">
            <Monogram name={owner} />
            <span>{owner} · owner</span>
          </p>
          <p className="pledge-phone-line">
            {agreed
              ? "Has agreed to go last and not to rebut."
              : "Hasn’t agreed yet."}
          </p>
        </div>
        <p className="story-small">On every phone, before the headline.</p>
      </div>
      <p className="story-small">
        People tend to speak up more when they know the owner agreed to hear
        them out.
      </p>
    </aside>
  );
}

/** Step 3, after the account: the owner promises to go last and not to rebut. */
export function Pledge({ id }: { id: number }) {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [ticks, setTicks] = useState<Ticks>({
    goLast: false,
    noRebuttal: false,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([signedInOwner(), getPreMortem(id)]).then(
      ([owner, preMortem]) => {
        if (!live) return;
        const agreed = preMortem.pledged_at !== null;
        setTicks({ goLast: agreed, noRebuttal: agreed });
        setLoaded({
          state: "ready",
          owner: owner.name ?? owner.username ?? "",
          preMortem,
        });
      },
      (e: unknown) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 401) goTo(SIGN_IN);
        else if (e instanceof ApiError && e.status === 404)
          setLoaded({ state: "not found" });
        else setError((e as Error).message);
      },
    );
    return () => {
      live = false;
    };
  }, [id]);

  if (loaded.state !== "ready") {
    return (
      <div className="site">
        <PledgeBar />
        <main className="story">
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
        </main>
      </div>
    );
  }

  const { owner, preMortem } = loaded;
  const alreadyAgreed = preMortem.pledged_at !== null;
  const count = Number(ticks.goLast) + Number(ticks.noRebuttal);
  const agreed = count === 2;

  async function onContinue() {
    setError(null);
    setBusy(true);
    try {
      await primeCsrf();
      await pledge(id);
      goTo(HOME);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="site">
      <PledgeBar owner={owner} />
      <main className="story pledge">
        <div className="pledge-promises">
          <div className="story-intro">
            <Kicker tone="accent">Before the room</Kicker>
            <h1 className="story-title">
              Two promises, <em>because you own the plan.</em>
            </h1>
            <p className="story-standfirst">
              The tool holds you to both. Agreeing now means no surprises on
              press day.
            </p>
          </div>
          <div className="pledge-list">
            {PROMISES.map((promise) => (
              <label
                key={promise.key}
                className={
                  ticks[promise.key] ? "pledge-row pledge-row-on" : "pledge-row"
                }
              >
                <input
                  type="checkbox"
                  checked={ticks[promise.key]}
                  disabled={alreadyAgreed}
                  onChange={(e) =>
                    setTicks({ ...ticks, [promise.key]: e.target.checked })
                  }
                />
                <span className="pledge-row-text">
                  <span className="pledge-row-title">{promise.title}</span>{" "}
                  <span>{promise.body}</span>{" "}
                  <span className="pledge-row-why">{promise.why}</span>
                </span>
              </label>
            ))}
          </div>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <Button
            variant="primary"
            arrow
            block
            disabled={!agreed || busy}
            onClick={onContinue}
          >
            Go to your pre-mortem
          </Button>
          {!agreed && (
            <p className="pledge-blocked">
              <Chip level="needed" />
              <span className="pledge-blocked-text">
                {count === 0
                  ? "Agree to both to continue."
                  : "One promise left."}
              </span>
              <span className="pledge-blocked-id">A1</span>
            </p>
          )}
        </div>
        <PhonePreview name={preMortem.name} owner={owner} agreed={agreed} />
      </main>
    </div>
  );
}
