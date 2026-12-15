import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import type { Debrief } from "./debriefApi";
import { DEBRIEF, debriefRoutes, sent, stubApi, visit } from "./testApi";

const SAVE = "/api/pre-mortems/42/go-no-go/";
const FOLLOWED_UP: Debrief = {
  ...DEBRIEF,
  check_ins: {
    ...DEBRIEF.check_ins,
    follow_up: { saved_at: "2026-12-17T15:00:00+00:00", fixes: { "7": "under_way", "8": "not_started" } },
  },
};
const SAVED: Debrief = {
  ...FOLLOWED_UP,
  check_ins: {
    ...FOLLOWED_UP.check_ins,
    gonogo: {
      saved_at: "2027-01-01T15:00:00+00:00",
      call: "go",
      note: "Pilot data now reviewed weekly by finance",
      signs: { "7": "yes", "8": "no", "9": "partly", "10": "early", "11": "no" },
      fixes: { "7": "done", "8": "done" },
    },
  },
};

function renderPage(debrief: Debrief = FOLLOWED_UP, saved: Debrief = SAVED) {
  visit("/pre-mortems/42/go-no-go/");
  const calls = stubApi(debriefRoutes(debrief, { [`PUT ${SAVE}`]: () => Response.json(saved) }));
  return { ...render(<App />), user: userEvent.setup(), calls };
}

const signs = () => within(screen.getByRole("region", { name: "Signs to watch" }));
const correction = () => within(screen.getByRole("region", { name: "The correction · what goes in on Jan 15" }));
const decision = () => within(screen.getByRole("complementary", { name: "Decision" }));
const message = () =>
  within(screen.getByRole("region", { name: "Tell the room" })).getByText(
    (_, el) => el?.classList.contains("ae-copy-text") ?? false,
  ).textContent;

test("shows the design's copy with every sign, the fixes as the follow-up left them, and the calls", async () => {
  renderPage();
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Two weeks to Jan 15. Still go?");
  expect(within(screen.getByRole("banner")).getByText("· Next editions · 2 of 3")).toBeInTheDocument();
  const dates = within(screen.getByRole("list", { name: "Next editions" })).getAllByRole("listitem");
  expect(dates.map((d) => d.textContent)).toEqual([
    "✓ Dec 17 · follow-up edition",
    "Jan 1 · go/no-go",
    "Apr 1 · edition day",
  ]);
  expect(dates[1]).toHaveAttribute("aria-current", "step");
  expect(screen.getByText("Go/no-go · two weeks before you commit")).toBeInTheDocument();
  expect(
    screen.getByText("Check the signs you can see now, mark which fixes go in, make the call, then tell the room."),
  ).toBeInTheDocument();

  // Every sign, the watch list's included, each with the four answers and "too early" to start.
  const shown: [string, string][] = [
    ["1 · Date held over pilot evidence", "Pilot slips"],
    ["3 · Sales and pricing out of sync", "Lost deals"],
    ["5 · No rollback", "Outage"],
  ];
  for (const [from, sign] of shown) {
    expect(signs().getByText(from)).toBeInTheDocument();
    const group = signs().getByRole("radiogroup", { name: `Did this happen: ${sign}` });
    expect(within(group).getAllByRole("radio").map((r) => r.textContent)).toEqual([
      "Happened",
      "Partly",
      "Not seen",
      "Too early to tell · edition day",
    ]);
    expect(within(group).getByRole("radio", { name: "Too early to tell · edition day" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  }
  expect(signs().getAllByRole("radiogroup")).toHaveLength(5);

  expect(correction().getByText("Dec 17: Under way")).toBeInTheDocument();
  expect(correction().getByText("Dec 17: Not started")).toBeInTheDocument();
  expect(correction().getByText("· You")).toBeInTheDocument();
  expect(correction().getByText("· Marcus")).toBeInTheDocument();
  expect(correction().getByRole("button", { name: "Status of Date held over pilot evidence: Under way" })).toBeInTheDocument();
  expect(correction().queryByText("Sales and pricing out of sync")).not.toBeInTheDocument();
  expect(
    correction().getByText("Tap a status to change it. Fixes marked Done go into the message as in place."),
  ).toBeInTheDocument();
  expect(correction().getByRole("textbox", { name: "Anything else that changed because of the pre-mortem?" })).toHaveAttribute(
    "placeholder",
    "Optional",
  );

  expect(decision().getByRole("heading", { name: "Your call for Jan 15" })).toBeInTheDocument();
  expect(decision().getAllByRole("radio").map((r) => r.textContent)).toEqual([
    "Proceed as modifiedCommit Jan 15 with the fixes in place",
    "Modify furtherChange the plan again before committing",
    "PauseMove the date; the plan needs another look",
  ]);
  expect(decision().getByRole("button", { name: "Save go/no-go" })).toBeDisabled();
  expect(decision().getByText("Pick a call to save.")).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Tell the room" })).not.toBeInTheDocument();
});

test("before the follow-up edition is saved, each fix says so", async () => {
  renderPage(DEBRIEF);
  await screen.findByRole("heading", { level: 1 });
  expect(correction().getAllByText("Dec 17: not saved")).toHaveLength(2);
  expect(screen.getByText("Dec 17 · follow-up edition")).toBeInTheDocument();
});

test("the Note weighs the signs that showed up and the fixes not done", async () => {
  const { user } = renderPage();
  await screen.findByRole("heading", { level: 1 });
  expect(decision().getByText(/2 fixes aren’t done\. Worth weighing before you pick\.$/)).toBeInTheDocument();
  await user.click(signs().getAllByRole("radio", { name: "Happened" })[0]!);
  await user.click(correction().getByRole("button", { name: /^Status of Date held/ }));
  expect(
    decision().getByText(/1 sign to watch has shown up and 1 fix isn’t done\. Worth weighing before you pick\.$/),
  ).toBeInTheDocument();
  await user.click(signs().getAllByRole("radio", { name: "Not seen" })[0]!);
  await user.click(correction().getByRole("button", { name: /^Status of Customers/ }));
  await user.click(correction().getByRole("button", { name: /^Status of Customers/ }));
  expect(decision().queryByText(/Worth weighing/)).not.toBeInTheDocument();
});

test("a call builds the message from the fixes marked Done and the note, and saving sends it all", async () => {
  const { user, calls } = renderPage();
  await screen.findByRole("heading", { level: 1 });
  // Under way → Done.
  await user.click(correction().getByRole("button", { name: /^Status of Date held/ }));
  expect(correction().getByRole("button", { name: /^Status of Date held/ })).toHaveTextContent("Done");
  await user.click(signs().getAllByRole("radio", { name: "Partly" })[0]!);
  await user.type(
    correction().getByRole("textbox", { name: "Anything else that changed because of the pre-mortem?" }),
    "Pilot data now reviewed weekly by finance.",
  );
  await user.click(decision().getByRole("radio", { name: /^Proceed as modified/ }));
  expect(message()).toBe(
    [
      "We’re going ahead with the usage-based pricing launch on Jan 15, as modified. Because of what you raised in December’s pre-mortem, it goes out with:",
      "• Check on Dec 15",
      "• Invoice preview (still in progress)",
      "Also: Pilot data now reviewed weekly by finance.",
      "Thank you. We’ll look back on Apr 1.",
    ].join("\n"),
  );
  expect(screen.getByText(/Credits the pieces, not individuals\.$/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Copy message" })).toBeInTheDocument();
  expect(decision().queryByText("Pick a call to save.")).not.toBeInTheDocument();

  await user.click(decision().getByRole("button", { name: "Save go/no-go" }));
  expect(sent(calls, SAVE)).toEqual([
    {
      signs: { "7": "partly", "8": "early", "9": "early", "10": "early", "11": "early" },
      fixes: { "7": "done", "8": "not_started" },
      call: "go",
      note: "Pilot data now reviewed weekly by finance.",
    },
  ]);
  expect(await screen.findByText("Saved privately to your record. Next: Apr 1, edition day.")).toBeInTheDocument();
});

test("modify and pause lead the message their own way, with none in place yet", async () => {
  const { user } = renderPage();
  await screen.findByRole("heading", { level: 1 });
  await user.click(decision().getByRole("radio", { name: /^Modify further/ }));
  expect(message()).toBe(
    [
      "We’re changing the plan again before Jan 15. What you raised in December’s pre-mortem is why. In place so far:",
      "• None yet",
      "• Check on Dec 15 (still in progress)",
      "• Invoice preview (still in progress)",
      "Thank you. We’ll look back on Apr 1.",
    ].join("\n"),
  );
  await user.click(decision().getByRole("radio", { name: /^Pause/ }));
  expect(message()?.split("\n")[0]).toBe(
    "We’re moving the Jan 15 date. Signs from December’s pre-mortem showed up, and the plan needs another look. Done so far:",
  );
});

test("a saved go/no-go opens as it was saved, and the message never names who raised an item", async () => {
  renderPage(SAVED);
  await screen.findByRole("heading", { level: 1 });
  expect(screen.getByText("Saved privately to your record. Next: Apr 1, edition day.")).toBeInTheDocument();
  expect(screen.getByText("✓ Jan 1 · go/no-go")).toBeInTheDocument();
  expect(decision().getByRole("radio", { name: /^Proceed as modified/ })).toHaveAttribute("aria-checked", "true");
  expect(signs().getByRole("radiogroup", { name: "Did this happen: Lost deals" })).toHaveTextContent("Partly");
  expect(
    within(signs().getByRole("radiogroup", { name: "Did this happen: Lost deals" })).getByRole("radio", { name: "Partly" }),
  ).toHaveAttribute("aria-checked", "true");
  expect(correction().getByRole("button", { name: /^Status of Customers/ })).toHaveTextContent("Done");
  expect(message()).toContain("• Invoice preview\n");
  expect(message()).not.toContain("Sam");
});
