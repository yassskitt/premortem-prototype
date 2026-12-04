import { render, screen, within } from "@testing-library/react";

import { PhaseStrip } from "./PhaseStrip";
import { PhaseTimer } from "./PhaseTimer";

test("phases before the current one are done, the current one is the step, later ones wait", () => {
  render(
    <PhaseStrip
      phases={[
        { num: "01", label: "Prep · skipped", state: "skipped" },
        { num: "02", label: "Before we start", state: "done" },
        { num: "03", label: "The headline", state: "now" },
        { num: "04", label: "Off the record" },
      ]}
    />,
  );
  const [skipped, done, now, later] = within(screen.getByRole("list", { name: "Phases" })).getAllByRole("listitem");
  expect(skipped).toHaveClass("ae-phase-skipped");
  expect(done).toHaveTextContent("02✓ Before we start");
  expect(now).toHaveAttribute("aria-current", "step");
  expect(now).toHaveClass("ae-phase-now");
  expect(later).toHaveClass("ae-phase-later");
  expect(later).not.toHaveAttribute("aria-current");
});

test("the timer shows the time left as m:ss", () => {
  render(<PhaseTimer secondsLeft={125} size="lg" />);
  const timer = screen.getByRole("timer", { name: "Time left" });
  expect(timer).toHaveTextContent("2:05");
  expect(timer).toHaveClass("ae-timer", "ae-timer-lg");
});
