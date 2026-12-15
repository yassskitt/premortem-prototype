import { useState } from "react";

import { primeCsrf } from "./api";
import { FIX_STATUSES, fixItems, fixOwner, markWhere, nudge, watchListLine } from "./checkIns";
import { CheckInDates } from "./CheckInDates";
import { watchItems } from "./debriefModel";
import { type Debrief, type DebriefItem, type FixStatus, saveFollowUpEdition } from "./debriefApi";
import { goTo } from "./navigate";
import { OwnerDebriefShell } from "./OwnerDebriefShell";
import { SEND_STEP } from "./OwnerPressDay";
import { Button, Choices, CopyBlock, Kicker, ownerSteps, StepTrack } from "./ui";

export const NO_FIXES = "No fixes to check: every top item was an accepted risk.";

function Fix({
  d,
  item,
  status,
  onChange,
}: {
  d: Debrief;
  item: DebriefItem;
  status: FixStatus;
  onChange: (status: FixStatus) => void;
}) {
  const owner = fixOwner(d, item);
  return (
    <section aria-label={item.title} className="checkin-fix">
      <div className="checkin-fix-head">
        <span className="checkin-rank">{item.rank}</span>
        <span className="checkin-fix-text">
          <strong>{item.title}</strong>
          <span className="debrief-ink2">{item.fix}</span>
          {owner && <span className="debrief-small debrief-ink2">Owner: {owner}</span>}
        </span>
        <Choices choices={FIX_STATUSES} value={status} onChange={onChange} label={`Status of ${item.title}`} />
      </div>
      <CopyBlock label="Nudge" text={nudge(d, item)} copyLabel="Copy nudge" />
      {status === "done" && <span className="debrief-small">✓ Done.</span>}
    </section>
  );
}

function Tally({ statuses }: { statuses: FixStatus[] }) {
  const count = (s: FixStatus) => statuses.filter((v) => v === s).length;
  return (
    <span className="checkin-tally">
      <span>
        <b>{count("done")}</b> done
      </span>
      <span>
        <b>{count("under_way")}</b> under way
      </span>
      <span className={count("not_started") ? "debrief-accent" : undefined}>
        <b>{count("not_started")}</b> not started
      </span>
    </span>
  );
}

function FollowUpPage({ d, id }: { d: Debrief; id: number }) {
  const fixes = fixItems(d);
  const saved = d.check_ins.follow_up.fixes;
  const [statuses, setStatuses] = useState<Record<string, FixStatus>>(() =>
    Object.fromEntries(fixes.map((i) => [i.id, saved[i.id] ?? "not_started"])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const watch = watchItems(d);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await primeCsrf();
      await saveFollowUpEdition(id, statuses);
      goTo(`/pre-mortems/${id}/`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="debrief checkin">
      <StepTrack steps={ownerSteps(SEND_STEP + 1)} />
      <div className="story-intro">
        <CheckInDates d={d} current="follow-up-edition" />
        <Kicker tone="accent">Follow-up edition · +14 days</Kicker>
        <h1 className="story-title">
          Two weeks on. <span className="debrief-accent">Are the fixes moving?</span>
        </h1>
        {fixes.length > 0 && <p className="story-standfirst">{markWhere(fixes.length)}</p>}
      </div>
      {fixes.length === 0 && <p>{NO_FIXES}</p>}
      {fixes.map((item) => (
        <Fix
          key={item.id}
          d={d}
          item={item}
          status={statuses[item.id] ?? "not_started"}
          onChange={(s) => setStatuses((had) => ({ ...had, [item.id]: s }))}
        />
      ))}
      <section aria-label="Save" className="checkin-save">
        <Tally statuses={Object.values(statuses)} />
        <Button variant="primary" arrow onClick={save} disabled={busy}>
          Save this edition
        </Button>
      </section>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {watch.length > 0 && <p className="debrief-small debrief-ink2">{watchListLine(d, watch)}</p>}
    </main>
  );
}

/** Two weeks after press day: where each fix stands, with a nudge to copy for its owner. */
export function FollowUpEdition({ id }: { id: number }) {
  return (
    <OwnerDebriefShell id={id} bar="· Next editions · 1 of 3">
      {(d) => <FollowUpPage d={d} id={id} />}
    </OwnerDebriefShell>
  );
}
