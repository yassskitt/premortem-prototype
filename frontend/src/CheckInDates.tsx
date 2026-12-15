import type { Debrief } from "./debriefApi";
import { shortDay } from "./storyDraft";

type CheckIn = "follow-up-edition" | "go-no-go";

/** The three editions after the follow-ups, with the check-in on screen marked current and a
 * saved one ticked. */
export function CheckInDates({ d, current }: { d: Debrief; current: CheckIn }) {
  const dates: { key: CheckIn | "edition-day"; text: string; saved: boolean }[] = [
    {
      key: "follow-up-edition",
      text: `${shortDay(d.dates.follow_up_edition)} · follow-up edition`,
      saved: d.check_ins.follow_up.saved_at !== null,
    },
    { key: "go-no-go", text: `${shortDay(d.dates.go_no_go)} · go/no-go`, saved: d.check_ins.gonogo.saved_at !== null },
    { key: "edition-day", text: `${shortDay(d.dates.edition_day)} · edition day`, saved: false },
  ];
  return (
    <ol className="checkin-dates" aria-label="Next editions">
      {dates.map((e) => (
        <li key={e.key} aria-current={e.key === current ? "step" : undefined}>
          {e.saved ? `✓ ${e.text}` : e.text}
        </li>
      ))}
    </ol>
  );
}
