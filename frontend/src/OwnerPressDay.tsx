import type { FollowUps, PreMortem } from "./api";
import { firstWord } from "./roleChecks";
import { localDay, shortDay } from "./storyDraft";
import { StepRow } from "./StepRow";
import { Button, Chip, Kicker, ownerSteps, StepTrack } from "./ui";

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

/** The home once press day has printed: follow-ups come next, with the debrief; once they are
 * sent, the follow-up edition. K1 shows while they are overdue. */
function AfterPrint({ preMortem, followUps }: { preMortem: PreMortem; followUps: FollowUps }) {
  const sent = followUps.sent_at;
  return (
    <div className="home-main owner-today">
      <div className="story-intro">
        <h1 className="story-title">{preMortem.name}</h1>
      </div>
      <WhereThisPlanIs step={sent ? SEND_STEP + 1 : SEND_STEP} />
      <section aria-label="Next" className="home-next">
        <div className="home-next-text">
          <Kicker tone="accent">{sent ? followUpEditionNext(shortDay(followUps.follow_up_edition)) : SEND_NEXT}</Kicker>
        </div>
        <span className="owner-today-next">
          <Button variant="secondary" href={debriefPage(preMortem.id)}>
            Your debrief
          </Button>
          {!sent && (
            <Button variant="primary" arrow href={followUpsPage(preMortem.id)}>
              Send follow-ups
            </Button>
          )}
        </span>
      </section>
      {followUps.late && (
        <p className="home-k1">
          <Chip level="note" /> <strong>K1</strong> {K1}
        </p>
      )}
      <section aria-label="After press day" className="home-box">
        <ul className="home-steps">
          <StepRow n="10" name="Send follow-ups" detail={sent ? `Sent ${shortDay(localDay(sent))}` : "Not sent"}>
            {sent ? <Chip level="clear" /> : <Chip className="home-chip-next">Next</Chip>}
          </StepRow>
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
    return <AfterPrint preMortem={preMortem} followUps={preMortem.press_day.follow_ups} />;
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
