import { useState } from "react";

import { type GoNoGoCall, primeCsrf } from "./api";
import {
  CALLS,
  FIX_STATUSES,
  fixItems,
  fixLabel,
  fixOwner,
  SIGN_STATUSES,
  signText,
  tellTheRoom,
  warning,
} from "./checkIns";
import { CheckInDates } from "./CheckInDates";
import { type Debrief, type DebriefItem, type FixStatus, saveGoNoGo, type SignStatus } from "./debriefApi";
import { OwnerDebriefShell } from "./OwnerDebriefShell";
import { SEND_STEP } from "./OwnerPressDay";
import { shortDay } from "./storyDraft";
import { Button, Chip, Choices, CopyBlock, Field, Kicker, ownerSteps, StepTrack } from "./ui";

export const NOTE_MAX = 1000;
export const TELL_THE_ROOM_NOTE =
  "Built from your call, the fixes marked Done and your note. Credits the pieces, not individuals.";

function Sign({ item, status, onChange }: { item: DebriefItem; status: SignStatus; onChange: (s: SignStatus) => void }) {
  const text = signText(item);
  return (
    <div className="checkin-sign">
      <span className="checkin-fix-text">
        <span className="debrief-small debrief-ink2">
          {item.rank} · {item.title}
        </span>
        <span>{text}</span>
      </span>
      <Choices choices={SIGN_STATUSES} value={status} onChange={onChange} label={`Did this happen: ${text}`} />
    </div>
  );
}

const nextStatus = (s: FixStatus) =>
  FIX_STATUSES[(FIX_STATUSES.findIndex((f) => f.value === s) + 1) % FIX_STATUSES.length]!.value;

function Fix({ d, item, status, onChange }: { d: Debrief; item: DebriefItem; status: FixStatus; onChange: (s: FixStatus) => void }) {
  const owner = fixOwner(d, item);
  const was = d.check_ins.follow_up.fixes[item.id];
  return (
    <div className="checkin-sign">
      <span className="checkin-fix-text">
        <span>
          <strong>{item.title}</strong>
          {owner && <span className="debrief-ink2"> · {owner}</span>}
        </span>
        <span className="debrief-small debrief-ink2">
          {shortDay(d.dates.follow_up_edition)}: {was ? fixLabel(was) : "not saved"}
        </span>
      </span>
      <Button variant="secondary" onClick={() => onChange(nextStatus(status))} aria-label={`Status of ${item.title}: ${fixLabel(status)}`}>
        {fixLabel(status)}
      </Button>
    </div>
  );
}

function initial(d: Debrief) {
  const { follow_up, gonogo } = d.check_ins;
  return {
    signs: Object.fromEntries(d.items.map((i) => [i.id, gonogo.signs[i.id] ?? "early"])) as Record<string, SignStatus>,
    fixes: Object.fromEntries(
      fixItems(d).map((i) => [i.id, gonogo.fixes[i.id] ?? follow_up.fixes[i.id] ?? "not_started"]),
    ) as Record<string, FixStatus>,
  };
}

function GoNoGoPage({ d: loaded, id }: { d: Debrief; id: number }) {
  const [d, setDebrief] = useState(loaded);
  const [signs, setSigns] = useState(() => initial(loaded).signs);
  const [fixes, setFixes] = useState(() => initial(loaded).fixes);
  const [call, setCall] = useState<GoNoGoCall | undefined>(loaded.check_ins.gonogo.call ?? undefined);
  const [note, setNote] = useState(loaded.check_ins.gonogo.note);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const commit = shortDay(d.commitment_date);
  const warn = warning(Object.values(signs), Object.values(fixes));

  async function save() {
    if (!call) return;
    setBusy(true);
    setError(null);
    try {
      await primeCsrf();
      setDebrief(await saveGoNoGo(id, { signs, fixes, call, note }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="debrief checkin">
      <StepTrack steps={ownerSteps(SEND_STEP + 1)} />
      <div className="story-intro">
        <CheckInDates d={d} current="go-no-go" />
        <Kicker tone="accent">Go/no-go · two weeks before you commit</Kicker>
        <h1 className="story-title">
          Two weeks to {commit}. <span className="debrief-accent">Still go?</span>
        </h1>
        <p className="story-standfirst">
          Check the signs you can see now, mark which fixes go in, make the call, then tell the room.
        </p>
      </div>
      <div className="checkin-columns">
        <div className="checkin-main">
          <section aria-labelledby="gn-signs" className="debrief-box">
            <h2 id="gn-signs" className="debrief-kicker">
              Signs to watch
            </h2>
            {d.items.map((item) => (
              <Sign
                key={item.id}
                item={item}
                status={signs[item.id] ?? "early"}
                onChange={(s) => setSigns((had) => ({ ...had, [item.id]: s }))}
              />
            ))}
          </section>
          <section aria-labelledby="gn-fix" className="debrief-box">
            <h2 id="gn-fix" className="debrief-kicker">
              The correction · what goes in on {commit}
            </h2>
            {fixItems(d).map((item) => (
              <Fix
                key={item.id}
                d={d}
                item={item}
                status={fixes[item.id] ?? "not_started"}
                onChange={(s) => setFixes((had) => ({ ...had, [item.id]: s }))}
              />
            ))}
            <p className="debrief-small debrief-ink2">
              Tap a status to change it. Fixes marked Done go into the message as in place.
            </p>
            <Field
              label="Anything else that changed because of the pre-mortem?"
              placeholder="Optional"
              value={note}
              maxLength={NOTE_MAX}
              onChange={(e) => setNote(e.target.value)}
            />
          </section>
        </div>
        <aside aria-label="Decision" className="checkin-aside">
          <section aria-labelledby="gn-call" className="debrief-box">
            <h2 id="gn-call" className="debrief-kicker">
              Your call for {commit}
            </h2>
            {warn && (
              <p className="checkin-warn">
                <Chip level="note" /> {warn}
              </p>
            )}
            <Choices
              className="checkin-calls"
              choices={CALLS.map((c) => ({
                value: c.value,
                label: (
                  <>
                    <b>{c.label}</b>
                    <span className="debrief-small">{c.sub(commit)}</span>
                  </>
                ),
              }))}
              value={call}
              onChange={setCall}
              labelledBy="gn-call"
            />
            <span className="debrief-actions">
              <Button variant="primary" arrow onClick={save} disabled={!call || busy}>
                Save go/no-go
              </Button>
              {!call && <span className="debrief-small">Pick a call to save.</span>}
            </span>
            {d.check_ins.gonogo.saved_at && (
              <p className="debrief-small" role="status">
                Saved privately to your record. Next: {shortDay(d.dates.edition_day)}, edition day.
              </p>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
          </section>
          {call && (
            <section aria-labelledby="gn-tell" className="debrief-box">
              <h2 id="gn-tell" className="debrief-kicker">
                Tell the room
              </h2>
              <CopyBlock
                label="Message"
                text={tellTheRoom(d, call, fixes, note)}
                copyLabel="Copy message"
                note={TELL_THE_ROOM_NOTE}
                className="send-copy"
              />
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}

/** Two weeks before the commitment: the signs seen so far, the fixes going in, and the call,
 * with a message to tell the room. */
export function GoNoGo({ id }: { id: number }) {
  return (
    <OwnerDebriefShell id={id} bar="· Next editions · 2 of 3">
      {(d) => <GoNoGoPage d={d} id={id} />}
    </OwnerDebriefShell>
  );
}
