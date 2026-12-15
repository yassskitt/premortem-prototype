import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import type { Debrief, EditionDay } from "./debriefApi";
import { AUTHORS, FROM_THE_WATCH_LIST, NOTHING_EMAILED, ONLY_YOU } from "./EditionDay";
import { CREDIT_NOTE, LAST_EDITION, WORKSPACE_ONLY } from "./EditionDayFollowUp";
import { DEBRIEF, debriefRoutes, sent, stubApi, visit } from "./testApi";
import { NOTES_DELETED } from "./ui";

const SAVE = "/api/pre-mortems/42/edition-day/";
const FINISH = "/api/pre-mortems/42/edition-day/finish/";

const [lead, billing, sales, metering, rollback] = DEBRIEF.items as [
  Debrief["items"][number],
  Debrief["items"][number],
  Debrief["items"][number],
  Debrief["items"][number],
  Debrief["items"][number],
];
const CHECKED_IN: Debrief = {
  ...DEBRIEF,
  items: [
    { ...lead, raised_by: [{ id: 3, name: "Sam Lee" }, { id: 5, name: "Lee Park" }] },
    { ...billing, raised_by: [{ id: 4, name: "Marcus Bell" }] },
    { ...sales, raised_by: [{ id: 6, name: "Jo Tanaka" }] },
    metering,
    rollback,
  ],
  check_ins: {
    follow_up: { saved_at: "2026-12-17T15:00:00+00:00", fixes: { "7": "done", "8": "done" } },
    gonogo: { ...DEBRIEF.check_ins.gonogo, saved_at: "2027-01-01T15:00:00+00:00", call: "go" },
  },
};
const SAVED: EditionDay = {
  closed_at: null,
  signs: {
    "7": { status: "yes", note: "Sales previewed the date to 3 accounts" },
    "8": { status: "partly", note: "" },
    "9": { status: "no", note: "" },
    "10": { status: "yes", note: "" },
  },
  unpredicted: ["A partner double-counted usage"],
  summary: "Mostly as feared.",
  people: [
    { id: 3, name: "Sam Lee", items: [7] },
    { id: 5, name: "Lee Park", items: [7] },
    { id: 4, name: "Marcus Bell", items: [8] },
  ],
};
const CLOSED: EditionDay = {
  ...SAVED,
  signs: { ...SAVED.signs, "11": { status: "early", note: "" } },
  closed_at: "2027-04-01T16:00:00+00:00",
};

function renderPage(debrief: Debrief = CHECKED_IN, saved: EditionDay = SAVED) {
  visit("/pre-mortems/42/edition-day/");
  const calls = stubApi(
    debriefRoutes(debrief, {
      [`PUT ${SAVE}`]: () => Response.json(saved),
      [`POST ${FINISH}`]: () => Response.json({ ...saved, closed_at: CLOSED.closed_at }),
    }),
  );
  return { ...render(<App />), user: userEvent.setup(), calls };
}

async function toSigns() {
  const page = renderPage();
  await page.user.click(await screen.findByRole("button", { name: "Start edition day" }));
  return page;
}

async function toFollowUp(saved: EditionDay = SAVED) {
  const page = renderPage(CHECKED_IN, saved);
  await page.user.click(await screen.findByRole("button", { name: "Start edition day" }));
  await page.user.click(screen.getByRole("button", { name: "Follow up with people" }));
  await screen.findByRole("heading", { level: 1, name: /They put it on the record/ });
  return page;
}

const draft = () => screen.getByRole("textbox", { name: "Message draft" });
const value = () => (draft() as HTMLTextAreaElement).value;
const region = (name: string) => within(screen.getByRole("region", { name }));

test("the front page compares the story with the day it was written for", async () => {
  renderPage();
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("It's Apr 1, Dana. How does the story compare?");
  expect(within(screen.getByRole("banner")).getByText("· Next editions · 3 of 3 · edition day")).toBeInTheDocument();
  expect(screen.getByText("Edition day · Thursday, April 1, 2027")).toBeInTheDocument();
  const dates = within(screen.getByRole("list", { name: "Next editions" })).getAllByRole("listitem");
  expect(dates.map((d) => d.textContent)).toEqual(["✓ Dec 17 · follow-up edition", "✓ Jan 1 · go/no-go", "Apr 1 · edition day"]);
  expect(dates[2]).toHaveAttribute("aria-current", "step");
  expect(screen.getByText("Printed in advance, December 3")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Usage-based pricing launch fails" })).toBeInTheDocument();
  expect(screen.getByText("Today is the date it was written for. Compare it with what actually happened.")).toBeInTheDocument();
  expect(
    screen.getByText(
      "In December the room set 5 signs to watch. Mark which showed up. About 3 minutes. At the end you'll see who raised each one, with notes to copy.",
    ),
  ).toBeInTheDocument();
  const signs = region("5 signs to watch");
  expect(signs.getByText("1 · Date held over pilot evidence · You")).toBeInTheDocument();
  expect(signs.getByText("2 · Customers hit with bill shock · Marcus")).toBeInTheDocument();
  expect(signs.getByText("Watching · metering accuracy")).toBeInTheDocument();
  expect(signs.getByText("Drift")).toBeInTheDocument();
  expect(screen.getByText(NOTHING_EMAILED)).toBeInTheDocument();
  expect(screen.getByText(/^Not ready\?/)).toBeInTheDocument();
  const remind = screen.getByRole("link", { name: "Remind me in a week (.ics)" });
  expect(remind).toHaveAttribute("download", "edition-day-reminder.ics");
  expect(decodeURIComponent(remind.getAttribute("href")!)).toContain("SUMMARY:Edition day: usage-based pricing launch");
  expect(screen.queryByText(/Copy a link for them/)).not.toBeInTheDocument();
});

test("each sign takes an answer, and one that came true asks what was seen and names who raised it", async () => {
  const { user } = await toSigns();
  const steps = within(screen.getByRole("navigation", { name: "Edition day steps" })).getAllByRole("listitem");
  expect(steps.map((s) => s.textContent)).toEqual(["✓Front page", "02Each sign to watch", "03Follow up with people"]);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("How does the story compare with what happened?");
  expect(screen.getByText("5 signs still unanswered. You can come back to them.")).toBeInTheDocument();

  const pilot = screen.getByRole("radiogroup", { name: "Status for: Pilot slips" });
  expect(within(pilot).getAllByRole("radio").map((r) => r.textContent)).toEqual(["It happened", "Partly", "Not seen", "Too early"]);
  const leadRegion = region("Date held over pilot evidence");
  expect(leadRegion.queryByText("On the record from")).not.toBeInTheDocument();
  await user.click(within(pilot).getByRole("radio", { name: "It happened" }));
  expect(leadRegion.getByRole("textbox", { name: "What did you see?" })).toHaveAttribute("placeholder", "One line is enough");
  expect(leadRegion.getByText("On the record from")).toBeInTheDocument();
  expect(leadRegion.getByText("Sam Lee, Lee Park")).toBeInTheDocument();
  expect(leadRegion.getByText(AUTHORS)).toBeInTheDocument();
  expect(screen.queryByText(/accepted a suggested edit/)).not.toBeInTheDocument();

  await user.click(within(screen.getByRole("radiogroup", { name: "Status for: Drift" })).getByRole("radio", { name: "Partly" }));
  expect(region("Metering accuracy").getByText(FROM_THE_WATCH_LIST)).toBeInTheDocument();
  expect(screen.getByText(ONLY_YOU)).toBeInTheDocument();
  const people = region("People to follow up with");
  expect(people.getByText("2")).toBeInTheDocument();
  const tally = within(region("So far").getByRole("list")).getAllByRole("listitem");
  expect(tally.map((t) => t.textContent)).toEqual(["It happened1", "Partly1", "Not seen0", "Too early to tell0", "Unanswered3"]);
});

test("follow up saves the answers so far, the notes on signs that came true, the unpredicted and the summary", async () => {
  const { user, calls } = await toSigns();
  const pilot = screen.getByRole("radiogroup", { name: "Status for: Pilot slips" });
  await user.click(within(pilot).getByRole("radio", { name: "It happened" }));
  await user.type(screen.getByRole("textbox", { name: "What did you see?" }), "Sales previewed the date");
  // A note left on a sign then marked Not seen is dropped with its field.
  await user.click(within(pilot).getByRole("radio", { name: "Not seen" }));
  await user.click(within(pilot).getByRole("radio", { name: "Partly" }));
  const tickets = screen.getByRole("radiogroup", { name: "Status for: Tickets" });
  await user.click(within(tickets).getByRole("radio", { name: "It happened" }));
  await user.type(screen.getAllByRole("textbox", { name: "What did you see?" })[1]!, "Seen");
  await user.click(within(tickets).getByRole("radio", { name: "Too early" }));

  const problem = screen.getByRole("textbox", { name: "Unpredicted problem" });
  expect(problem).toHaveAttribute("placeholder", "e.g. A partner integration double-counted usage");
  await user.type(problem, "Partner double-counted{Enter}");
  await user.type(problem, "Slipped");
  await user.click(screen.getByRole("button", { name: "Add" }));
  await user.click(screen.getByRole("button", { name: "Remove: Slipped" }));
  expect(within(screen.getByRole("list", { name: "Unpredicted problems" })).getAllByRole("listitem")).toHaveLength(1);
  await user.type(screen.getByRole("textbox", { name: "Edition day summary" }), "As feared");

  await user.click(screen.getByRole("button", { name: "Follow up with people" }));
  expect(sent(calls, SAVE)).toEqual([
    {
      signs: { "7": "partly", "8": "early" },
      notes: { "7": "Sales previewed the date" },
      unpredicted: ["Partner double-counted"],
      summary: "As feared",
    },
  ]);
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("They put it on the record. It showed up.");
});

test("each person gets a draft to edit and copy, and the team update names only those credited", async () => {
  const { user } = await toFollowUp();
  expect(screen.getByText("Edition day · the people behind the pieces")).toBeInTheDocument();
  expect(
    screen.getByText("Three people raised pieces that came true, at least partly. Pick how to follow up with each. Nothing is sent; copy each note."),
  ).toBeInTheDocument();
  const marcus = region("Marcus Bell");
  expect(marcus.getByText("2 · Customers hit with bill shock")).toBeInTheDocument();
  expect(marcus.getByText("Partly")).toBeInTheDocument();

  expect(screen.getByRole("heading", { name: "Note to Sam" })).toBeInTheDocument();
  expect(screen.getByText("Draft · edit freely")).toBeInTheDocument();
  expect(draft()).toHaveValue(
    'Hi Sam, in December\'s pre-mortem you raised the risk: "Date held over pilot evidence". It happened. Sales previewed the date to 3 accounts.\n\nThank you for saying it early.',
  );
  await user.click(region("Sam Lee").getByRole("button", { name: "Ask what they’d do now" }));
  expect(value()).toContain("Thank you for saying it early.\n\nWhat would you watch for next time?");
  await user.type(draft(), " Cheers");
  expect(value()).toMatch(/ Cheers$/);
  expect(
    screen.getByText("Paste into email, chat or a DM. Copying marks Sam as followed up; the note itself isn't stored."),
  ).toBeInTheDocument();
  expect(screen.getByText("of 3 followed up").parentElement).toHaveTextContent("0 of 3 followed up");
  await user.click(screen.getByRole("button", { name: "Copy note" }));
  expect(await navigator.clipboard.readText()).toMatch(/ Cheers$/);
  expect(screen.getByText("of 3 followed up").parentElement).toHaveTextContent("1 of 3 followed up");

  await user.click(marcus.getByRole("button", { name: "Write note" }));
  expect(screen.getByRole("heading", { name: "Note to Marcus" })).toBeInTheDocument();
  expect(value()).toContain('"Customers hit with bill shock". It partly happened.');

  const team = () => region("Credit in your team update").getByText((_, el) => el?.classList.contains("ae-copy-text") ?? false);
  expect(team()).toHaveTextContent(/the room raised pieces that showed up, including date held over pilot evidence and customers hit with bill shock\./);
  await user.click(marcus.getByRole("button", { name: "Credit in update" }));
  await user.click(region("Lee Park").getByRole("button", { name: "Credit in update" }));
  expect(marcus.getByRole("button", { name: "✓ Credit in update" })).toHaveAttribute("aria-pressed", "true");
  expect(team()).toHaveTextContent(
    "A thank-you from the usage-based pricing launch: in December’s pre-mortem, Lee and Marcus raised pieces that showed up",
  );
  expect(team()).not.toHaveTextContent("Sam");
  expect(value()).toContain("I'd like to credit you in the team update. OK?");
  expect(screen.getByText(CREDIT_NOTE)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Copy for team update" })).toBeInTheDocument();
});

test("pieces not shown up get a thanks, the off-the-record count stays, and Finish closes the story", async () => {
  const { user, calls } = await toFollowUp();
  const notYet = region("Pieces that haven't shown up (yet)");
  expect(notYet.getByText("Jo flagged sales and pricing out of sync.")).toBeInTheDocument();
  await user.click(notYet.getByRole("button", { name: "Thank them anyway" }));
  expect(notYet.getByText(/^Hi Jo, in December's pre-mortem you raised the risk: "Sales and pricing out of sync"\./)).toBeInTheDocument();
  const off = region("Off the record, still gone.");
  expect(off.getByText(`4 notes were written but never shared. ${NOTES_DELETED}`)).toBeInTheDocument();
  expect(off.getByText("Re-send the open question to give them another way in.")).toBeInTheDocument();
  expect(screen.getByText(LAST_EDITION)).toBeInTheDocument();

  await user.click(region("Marcus Bell").getByRole("button", { name: "Credit in update" }));
  await user.click(screen.getByRole("button", { name: "Finish edition day" }));
  expect(calls.filter((c) => c.url === FINISH && c.method === "POST")).toHaveLength(1);
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Edition day saved. The story is closed.");
  // The done page keeps the actions picked in this visit.
  expect(region("For your team update").getByText(/in December’s pre-mortem, Marcus raised pieces/)).toBeInTheDocument();
  // Marcus's own note, and the same note in the document of all.
  expect(region("Notes to the people who said it · 0 of 3 copied").getAllByText(/I'd like to credit you in the team update\. OK\?/)).toHaveLength(2);
});

test("with no sign come true, step 3 shows only the pieces not shown up and the off-the-record panel", async () => {
  await toFollowUp({ ...SAVED, signs: { "7": { status: "no", note: "" } }, people: [] });
  expect(screen.queryByRole("heading", { name: /^Note to/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Credit in your team update" })).not.toBeInTheDocument();
  expect(screen.queryByText(/people raised pieces/)).not.toBeInTheDocument();
  expect(region("Pieces that haven't shown up (yet)").getByText("Sam and Lee flagged date held over pilot evidence.")).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Off the record, still gone." })).toBeInTheDocument();
});

test("once closed, the page is the read-only record with everything to copy", async () => {
  const { user } = renderPage({ ...CHECKED_IN, edition_day: CLOSED });
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Edition day saved. The story is closed.");
  expect(screen.queryByRole("button", { name: "Start edition day" })).not.toBeInTheDocument();
  expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
  expect(screen.getByText("Nothing has been sent. Everything you might want to share is below, ready to copy.")).toBeInTheDocument();
  const results = within(screen.getByRole("list", { name: "Edition day results" })).getAllByRole("listitem");
  expect(results.map((r) => r.textContent)).toEqual(["2 happened", "1 partly", "1 not seen", "1 still open"]);
  // Too early counts as still open, with the unanswered.

  const notes = region("Notes to the people who said it · 0 of 3 copied");
  expect(notes.getByText("Marcus Bell")).toBeInTheDocument();
  await user.click(notes.getByRole("button", { name: "Copy all as one document" }));
  const all = await navigator.clipboard.readText();
  expect(all.split("\n\n---\n\n")).toHaveLength(3);
  expect(all).toMatch(/^Hi Sam,/);
  expect(screen.getByRole("heading", { name: "Notes to the people who said it · 3 of 3 copied" })).toBeInTheDocument();

  expect(region("For your team update").getByText(/^A thank-you from the usage-based pricing launch/)).toBeInTheDocument();
  const record = region("For the project record");
  expect(record.getByText(/^Pre-mortem edition day · Apr 1, 2027/)).toHaveTextContent(
    [
      "Pre-mortem edition day · Apr 1, 2027",
      "1 · Pilot slips: Happened · Sales previewed the date to 3 accounts",
      "2 · Tickets: Partly",
      "3 · Lost deals: Not seen",
      "Watching · Drift: Happened",
      "Watching · Outage: Too early",
      "Unpredicted: A partner double-counted usage",
      "Summary: Mostly as feared.",
    ].join("\n"),
    { normalizeWhitespace: false },
  );
  expect(screen.getByRole("button", { name: "Copy summary" })).toBeInTheDocument();
  expect(screen.getByText("Pre-mortem closed")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "That was the last edition." })).toBeInTheDocument();
  expect(screen.getByText("Open signs stay on your record. The next big decision gets its own pre-mortem.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to your debrief" })).toHaveAttribute("href", "/pre-mortems/42/debrief/");
  expect(screen.getByRole("link", { name: "Start a new pre-mortem" })).toHaveAttribute("href", "/story/");
  expect(screen.getByText(WORKSPACE_ONLY)).toBeInTheDocument();
});

test("a top item whose authors were all removed names nobody, and isn't called the watch list", async () => {
  const { user } = renderPage(DEBRIEF);
  await user.click(await screen.findByRole("button", { name: "Start edition day" }));
  await user.click(within(screen.getByRole("radiogroup", { name: "Status for: Tickets" })).getByRole("radio", { name: "It happened" }));
  const billing = region("Customers hit with bill shock");
  expect(billing.getByRole("textbox", { name: "What did you see?" })).toBeInTheDocument();
  expect(billing.queryByText("On the record from")).not.toBeInTheDocument();
  expect(billing.queryByText(FROM_THE_WATCH_LIST)).not.toBeInTheDocument();
});
