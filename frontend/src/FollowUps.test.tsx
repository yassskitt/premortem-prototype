import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import type { Debrief } from "./debriefApi";
import { goTo } from "./navigate";
import { DEBRIEF, stubApi, visit } from "./testApi";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));

const URL = "/api/pre-mortems/42/debrief/";
const DONE = "POST /api/pre-mortems/42/follow-ups/";

const THANKS =
  "Thank you for yesterday’s pre-mortem on usage-based pricing launch. You brought 14 pieces, and two of them changed the plan. I know some weren’t easy to say about my own plan. I’m glad you did.";
const DECISION = [
  "Decision: we’re changing the plan before committing.",
  "1. Date held over pilot evidence → Check on Dec 15 (me)",
  "2. Customers hit with bill shock → Invoice preview (Marcus)",
  "3. Sales and pricing out of sync → accepted risk: We accept it (Sam)",
  "Watching: Drift; Outage.",
].join("\n");
const HAND_OFF = [
  "You own one of the fixes from the pre-mortem. Yours, and the signs to watch we agreed:",
  "Marcus: Customers hit with bill shock → Invoice preview. Watch for: Tickets.",
  "I’ll check in on Dec 17 to see where these are.",
].join("\n\n");

beforeEach(() => {
  vi.mocked(goTo).mockClear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 4, 12));
});

afterEach(() => vi.useRealTimers());

function renderSend(debrief: Debrief | Response = DEBRIEF, routes: Parameters<typeof stubApi>[0] = {}) {
  visit("/pre-mortems/42/follow-ups/");
  const calls = stubApi({
    "GET /api/auth/me/": () => Response.json({ username: "dana@example.com", name: "Dana Ortiz", facilitator: false }),
    "GET /api/csrf/": () => Response.json({ ok: true }),
    [`GET ${URL}`]: () => (debrief instanceof Response ? debrief : Response.json(debrief)),
    ...routes,
  });
  return { ...render(<App />), user: userEvent.setup(), calls };
}

const block = (title: string) => within(screen.getByRole("region", { name: title }));
const messageText = (title: string) => block(title).getByText((_, el) => el?.classList.contains("ae-copy-text") ?? false).textContent;

test("shows the design's copy: the step, the three messages, the next editions and Done", async () => {
  renderSend();
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Close the loop while the room remembers.");
  expect(within(screen.getByRole("banner")).getByText("· Next editions · Step 10 of 11")).toBeInTheDocument();
  expect(screen.getByText("Send follow-ups · CTA 5 · by Fri Dec 4")).toBeInTheDocument();
  expect(screen.getByText("Three messages to paste where your team talks. Nothing is sent from here.")).toBeInTheDocument();
  expect(screen.getByText("0 of 3 copied")).toBeInTheDocument();

  expect(block("Thank the room").getByText("To: everyone who was there (6)")).toBeInTheDocument();
  expect(block("Thank the room").getByText("People tend to speak up next time when they see it mattered.")).toBeInTheDocument();
  expect(block("Share what you decided").getByText("To: contributors, and anyone else who should know")).toBeInTheDocument();
  expect(
    block("Share what you decided").getByText("Shows the pieces went somewhere. Same summary as the CSV, in plain words."),
  ).toBeInTheDocument();
  expect(block("Hand off the fixes").getByText("To: Marcus (fix owners)")).toBeInTheDocument();

  const cal = block("Next editions");
  expect(cal.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "Dec 17follow-up edition",
    "Jan 1go/no-go",
    "Apr 1edition day",
  ]);
  expect(cal.getByText("One calendar file with all three. Each links back here.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Done" })).toHaveClass("ae-btn-primary");
  expect(document.querySelectorAll(".ae-btn-primary")).toHaveLength(1);
  expect(
    screen.getByText(
      "Not sent by Dec 4? Your home shows a Note (K1). The thank-you names people only by role in the plan, never who added a +1.",
    ),
  ).toBeInTheDocument();
});

test("each message is written from the edition", async () => {
  renderSend();
  await screen.findByRole("heading", { level: 1 });
  expect(messageText("Thank the room")).toBe(THANKS);
  expect(messageText("Share what you decided")).toBe(DECISION);
  expect(messageText("Hand off the fixes")).toBe(HAND_OFF);
});

test("past the day after, the thank-you names press day's weekday", async () => {
  vi.setSystemTime(new Date(2026, 11, 7, 12));
  renderSend();
  await screen.findByRole("heading", { level: 1 });
  expect(messageText("Thank the room")).toMatch(/^Thank you for Thursday’s pre-mortem on usage-based pricing launch\./);
});

test("a watch-list item with no sign is watched by its title, and no call reads as none yet", async () => {
  const items = DEBRIEF.items.map((i) => (i.rank === 5 ? { ...i, sign: "" } : i));
  renderSend({ ...DEBRIEF, call: null, items });
  await screen.findByRole("heading", { level: 1 });
  const decision = messageText("Share what you decided") ?? "";
  expect(decision.split("\n")[0]).toBe("Decision: no call made yet.");
  expect(decision.split("\n").at(-1)).toBe("Watching: Drift; No rollback.");
});

test("no message names who raised an item", async () => {
  const items = DEBRIEF.items.map((i) => ({ ...i, raised_by: [{ id: 3, name: "Zed Quill" }] }));
  renderSend({ ...DEBRIEF, items });
  await screen.findByRole("heading", { level: 1 });
  expect(document.body.textContent).not.toContain("Zed");
});

test("copying counts each message once, and the copy keeps its line breaks", async () => {
  const { user } = renderSend();
  await screen.findByRole("heading", { level: 1 });
  await user.click(block("Share what you decided").getByRole("button", { name: "Copy message" }));
  expect(await navigator.clipboard.readText()).toBe(DECISION);
  expect(screen.getByText("1 of 3 copied")).toBeInTheDocument();
  await user.click(block("Share what you decided").getByRole("button", { name: "✓ Copied" }));
  expect(screen.getByText("1 of 3 copied")).toBeInTheDocument();
  await user.click(block("Thank the room").getByRole("button", { name: "Copy message" }));
  await user.click(block("Hand off the fixes").getByRole("button", { name: "Copy message" }));
  expect(screen.getByText("3 of 3 copied")).toBeInTheDocument();
});

test("with every fix the owner's or accepted, there is nothing to hand off and two to copy", async () => {
  const items = DEBRIEF.items.map((i) => (i.owner_name === "Marcus" ? { ...i, owner_name: "Dana Ortiz" } : i));
  renderSend({ ...DEBRIEF, items });
  await screen.findByRole("heading", { level: 1 });
  expect(screen.queryByRole("region", { name: "Hand off the fixes" })).not.toBeInTheDocument();
  expect(screen.getByText("Nothing to hand off: you own every fix.")).toBeInTheDocument();
  expect(screen.getByText("0 of 2 copied")).toBeInTheDocument();
});

test("two items with one owner make one hand-off paragraph", async () => {
  const items = DEBRIEF.items.map((i) => (i.rank === 1 ? { ...i, owner_name: "marcus" } : i));
  renderSend({ ...DEBRIEF, items });
  await screen.findByRole("heading", { level: 1 });
  expect(block("Hand off the fixes").getByText("To: marcus (fix owners)")).toBeInTheDocument();
  expect((messageText("Hand off the fixes") ?? "").split("\n\n")[1]).toBe(
    "marcus: Date held over pilot evidence → Check on Dec 15. Watch for: Pilot slips. Customers hit with bill shock → Invoice preview. Watch for: Tickets.",
  );
});

test("the calendar file holds the three next editions, each linking back here", async () => {
  const { user } = renderSend();
  await screen.findByRole("heading", { level: 1 });
  const link = block("Next editions").getByRole("link", { name: "Download .ics" });
  const ics = decodeURIComponent(link.getAttribute("href") ?? "");
  const events = ics.split("BEGIN:VEVENT").slice(1);
  expect(events.map((e) => e.match(/UID:(.*)\r\n/)?.[1])).toEqual([
    "pre-mortem-42-follow-up-edition@pre-mortem",
    "pre-mortem-42-go-no-go@pre-mortem",
    "pre-mortem-42-edition-day@pre-mortem",
  ]);
  for (const event of events) expect(event).toContain(`URL:${window.location.href}\r\n`);
  expect(events[0]).toContain(`DESCRIPTION:Follow-ups: ${window.location.href}`);
  await user.click(link);
  expect(block("Next editions").getByRole("link", { name: "✓ Downloaded" })).toBeInTheDocument();
});

test("Done records that the follow-ups went out and goes home", async () => {
  const sent = { ...DEBRIEF, follow_ups: { ...DEBRIEF.follow_ups, sent_at: "2026-12-04T15:00:00+00:00" } };
  const { user, calls } = renderSend(DEBRIEF, { [DONE]: () => Response.json(sent) });
  await user.click(await screen.findByRole("button", { name: "Done" }));
  expect(calls).toContainEqual(expect.objectContaining({ method: "POST", url: "/api/pre-mortems/42/follow-ups/" }));
  expect(goTo).toHaveBeenCalledWith("/pre-mortems/42/");
});

test("once sent, the page says when instead of Done", async () => {
  renderSend({ ...DEBRIEF, follow_ups: { ...DEBRIEF.follow_ups, sent_at: "2026-12-04T15:00:00+00:00" } });
  expect(await screen.findByText("✓ Sent Dec 4")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
});

test("a refused Done says why and stays", async () => {
  const { user } = renderSend(DEBRIEF, { [DONE]: () => Response.json({ error: "not printed yet" }, { status: 409 }) });
  await user.click(await screen.findByRole("button", { name: "Done" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("not printed yet");
  expect(goTo).not.toHaveBeenCalled();
});

test("before print the page says so", async () => {
  renderSend(Response.json({ error: "not printed yet" }, { status: 409 }));
  expect(await screen.findByRole("alert")).toHaveTextContent("not printed yet");
  expect(screen.getByRole("link", { name: "Back to your home" })).toHaveAttribute("href", "/pre-mortems/42/");
});

test("one shared piece reads as one piece, and no plan change as none", async () => {
  const items = DEBRIEF.items.map((i) => (i.watch ? i : { ...i, accepted: true }));
  renderSend({ ...DEBRIEF, shared: 1, items, measures: { ...DEBRIEF.measures, plan_changes: 0 } });
  await screen.findByRole("heading", { level: 1 });
  expect(messageText("Thank the room")).toContain("You brought 1 piece, and none of them changed the plan.");
});
