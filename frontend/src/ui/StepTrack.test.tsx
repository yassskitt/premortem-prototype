import { render, screen, within } from "@testing-library/react";

import { ownerSteps, StepTrack } from "./StepTrack";

test("the owner's track ticks the steps before the current one and marks the current one", () => {
  render(<StepTrack steps={ownerSteps(1)} />);
  const items = within(
    screen.getByRole("navigation", { name: "Your journey" }),
  ).getAllByRole("listitem");
  expect(items.map((li) => li.textContent)).toEqual([
    "✓Pitch",
    "02Decision",
    "03Account",
    "04Room",
    "05Roles",
    "06Facilitator",
    "07Schedule",
    "08Proofs",
    "09Press day",
    "10Send",
    "11Next editions",
  ]);
  expect(items[0]).toHaveClass("ae-step-done");
  expect(items[1]).toHaveClass("ae-step-now");
  expect(items[1]).toHaveAttribute("aria-current", "step");
  expect(items[2]).toHaveClass("ae-step-later");
  expect(items.filter((li) => li.hasAttribute("aria-current"))).toHaveLength(1);
});
