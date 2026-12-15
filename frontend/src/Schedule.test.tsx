import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { goTo } from "./navigate";
import { sent, stubApi, visit } from "./testApi";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));

const PRICING = {
  id: 42,
  name: "Usage-based pricing launch",
  decision: "Move all new and renewing accounts to usage-based pricing on Jan 15, 2027",
  success: "Usage-based pricing live.",
  commitment_date: "2027-01-15",
  edition_date: "2027-04-01",
  status: "approved",
  committed_reason: "",
  pledged_at: "2026-10-16T15:00:00+00:00",
  created_at: "2026-10-16T09:00:00+00:00",
  progress: { room: null, roles: null, invite: null, schedule: null },
  press_day: null as { printed: boolean } | null,
};
const KITT = { name: "Kitt Morgan", confirmed_at: "2026-10-16T10:00:00+00:00", practice: "done" };
const OPEN = {
  facilitator: KITT,
  date: null,
  start: null,
  minutes: null,
  gap_reason: "",
  length_reason: "",
  n: 6,
  budget_minutes: 55,
};
const URL = "/api/pre-mortems/42/schedule/";

beforeEach(() => {
  vi.mocked(goTo).mockClear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 16, 12));
});

function renderSchedule(
  schedule: object = OPEN,
  put: (body: unknown) => Response = () => Response.json(OPEN),
  preMortem: object = PRICING,
) {
  visit("/pre-mortems/42/schedule/");
  const calls = stubApi({
    "GET /api/auth/me/": () => Response.json({ username: "dana@example.com", name: "Dana Ortiz", facilitator: false }),
    "GET /api/pre-mortems/42/": () => Response.json({ pre_mortem: preMortem }),
    [`GET ${URL}`]: () => Response.json(schedule),
    [`PUT ${URL}`]: put,
    "GET /api/csrf/": () => Response.json({ ok: true }),
  });
  return { ...render(<App />), user: userEvent.setup(), calls };
}

const lock = () => screen.getByRole("button", { name: /Lock press day/ });
const checks = () => within(screen.getByRole("complementary", { name: "Before we go to print" }));
const date = () => screen.getByLabelText("Date");

test("shows the design's copy, with the facilitator confirmed and the budget", async () => {
  renderSchedule();
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("When is press day?");
  expect(screen.getByText("· The contributors · Step 7 of 11")).toBeInTheDocument();
  expect(screen.getByText("Schedule · CTA 3")).toBeInTheDocument();
  expect(screen.getByText("Agree a time with Kitt, then lock it here. Leave at least two weeks before Jan 15.")).toBeInTheDocument();
  expect(screen.getByText("✓ confirmed, practice done")).toBeInTheDocument();
  expect(screen.getByText("55 min for 6 people.")).toBeInTheDocument();
  expect(screen.getByText(Intl.DateTimeFormat().resolvedOptions().timeZone)).toBeInTheDocument();
  expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual([
    "45 minTight",
    "60 minRecommended",
    "75 minRoom for top 5",
    "90 minRoom to breathe",
  ]);
  expect(screen.getByText("Nothing is sent. The join code appears on the shared screen on the day.")).toBeInTheDocument();
  expect(screen.getByText("Then · next editions")).toBeInTheDocument();
  expect(lock()).toBeDisabled();
  expect(screen.getByText("Resolve the checks above to lock it.")).toBeInTheDocument();
  const current = within(screen.getByRole("navigation", { name: "Your journey" })).getByRole("listitem", { current: "step" });
  expect(current).toHaveTextContent("Schedule");
});

test("a date two weeks out locks press day and goes home", async () => {
  const { user, calls } = renderSchedule(OPEN, (body) => Response.json({ ...OPEN, ...(body as object) }));
  await screen.findByRole("heading", { level: 1 });
  await user.type(date(), "2026-12-03");
  expect(screen.getByText("43 days before you commit · 48 days from today")).toBeInTheDocument();
  expect(lock()).toBeEnabled();
  expect(screen.getByText("Locks the date for you and Kitt. You can move it later.")).toBeInTheDocument();
  expect(screen.getByText(/follow-ups by Dec 4, a follow-up edition on Dec 17, go\/no-go on Jan 1, and edition day on Apr 1/)).toBeInTheDocument();
  expect(screen.getByText(/Thu, Dec 3, 10:00–11:00am \(60 min\) · Kitt is facilitating/)).toBeInTheDocument();
  const ics = screen.getByRole("link", { name: "Download .ics" });
  expect(decodeURIComponent(ics.getAttribute("href") ?? "")).toContain("DTSTART:20261203T100000");
  await user.click(lock());
  expect(sent(calls, URL)).toEqual([
    { date: "2026-12-03", start: "10:00", minutes: 60, gap_reason: "", length_reason: "" },
  ]);
  expect(goTo).toHaveBeenCalledWith("/pre-mortems/42/");
});

test("S2 and S3 hold until acknowledged, and their reasons are sent", async () => {
  const { user, calls } = renderSchedule();
  await screen.findByRole("heading", { level: 1 });
  await user.type(date(), "2027-01-05");
  await user.click(screen.getByRole("radio", { name: /45 min/ }));
  expect(checks().getByText("Only 10 days before commitment")).toBeInTheDocument();
  expect(checks().getByText("45 min is short for 6 people")).toBeInTheDocument();
  expect(lock()).toBeDisabled();
  const ack = checks().getAllByRole("button", { name: "Acknowledge" });
  expect(ack[0]).toBeDisabled();
  await user.type(screen.getByLabelText("Reason for S2"), "ab");
  expect(ack[0]).toBeDisabled();
  await user.type(screen.getByLabelText("Reason for S2"), "c");
  await user.click(ack[0]!);
  await user.type(screen.getByLabelText("Reason for S3"), "Top 3 only");
  await user.click(checks().getByRole("button", { name: "Acknowledge" }));
  expect(checks().getByText("Your reason: abc")).toBeInTheDocument();
  await user.click(lock());
  expect(sent(calls, URL)).toEqual([
    { date: "2027-01-05", start: "10:00", minutes: 45, gap_reason: "abc", length_reason: "Top 3 only" },
  ]);
});

test("S1 needs a date before the commitment", async () => {
  const { user } = renderSchedule();
  await screen.findByRole("heading", { level: 1 });
  await user.type(date(), "2027-01-15");
  expect(checks().getByText("Press day is after you commit")).toBeInTheDocument();
  expect(screen.getByText("After your commitment date")).toBeInTheDocument();
  expect(lock()).toBeDisabled();
});

test("a refusal shows the API's message", async () => {
  const { user } = renderSchedule(OPEN, () => Response.json({ error: "The roles need fixing." }, { status: 400 }));
  await screen.findByRole("heading", { level: 1 });
  await user.type(date(), "2026-12-03");
  await user.click(lock());
  expect(await screen.findByRole("alert")).toHaveTextContent("The roles need fixing.");
  expect(goTo).not.toHaveBeenCalled();
});

test("practice skipped shows F2 as a Note", async () => {
  renderSchedule({ ...OPEN, facilitator: { ...KITT, practice: "skipped" } });
  expect(await screen.findByText("✓ confirmed, practice skipped")).toBeInTheDocument();
  expect(checks().getByText("Facilitator skipped practice").closest(".ae-check")).toHaveClass("ae-check-note");
});

test("before the facilitator confirms, the gate stays shut and says why", async () => {
  const { user } = renderSchedule({ ...OPEN, facilitator: { ...KITT, confirmed_at: null } });
  await screen.findByRole("heading", { level: 1 });
  await user.type(date(), "2026-12-03");
  expect(lock()).toBeDisabled();
  expect(screen.getByText("Scheduling opens once Kitt Morgan accepts and confirms the story.")).toBeInTheDocument();
});

test("a locked press day loads with its date, length and reasons", async () => {
  renderSchedule({ ...OPEN, date: "2027-01-05", start: "14:30", minutes: 45, gap_reason: "Board moved", length_reason: "Top 3" });
  await screen.findByRole("heading", { level: 1 });
  expect(date()).toHaveValue("2027-01-05");
  expect(screen.getByLabelText("Start time")).toHaveValue("14:30");
  expect(screen.getByRole("radio", { name: /45 min/ })).toHaveAttribute("aria-checked", "true");
  expect(checks().getByText("Your reason: Board moved")).toBeInTheDocument();
  expect(lock()).toBeEnabled();
});

test("copy for the room puts the message on the clipboard", async () => {
  const { user } = renderSchedule();
  await screen.findByRole("heading", { level: 1 });
  await user.type(date(), "2026-12-03");
  await user.click(screen.getByRole("button", { name: "Copy for the room" }));
  expect(await navigator.clipboard.readText()).toMatch(/^Pre-mortem: usage-based pricing launch\n/);
  expect(screen.getByRole("button", { name: "✓ Copied" })).toBeInTheDocument();
});

test("once press day opens, the schedule is read-only", async () => {
  const saved = { ...OPEN, date: "2026-12-03", start: "10:00", minutes: 60 };
  const { calls } = renderSchedule(saved, undefined, { ...PRICING, press_day: { printed: false } });
  expect(await screen.findByRole("status")).toHaveTextContent("Press day has started; the story is locked.");
  const controls = screen.getByRole("group").querySelectorAll("input, select, textarea, button");
  expect(controls.length).toBeGreaterThan(1);
  for (const control of controls) expect(control).toBeDisabled();
  expect(lock()).toBeDisabled();
  expect(screen.queryByText(/You can move it later/)).not.toBeInTheDocument();
  expect(screen.getAllByText("Press day has started; the story is locked.")).toHaveLength(2);
  expect(calls.filter((c) => c.method === "PUT")).toEqual([]);
});
