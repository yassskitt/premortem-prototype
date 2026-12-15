import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import type { Debrief } from "./debriefApi";
import { goTo } from "./navigate";
import { DEBRIEF, debriefRoutes, sent, stubApi, visit } from "./testApi";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));

const SAVE = "/api/pre-mortems/42/follow-up-edition/";

beforeEach(() => vi.mocked(goTo).mockClear());

function renderPage(debrief: Debrief = DEBRIEF) {
  visit("/pre-mortems/42/follow-up-edition/");
  const calls = stubApi(debriefRoutes(debrief, { [`PUT ${SAVE}`]: () => Response.json(debrief) }));
  return { ...render(<App />), user: userEvent.setup(), calls };
}

const fix = (title: string) => within(screen.getByRole("region", { name: title }));
const status = (title: string) => within(fix(title).getByRole("radiogroup", { name: `Status of ${title}` }));

test("shows the design's copy, each fix with its owner, nudge and statuses, and the watch list", async () => {
  renderPage();
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Two weeks on. Are the fixes moving?");
  expect(within(screen.getByRole("banner")).getByText("· Next editions · 1 of 3")).toBeInTheDocument();
  const dates = within(screen.getByRole("list", { name: "Next editions" })).getAllByRole("listitem");
  expect(dates.map((d) => d.textContent)).toEqual([
    "Dec 17 · follow-up edition",
    "Jan 1 · go/no-go",
    "Apr 1 · edition day",
  ]);
  expect(dates[0]).toHaveAttribute("aria-current", "step");
  expect(screen.getByText("Follow-up edition · +14 days")).toBeInTheDocument();
  expect(screen.getByText("Mark where each of the two stands. About two minutes.")).toBeInTheDocument();

  expect(fix("Date held over pilot evidence").getByText("Owner: You")).toBeInTheDocument();
  expect(fix("Customers hit with bill shock").getByText("Owner: Marcus")).toBeInTheDocument();
  expect(
    fix("Customers hit with bill shock").getByText(
      "Hi Marcus, checking on the fix you own from the pre-mortem: invoice preview. Anything blocking it? Jan 1 is our go/no-go.",
    ),
  ).toBeInTheDocument();
  expect(fix("Customers hit with bill shock").getByRole("button", { name: "Copy nudge" })).toBeInTheDocument();
  expect(status("Customers hit with bill shock").getAllByRole("radio").map((r) => r.textContent)).toEqual([
    "Not started",
    "Under way",
    "Done",
  ]);
  // An accepted risk has no fix to check.
  expect(screen.queryByRole("region", { name: "Sales and pricing out of sync" })).not.toBeInTheDocument();
  expect(screen.getByText("The watch list (metering accuracy, no rollback) comes up on Jan 1.")).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Save" })).toHaveTextContent("0 done0 under way2 not startedSave this edition");
});

test("saving sends each fix's status and goes back home", async () => {
  const { user, calls } = renderPage();
  await screen.findByRole("heading", { level: 1 });
  await user.click(status("Customers hit with bill shock").getByRole("radio", { name: "Done" }));
  await user.click(status("Date held over pilot evidence").getByRole("radio", { name: "Under way" }));
  expect(fix("Customers hit with bill shock").getByText("✓ Done.")).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Save" })).toHaveTextContent("1 done1 under way0 not started");
  await user.click(screen.getByRole("button", { name: "Save this edition" }));
  expect(sent(calls, SAVE)).toEqual([{ fixes: { "7": "under_way", "8": "done" } }]);
  expect(goTo).toHaveBeenCalledWith("/pre-mortems/42/");
});

test("a saved edition opens with its statuses and ticks its date", async () => {
  renderPage({
    ...DEBRIEF,
    check_ins: {
      ...DEBRIEF.check_ins,
      follow_up: { saved_at: "2026-12-17T15:00:00+00:00", fixes: { "7": "done", "8": "under_way" } },
    },
  });
  await screen.findByRole("heading", { level: 1 });
  expect(status("Date held over pilot evidence").getByRole("radio", { name: "Done" })).toHaveAttribute("aria-checked", "true");
  expect(status("Customers hit with bill shock").getByRole("radio", { name: "Under way" })).toHaveAttribute("aria-checked", "true");
  expect(screen.getByText("✓ Dec 17 · follow-up edition")).toBeInTheDocument();
});

test("with every top item an accepted risk, there is nothing to mark and it saves empty", async () => {
  const items = DEBRIEF.items.map((i) => (i.watch ? i : { ...i, accepted: true }));
  const { user, calls } = renderPage({ ...DEBRIEF, items });
  await screen.findByRole("heading", { level: 1 });
  expect(screen.getByText("No fixes to check: every top item was an accepted risk.")).toBeInTheDocument();
  expect(screen.queryByText(/Mark where/)).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Save this edition" }));
  expect(sent(calls, SAVE)).toEqual([{ fixes: {} }]);
});

test("one fix reads as one", async () => {
  const items = DEBRIEF.items.map((i) => (i.id === 8 ? { ...i, accepted: true } : i));
  renderPage({ ...DEBRIEF, items });
  expect(await screen.findByText("Mark where the one fix stands. About two minutes.")).toBeInTheDocument();
});

test("a refused save says why and stays", async () => {
  const { user } = renderPage();
  stubApi(
    debriefRoutes(DEBRIEF, { [`PUT ${SAVE}`]: () => Response.json({ error: "not printed yet" }, { status: 409 }) }),
  );
  await screen.findByRole("heading", { level: 1 });
  await user.click(screen.getByRole("button", { name: "Save this edition" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("not printed yet");
  expect(goTo).not.toHaveBeenCalled();
});
