import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { calendarFile } from "./debrief";
import type { Debrief } from "./debriefApi";
import { goTo } from "./navigate";
import { stubApi, visit } from "./testApi";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));

const URL = "/api/pre-mortems/42/debrief/";

const DEBRIEF: Debrief = {
  decision_name: "Usage-based pricing launch",
  press_date: "2026-12-03",
  owner_name: "Dana Ortiz",
  call: "modify",
  items: [
    { id: 7, rank: 1, title: "Date held over pilot evidence", fix: "Check on Dec 15", accepted: false, sign: "Pilot slips", owner_name: "dana ortiz", watch: false, raised_by: [{ id: 3, name: "Sam" }] },
    { id: 8, rank: 2, title: "Customers hit with bill shock", fix: "Invoice preview", accepted: false, sign: "Tickets", owner_name: "Marcus", watch: false, raised_by: [] },
    { id: 9, rank: 3, title: "Sales and pricing out of sync", fix: "We accept it", accepted: true, sign: "Lost deals", owner_name: "Sam", watch: false, raised_by: [] },
    { id: 10, rank: 4, title: "Metering accuracy", fix: "", accepted: false, sign: "Drift", owner_name: "", watch: true, raised_by: [] },
    { id: 11, rank: 5, title: "No rollback", fix: "", accepted: false, sign: "Outage", owner_name: "", watch: true, raised_by: [] },
  ],
  totals: {
    confidence: { before: "71", after: "52", scale: 100, of: 5, shift: -19 },
    said_everything: { average: "3.8", yes: null, of: 5, asked: 5 },
  },
  off_the_record: 4,
  measures: { after_prompt: 6, new_voices: { raised: 5, of: 5 }, plan_changes: 2 },
  dates: { follow_ups: "2026-12-04", follow_up_edition: "2026-12-17", go_no_go: "2027-01-01", edition_day: "2027-04-01" },
};

const QUESTION =
  "Thanks for Thursday's pre-mortem. If there's anything you didn't get to say about the usage-based pricing launch, reply to me directly. Anything goes.";

beforeEach(() => vi.mocked(goTo).mockClear());

function renderDebrief(debrief: Debrief | Response = DEBRIEF) {
  visit("/pre-mortems/42/debrief/");
  stubApi({
    "GET /api/auth/me/": () => Response.json({ username: "dana@example.com", name: "Dana Ortiz", facilitator: false }),
    [`GET ${URL}`]: () => (debrief instanceof Response ? debrief : Response.json(debrief)),
  });
  return { ...render(<App />), user: userEvent.setup() };
}

const section = (name: string) => within(screen.getByRole("region", { name }));
const loaded = async (name: string) => within(await screen.findByRole("region", { name }));

function measureRows(): string[][] {
  const list = section("How freely the room disagreed").getByRole("list");
  return within(list)
    .getAllByRole("listitem")
    .map((row) => [...row.querySelectorAll("span")].filter((s) => s.children.length === 0).map((s) => s.textContent ?? ""));
}

test("shows the edition, the owner's call, the room and what they own", async () => {
  renderDebrief();
  expect(await screen.findByText("Plan revised before launch")).toBeInTheDocument();
  expect(screen.getByText("· Your debrief")).toBeInTheDocument();
  expect(screen.getByText("Only you can open this page")).toBeInTheDocument();
  expect(screen.getByText("The Advance Edition")).toBeInTheDocument();
  expect(screen.getByText("Corrected edition · Thursday, December 3, 2026 · for Dana only")).toBeInTheDocument();
  expect(screen.getByText("Usage-based pricing launch fails").closest("del")).not.toBeNull();
  expect(
    screen.getByText(
      "Dana, here's how the room went. The team saw totals at close; this adds a read on how freely they disagreed. It never names anyone. Copy what you want to share.",
    ),
  ).toBeInTheDocument();
  const stat = (label: string) => screen.getByText(label).nextElementSibling?.textContent;
  expect(stat("Your call")).toBe("Modify");
  expect(stat("Room confidence")).toBe("71 → 52");
  expect(stat("You own")).toBe("The lead");

  const correction = section("The correction · the lead and two more");
  const rows = correction.getAllByRole("listitem").map((li) => li.textContent);
  expect(rows).toEqual(["1 Date held over pilot evidenceYou", "2 Customers hit with bill shockMarcus", "3 Sales and pricing out of syncSam"]);
  expect(correction.getByText("Watching: Metering accuracy · No rollback.")).toBeInTheDocument();
  expect(
    screen.getByText("Unshared notes are deleted after the sharing round. Only the count is kept. Measures from fewer than 4 people are hidden."),
  ).toBeInTheDocument();
});

test("reads each measure the record holds, with its value, context, chip and reading", async () => {
  renderDebrief();
  await screen.findByText("How freely the room disagreed");
  expect(screen.getByText("Each measure compares something inside this one session. Totals only.")).toBeInTheDocument();
  expect(measureRows()).toEqual([
    ["Stayed off the record", "Note", "4 notes", "written privately, never shared · count only", "Some pieces didn’t make it into the room. Worth inviting them another way."],
    ["Confidence shift", "✓", "−19 pts", "room total, before → after", "The room took the headline seriously and came away less sure."],
    ["Prompt lift", "✓", "+6 reasons", "after “what did we do?”", "The prompt opened up reasons about the team’s own choices."],
    ["New pieces", "✓", "5 of 5", "raised something you hadn’t", "Everyone added something beyond your own view."],
    ["Decision movement", "✓", "Modify + 2 plan changes", "did the plan change?", "The fixes change the plan, not just monitor it."],
  ]);
  for (const cut of ["Anyone held back?", "Uncomfortable reasons in choosing the lead", "Permission lag", "Go first next time."]) {
    expect(screen.queryByText(cut)).not.toBeInTheDocument();
  }
});

test("with too few answers, room confidence says so and its measure is left out, as are counts not kept", async () => {
  renderDebrief({
    ...DEBRIEF,
    call: null,
    totals: { confidence: null, said_everything: null },
    measures: { after_prompt: null, new_voices: null, plan_changes: 0 },
  });
  await screen.findByText("How freely the room disagreed");
  expect(screen.getByText("Room confidence").nextElementSibling).toHaveTextContent("Too few answers to show");
  expect(screen.getByText("Your call").nextElementSibling).toHaveTextContent("No call");
  expect(measureRows().map((row) => row[0])).toEqual(["Stayed off the record", "Decision movement"]);
  expect(measureRows()[1]?.slice(1, 3)).toEqual(["Note", "No call + 0 plan changes"]);
});

test("invites what wasn't said with a question to copy, only when notes stayed off the record", async () => {
  const { user, unmount } = renderDebrief();
  const things = await loaded("Three things worth doing this week");
  expect(await things.findByText("Invite what wasn't said.")).toBeInTheDocument();
  expect(things.getByText("4 notes stayed off the record. Send contributors one optional question.")).toBeInTheDocument();
  expect(things.getByText(`“${QUESTION}”`)).toBeInTheDocument();
  expect(things.getByText("Say what changed your mind.")).toBeInTheDocument();
  await user.click(things.getByRole("button", { name: "Copy" }));
  expect(await navigator.clipboard.readText()).toBe(QUESTION);
  expect(things.getByRole("button", { name: "✓ Copied" })).toBeInTheDocument();
  unmount();

  renderDebrief({ ...DEBRIEF, off_the_record: 0 });
  const none = await loaded("Three things worth doing this week");
  expect(await none.findByText("Say what changed your mind.")).toBeInTheDocument();
  expect(none.queryByText("Invite what wasn't said.")).not.toBeInTheDocument();
  expect(none.queryByRole("button", { name: "Copy" })).not.toBeInTheDocument();
  expect(measureRows()[0]?.slice(1, 3)).toEqual(["✓", "0 notes"]);
});

test("lists the next editions with a calendar file and a link to copy", async () => {
  const { user } = renderDebrief();
  const next = await loaded("Next editions");
  expect(await next.findByText("No emails. Add these to your calendar; each links back here.")).toBeInTheDocument();
  expect(next.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "Dec 4Send follow-ups",
    "Dec 17Follow-up edition · fixes started?",
    "Jan 1Go/no-go",
    "Apr 1Edition day",
  ]);
  const ics = decodeURIComponent(next.getByRole("link", { name: "Download calendar file (.ics)" }).getAttribute("href") ?? "");
  expect(ics).toContain("DTSTART;VALUE=DATE:20261204");
  expect(ics).toContain(`URL:${window.location.href}`);
  await user.click(next.getByRole("button", { name: "Copy link to this debrief" }));
  expect(await navigator.clipboard.readText()).toBe(window.location.href);
  expect(next.getByRole("button", { name: "✓ Copied" })).toBeInTheDocument();
});

test("the calendar file has four all-day events, each with a UID, a stamp and the debrief's link", () => {
  const url = "https://example.com/pre-mortems/42/debrief/";
  const ics = calendarFile(DEBRIEF, 42, url, new Date(Date.UTC(2026, 11, 3, 15, 4, 5)));
  const events = ics.split("BEGIN:VEVENT").slice(1);
  expect(events).toHaveLength(4);
  expect(events.map((e) => e.match(/UID:(.*)\r\n/)?.[1])).toEqual([
    "pre-mortem-42-follow-ups@pre-mortem",
    "pre-mortem-42-follow-up-edition@pre-mortem",
    "pre-mortem-42-go-no-go@pre-mortem",
    "pre-mortem-42-edition-day@pre-mortem",
  ]);
  expect(events.map((e) => e.match(/DTSTART;VALUE=DATE:(\d+)/)?.[1])).toEqual(["20261204", "20261217", "20270101", "20270401"]);
  expect(events.map((e) => e.match(/DTEND;VALUE=DATE:(\d+)/)?.[1])).toEqual(["20261205", "20261218", "20270102", "20270402"]);
  for (const event of events) {
    expect(event).toContain("DTSTAMP:20261203T150405Z\r\n");
    expect(event).toContain(`URL:${url}\r\n`);
  }
  expect(events[0]).toContain("SUMMARY:Send follow-ups: usage-based pricing launch\r\n");
  expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
  expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
});

test("before print the debrief says so", async () => {
  renderDebrief(Response.json({ error: "not printed yet" }, { status: 409 }));
  expect(await screen.findByRole("alert")).toHaveTextContent("not printed yet");
  expect(screen.getByRole("link", { name: "Back to your home" })).toHaveAttribute("href", "/pre-mortems/42/");
});

test("someone signed out is sent to sign in", async () => {
  renderDebrief(Response.json({ error: "sign in first" }, { status: 401 }));
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("/sign-in/"));
});

test("you own counts the items beyond the lead, or how many when the lead isn't yours", async () => {
  const { youOwn } = await import("./debrief");
  const owning = (...ranks: number[]) => ({
    ...DEBRIEF,
    items: DEBRIEF.items.map((i) => ({ ...i, owner_name: ranks.includes(i.rank) ? "DANA ORTIZ" : "Marcus" })),
  });
  expect(youOwn(owning(1, 2))).toBe("The lead + 1");
  expect(youOwn(owning(2, 3))).toBe("2 items");
  expect(youOwn(owning(3))).toBe("1 item");
  expect(youOwn(owning())).toBe("None");
  // A watch-list item has no owner to count.
  expect(youOwn(owning(4))).toBe("None");
});
