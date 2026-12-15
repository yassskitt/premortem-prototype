import type { CheckInsProgress, FollowUps, PreMortem } from "./api";
import { callLabel, dueCheckIn, followUpEditionPage, goNoGoPage } from "./checkIns";
import { closedOn, editionDayPage } from "./editionDayModel";
import { firstWord } from "./roleChecks";
import { localDay, shortDay } from "./storyDraft";
import { StepRow } from "./StepRow";
import { Button, Chip, Kicker, OWNER_STEPS, ownerSteps, StepTrack } from "./ui";

/** Press day in the owner's journey, 0-based, as the StepTrack counts it. */
export const PRESS_DAY_STEP = 8;
/** Sending follow-ups, the step after press day prints. */
export const SEND_STEP = 9;

export const TODAY_TITLE = "Today you're one of the contributors.";
export const runsPressDay = (facilitator: string) =>
  `${facilitator} runs press day. You join on your phone with the same code as everyone else, write your own pieces, and go last.`;
export const WHAT_CHANGES = "What changes for you today";
const changes = (facilitator: string) => [
  ["Join from your phone", `The code appears on the shared screen when ${facilitator} opens the room.`],
  ["Your laptop goes quiet", "You can't see the facilitator's console or anyone's progress during press day."],
  [
    "Your answers are private too",
    "Your confidence and “Said everything?” answers count in the room totals like anyone's. Nobody sees yours.",
  ],
];
export const pledgeAgreed = (day: string) => `Your pledge, agreed ${day}`;
export const PLEDGE = "I'll go last. I won't rebut until the round ends.";
export const pledgeCaption = (facilitator: string) =>
  `Your contributors saw this on their phones before press day. ${facilitator} will hold you to it, kindly.`;
export const AFTER_PRESS_DAY = "After press day";
export const debriefOpens = (facilitator: string) =>
  `Your private debrief opens here as soon as ${facilitator} closes press day.`;
export const DEBRIEF_LOCKED = "Debrief · locked until close";
export const SEND_NEXT = "Next · CTA 5 · Send follow-ups";
export const followUpEditionNext = (day: string) => `Next · Follow-up edition · ${day}`;
export const goNoGoNext = (day: string) => `Next · Go/no-go · ${day}`;
export const editionDayNext = (day: string) => `Next · Edition day · ${day}`;
export const K1 = "Follow-ups not sent yet";

export const debriefPage = (id: number) => `/pre-mortems/${id}/debrief/`;
export const followUpsPage = (id: number) => `/pre-mortems/${id}/follow-ups/`;

/** "10:00 AM" from "10:00". */
export function startTime(start: string): string {
  const [h, m] = start.split(":").map(Number) as [number, number];
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** What the owner's site bar says on press day: "Press day · today 10:00 AM" until it prints. */
export function pressDayBar(preMortem: PreMortem): string {
  const start = preMortem.progress.schedule?.start;
  if (preMortem.press_day?.printed || !start) return "· Press day";
  return `· Press day · today ${startTime(start)}`;
}

/** The facilitator's first name: a press day opens only from an accepted invite, so the roles
 * are saved. */
function facilitatorFirst(preMortem: PreMortem): string {
  return firstWord(preMortem.progress.roles?.facilitator ?? "");
}

function WhereThisPlanIs({ step }: { step: number }) {
  return <StepTrack steps={ownerSteps(step)} label="Where this plan is" />;
}

/** What comes next once the follow-ups are sent: the earlier check-in not yet saved, then
 * edition day. */
function checkInNext(c: CheckInsProgress): string {
  if (c.closed_at) return closedOn(localDay(c.closed_at));
  const due = dueCheckIn(c);
  if (due === "follow-up-edition") return followUpEditionNext(shortDay(c.follow_up_edition));
  if (due === "go-no-go") return goNoGoNext(shortDay(c.go_no_go));
  return editionDayNext(shortDay(c.edition_day));
}

function CheckInRows({ id, checkIns: c, sent }: { id: number; checkIns: CheckInsProgress; sent: boolean }) {
  const due = sent ? dueCheckIn(c) : null;
  const followUpSaved = c.follow_up_saved_at;
  return (
    <>
      <StepRow
        n="11"
        name={
          <a href={followUpEditionPage(id)} className="site-link">
            Follow-up edition
          </a>
        }
        detail={followUpSaved ? `Saved ${shortDay(localDay(followUpSaved))}` : `Due ${shortDay(c.follow_up_edition)}`}
      >
        {followUpSaved ? <Chip level="clear" /> : due === "follow-up-edition" && <Chip className="home-chip-next">Next</Chip>}
      </StepRow>
      <StepRow
        n="11"
        name={
          <a href={goNoGoPage(id)} className="site-link">
            Go/no-go
          </a>
        }
        detail={c.gonogo_call ? callLabel(c.gonogo_call) : `Due ${shortDay(c.go_no_go)}`}
      >
        {c.gonogo_saved_at ? (
          <Chip level="clear" />
        ) : (
          <>
            {c.gonogo_late && <Chip level="note">Late</Chip>}
            {due === "go-no-go" && <Chip className="home-chip-next">Next</Chip>}
          </>
        )}
      </StepRow>
      <StepRow
        n="11"
        name={
          <a href={editionDayPage(id)} className="site-link">
            Edition day
          </a>
        }
        detail={c.closed_at ? closedOn(localDay(c.closed_at)) : `Due ${shortDay(c.edition_day)}`}
      >
        {c.closed_at ? (
          <Chip level="clear" />
        ) : (
          sent && due === null && <Chip className="home-chip-next">Next</Chip>
        )}
      </StepRow>
    </>
  );
}

/** The home once press day has printed: follow-ups come next, with the debrief; once they are
 * sent, the check-in due first. K1 shows while the follow-ups are overdue. */
function AfterPrint({
  preMortem,
  followUps,
  checkIns,
}: {
  preMortem: PreMortem;
  followUps: FollowUps;
  checkIns: CheckInsProgress;
}) {
  const sent = followUps.sent_at;
  return (
    <div className="home-main owner-today">
      <div className="story-intro">
        <h1 className="story-title">{preMortem.name}</h1>
      </div>
      <WhereThisPlanIs step={checkIns.closed_at ? OWNER_STEPS.length : sent ? SEND_STEP + 1 : SEND_STEP} />
      <section aria-label="Next" className="home-next">
        <div className="home-next-text">
          <Kicker tone="accent">{sent || checkIns.closed_at ? checkInNext(checkIns) : SEND_NEXT}</Kicker>
        </div>
        <span className="owner-today-next">
          <Button variant="secondary" href={debriefPage(preMortem.id)}>
            Your debrief
          </Button>
          {!sent && !checkIns.closed_at && (
            <Button variant="primary" arrow href={followUpsPage(preMortem.id)}>
              Send follow-ups
            </Button>
          )}
        </span>
      </section>
      {followUps.late && !checkIns.closed_at && (
        <p className="home-k1">
          <Chip level="note" /> <strong>K1</strong> {K1}
        </p>
      )}
      <section aria-label="After press day" className="home-box">
        <ul className="home-steps">
          <StepRow n="10" name="Send follow-ups" detail={sent ? `Sent ${shortDay(localDay(sent))}` : "Not sent"}>
            {sent ? <Chip level="clear" /> : <Chip className="home-chip-next">Next</Chip>}
          </StepRow>
          <CheckInRows id={preMortem.id} checkIns={checkIns} sent={sent !== null} />
        </ul>
      </section>
    </div>
  );
}

/** The owner's home from the moment the press day is opened: their laptop goes quiet, and says
 * what press day asks of them; once printed, follow-ups come next, with their debrief. It shows
 * nothing of the press day's progress, which the owner's API doesn't carry. */
export function OwnerPressDay({ preMortem }: { preMortem: PreMortem }) {
  const facilitator = facilitatorFirst(preMortem);
  if (preMortem.press_day?.printed) {
    const { follow_ups, check_ins } = preMortem.press_day;
    return <AfterPrint preMortem={preMortem} followUps={follow_ups} checkIns={check_ins} />;
  }
  const agreed = preMortem.pledged_at;
  return (
    <div className="home-main owner-today">
      <div className="story-intro">
        <Kicker tone="ink">{preMortem.name}</Kicker>
        <h1 className="story-title">{TODAY_TITLE}</h1>
        <p className="story-standfirst">{runsPressDay(facilitator)}</p>
      </div>
      <WhereThisPlanIs step={PRESS_DAY_STEP} />
      <section aria-labelledby="owner-today-how" className="home-box">
        <h2 id="owner-today-how" className="home-box-title">
          {WHAT_CHANGES}
        </h2>
        <ol className="owner-today-changes">
          {changes(facilitator).map(([title, detail], i) => (
            <li key={title}>
              <span className="home-step-num">{i + 1}</span>
              <span className="owner-today-change">{title}</span>
              <span className="story-small">{detail}</span>
            </li>
          ))}
        </ol>
      </section>
      <div className="home-columns">
        <section aria-labelledby="owner-today-pledge" className="home-box">
          <h2 id="owner-today-pledge" className="home-box-title">
            {agreed ? pledgeAgreed(shortDay(localDay(agreed))) : "Your pledge"}
          </h2>
          <p className="owner-today-pledge">{PLEDGE}</p>
          <p className="story-small">{pledgeCaption(facilitator)}</p>
        </section>
        <section aria-label={AFTER_PRESS_DAY} className="home-box owner-today-after">
          <p>
            <strong>{AFTER_PRESS_DAY}</strong> <span className="story-small">{debriefOpens(facilitator)}</span>
          </p>
          <span className="owner-today-locked">{DEBRIEF_LOCKED}</span>
        </section>
      </div>
    </div>
  );
}
