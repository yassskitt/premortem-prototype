import { useEffect, useState } from "react";

import { ApiError, type Owner, primeCsrf, signedInOwner } from "./api";
import { calendarFile, nextEditions } from "./debriefModel";
import { type Debrief, getDebrief, markFollowUpsSent } from "./debriefApi";
import { handOffs, handOffTheFixes, handOffTo, shareTheDecision, thankTheRoom, weekdayShort } from "./followUpsModel";
import { goTo } from "./navigate";
import { OwnerBar } from "./OwnerBar";
import { SEND_STEP } from "./OwnerPressDay";
import { localDay, shortDay } from "./storyDraft";
import { Button, CopyBlock, Kicker, ownerSteps, StepTrack } from "./ui";

const SIGN_IN = "/sign-in/";

export const NOTHING_SENT = "Three messages to paste where your team talks. Nothing is sent from here.";
export const NOTHING_TO_HAND_OFF = "Nothing to hand off: you own every fix.";
export const ONE_FILE = "One calendar file with all three. Each links back here.";
export const footNote = (due: string) =>
  `Not sent by ${due}? Your home shows a Note (K1). The thank-you names people only by role in the plan, never who added a +1.`;

const EDITION_LABELS: Record<string, string> = {
  "follow-up-edition": "follow-up edition",
  "go-no-go": "go/no-go",
  "edition-day": "edition day",
};

interface Message {
  key: string;
  title: string;
  to: string;
  why: string;
  text: string;
}

function messages(d: Debrief, today: string): Message[] {
  const list: Message[] = [
    {
      key: "thanks",
      title: "Thank the room",
      to: `To: everyone who was there (${d.contributors})`,
      why: "People tend to speak up next time when they see it mattered.",
      text: thankTheRoom(d, today),
    },
    {
      key: "decision",
      title: "Share what you decided",
      to: "To: contributors, and anyone else who should know",
      why: "Shows the pieces went somewhere. Same summary as the CSV, in plain words.",
      text: shareTheDecision(d),
    },
  ];
  if (handOffs(d).length > 0) {
    list.push({
      key: "hand-off",
      title: "Hand off the fixes",
      to: handOffTo(d),
      why: "Each owner gets their item and its signs to watch, so nothing waits on you.",
      text: handOffTheFixes(d),
    });
  }
  return list;
}

function MessageBlock({ m, n, onCopied }: { m: Message; n: number; onCopied: () => void }) {
  return (
    <section aria-labelledby={`send-${m.key}`} className="send-message">
      <span className="send-num">{String(n).padStart(2, "0")}</span>
      <div className="send-message-body">
        <h2 id={`send-${m.key}`} className="send-title">
          {m.title}
        </h2>
        <p className="send-to">{m.to}</p>
        <p className="debrief-small debrief-ink2">{m.why}</p>
        <CopyBlock label="Message" text={m.text} copyLabel="Copy message" onCopied={onCopied} className="send-copy" />
      </div>
    </section>
  );
}

function Calendar({ d, id }: { d: Debrief; id: number }) {
  const [downloaded, setDownloaded] = useState(false);
  const ics = calendarFile(d, id, window.location.href, new Date(), { from: "follow-up-edition", page: "Follow-ups" });
  return (
    <section aria-labelledby="send-cal" className="debrief-box">
      <h2 id="send-cal" className="debrief-kicker">
        Next editions
      </h2>
      <ul className="debrief-dates">
        {nextEditions(d)
          .filter((e) => e.key in EDITION_LABELS)
          .map((e) => (
            <li key={e.key}>
              <b>{shortDay(e.date)}</b>
              <span className="debrief-ink2">{EDITION_LABELS[e.key]}</span>
            </li>
          ))}
      </ul>
      <p className="debrief-small debrief-ink2">{ONE_FILE}</p>
      <span className="debrief-actions">
        <a
          className="ae-btn ae-btn-secondary"
          href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`}
          download="next-editions.ics"
          onClick={() => setDownloaded(true)}
        >
          {downloaded ? "✓ Downloaded" : "Download .ics"}
        </a>
      </span>
    </section>
  );
}

function Done({ d, id, onDone }: { d: Debrief; id: number; onDone: (d: Debrief) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sent = d.follow_ups.sent_at;
  if (sent) {
    return (
      <p className="send-sent">
        <strong>✓ Sent {shortDay(localDay(sent))}</strong>{" "}
        <a href={`/pre-mortems/${id}/`} className="site-link">
          Back to your home
        </a>
      </p>
    );
  }
  async function done() {
    setBusy(true);
    setError(null);
    try {
      await primeCsrf();
      onDone(await markFollowUpsSent(id));
      goTo(`/pre-mortems/${id}/`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <>
      <Button variant="primary" arrow onClick={done} disabled={busy}>
        Done
      </Button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  );
}

function SendPage({ d, id, today }: { d: Debrief; id: number; today: string }) {
  const [copied, setCopied] = useState<ReadonlySet<string>>(new Set());
  const [debrief, setDebrief] = useState(d);
  const list = messages(debrief, today);
  const due = d.dates.follow_ups;
  return (
    <main className="debrief send">
      <StepTrack steps={ownerSteps(SEND_STEP)} />
      <div className="story-intro">
        <Kicker tone="accent">{`Send follow-ups · CTA 5 · by ${weekdayShort(due)}`}</Kicker>
        <h1 className="story-title">Close the loop while the room remembers.</h1>
        <p className="story-standfirst">{NOTHING_SENT}</p>
      </div>
      <p className="send-count" aria-live="polite">
        {copied.size} of {list.length} copied
      </p>
      {list.map((m, i) => (
        <MessageBlock key={m.key} m={m} n={i + 1} onCopied={() => setCopied((had) => new Set(had).add(m.key))} />
      ))}
      {list.length < 3 && <p className="debrief-small">{NOTHING_TO_HAND_OFF}</p>}
      <Calendar d={d} id={id} />
      <Done d={debrief} id={id} onDone={setDebrief} />
      <p className="debrief-small debrief-foot">{footNote(shortDay(due))}</p>
    </main>
  );
}

type Loaded =
  | { state: "loading" }
  | { state: "refused"; owner: Owner; message: string }
  | { state: "ready"; owner: Owner; debrief: Debrief };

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

/** Step 10, the day after press day: three messages to copy, the next editions' calendar file,
 * and Done to record that the follow-ups went out. */
export function FollowUps({ id }: { id: number }) {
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
          · Next editions · Step 10 of 11
        </OwnerBar>
      )}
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
      {loaded.state === "ready" && (
        <SendPage d={loaded.debrief} id={id} today={localDay(new Date().toISOString())} />
      )}
    </div>
  );
}
