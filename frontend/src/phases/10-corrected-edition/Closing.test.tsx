import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import type { Closing, ConsoleClosing, ConsoleCorrectionItem, ConsoleState, ConsoleWatchItem, Correction, CorrectionItem, JoinedPhoneState, PhoneClosing } from "../../api";
import { PressDayConsole } from "../../Console";
import { Phone } from "../../Phone";
import { SharedScreen } from "../../SharedScreen";
import {
  BENS_PHONE_IN_08,
  CONSOLE_ROOM,
  consoleData,
  consoleApi,
  consoleServer,
  ITEM_HIRED,
  ITEM_LATE,
  ITEM_TESTED,
  phase,
  phoneApi,
  printedState,
  SCREEN_IN_08,
  sent,
  shown,
  useFakePolling,
  visit,
  visitScreen,
} from "../../testApi";
import { goTo } from "../../navigate";
import { CSV_COLUMNS } from "./csv";
import { shiftPoints } from "./Record";


vi.mock("../../navigate", () => ({ goTo: vi.fn() }));

beforeEach(() => visit("/join/"));

const NOT_ANCHORED = "Your earlier answer isn't shown, so it can't anchor you.";
const ON_THE_RECORD = "On the record: shown on the shared screen and in the export.";
const DECIDE = "Having heard every piece, what's your call?";

const ASKING: PhoneClosing = {
  printed: false,
  call: null,
  totals: null,
  owner_name: null,
  ask_confidence: true,
  confidence_sealed: false,
  said_sealed: false,
  call_made: null,
};

function closingPhone(closing: Partial<PhoneClosing> = {}, changes: Partial<JoinedPhoneState> = {}): JoinedPhoneState {
  return { ...BENS_PHONE_IN_08, phase: phase("10"), closing: { ...ASKING, ...closing }, ...changes };
}

const ANSWERS_COUNT = "Your answers count toward the room total. They're never shown or exported on their own.";

test("the phone asks two private questions and seals them together", async () => {
  useFakePolling();
  const calls = phoneApi(closingPhone(), {
    "POST /api/phone/closing/": () => closingPhone({ said_sealed: true, confidence_sealed: true }),
  });
  render(<Phone />);

  expect(await shown(() => screen.getByRole("heading", { name: "Two private questions." }))).toBeInTheDocument();
  expect(screen.getByText("Off the record · Ben")).toBeInTheDocument();
  // 02's labels above its confidence question aren't the closing question's.
  expect(screen.queryByText("Off the record")).not.toBeInTheDocument();
  expect(screen.queryByText("Only you see this")).not.toBeInTheDocument();
  expect(screen.getByText("Totals only. Never shown or exported on their own.")).toBeInTheDocument();
  expect(screen.queryByText("Before the edition prints")).not.toBeInTheDocument();
  const slider = screen.getByRole("slider", { name: "Now, how confident are you this plan will succeed?" });
  expect(slider).toHaveValue("50");
  expect(slider).toHaveAttribute("step", "5");
  const question = slider.closest("section")!;
  expect(question).toHaveTextContent(NOT_ANCHORED);
  for (const end of ["Very unlikely", "Toss-up", "Near certain"]) {
    expect(within(question).getAllByText(end).length).toBeGreaterThan(0);
  }

  const rating = screen.getByRole("radiogroup", {
    name: "Said everything? Did you say everything you wanted to about this plan?",
  });
  const choices = within(rating).getAllByRole("radio");
  expect(choices.map((c) => c.getAttribute("aria-label"))).toEqual([
    "1 of 5, held a lot back",
    "2 of 5",
    "3 of 5",
    "4 of 5",
    "5 of 5, said it all",
  ]);
  expect(screen.getByText("Held a lot back")).toBeInTheDocument();
  expect(screen.getByText("Said it all")).toBeInTheDocument();
  const seal = screen.getByRole("button", { name: "Seal my answers" });
  expect(screen.getAllByRole("button").filter((b) => b.classList.contains("ae-btn-primary"))).toEqual([seal]);
  expect(seal).toBeDisabled();

  fireEvent.change(slider, { target: { value: "35" } });
  fireEvent.click(within(rating).getByRole("radio", { name: "4 of 5" }));
  expect(within(rating).getByRole("radio", { name: "4 of 5" })).toHaveAttribute("aria-checked", "true");
  expect(seal).toBeEnabled();
  fireEvent.click(seal);

  const sealed = await shown(() => screen.getByRole("status"));
  expect(sealed).toHaveTextContent("✓ Sealed");
  expect(within(sealed).getByRole("heading", { name: "Thank you." })).toBeInTheDocument();
  expect(sealed).toHaveTextContent("Totals only.");
  expect(sealed).toHaveTextContent(ANSWERS_COUNT);
  expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Change answers" })).not.toBeInTheDocument();
  expect(sent(calls, "/api/phone/closing/")).toEqual([{ said_everything: 4, confidence: 35 }]);
});

test.each([
  ["didn't answer the opening question", { ask_confidence: false }],
  ["has its closing confidence sealed already", { confidence_sealed: true }],
])("a contributor who %s is asked one private question", async (_, closing) => {
  useFakePolling();
  const calls = phoneApi(closingPhone(closing), {
    "POST /api/phone/closing/": () => closingPhone({ ...closing, said_sealed: true }),
  });
  render(<Phone />);

  expect(await shown(() => screen.getByRole("heading", { name: "One private question." }))).toBeInTheDocument();
  expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  expect(screen.queryByText(NOT_ANCHORED)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: "1 of 5, held a lot back" }));
  fireEvent.click(screen.getByRole("button", { name: "Seal my answers" }));

  await shown(() => screen.getByText("Thank you."));
  expect(sent(calls, "/api/phone/closing/")).toEqual([{ said_everything: 1 }]);
});

test("the owner's phone asks for the call, records it, and lets the owner change it", async () => {
  useFakePolling();
  const recorded = closingPhone({ call_made: true }, { owner: true, name: "Ana" });
  const calls = phoneApi(closingPhone({ call_made: false }, { owner: true, name: "Ana" }), {
    "POST /api/phone/owners-call/": () => recorded,
  });
  render(<Phone />);

  const question = await shown(() => screen.getByRole("heading", { name: DECIDE }));
  expect(question).toBeInTheDocument();
  expect(screen.getByText("Your call · Ana")).toBeInTheDocument();
  const owners = screen.getByRole("list", { name: "The correction · owners" });
  expect(within(owners).getByText("Nobody tested")).toBeInTheDocument();
  expect(within(owners).getByText("Ben")).toBeInTheDocument();
  expect(screen.getByText(ON_THE_RECORD)).toBeInTheDocument();
  const choices = within(screen.getByRole("radiogroup", { name: DECIDE })).getAllByRole("radio");
  expect(choices.map((c) => c.textContent)).toEqual([
    "Proceed Go ahead as planned, with these fixes",
    "Modify Change the plan before committing",
    "Reconsider Step back; the plan needs rethinking",
  ]);
  // The questions wait until the call is recorded.
  expect(screen.queryByRole("button", { name: "Seal my answers" })).not.toBeInTheDocument();
  const record = screen.getByRole("button", { name: "Record my call" });
  expect(record).toBeDisabled();
  fireEvent.click(screen.getByRole("radio", { name: /^Reconsider/ }));
  expect(record).toBeEnabled();
  fireEvent.click(record);

  const done = await shown(() => screen.getByText("✓ Your call, on the record"));
  expect(done.closest("section")).toHaveTextContent("Next: two private questions, like everyone else.");
  expect(screen.getByRole("heading", { name: "Two private questions." })).toBeInTheDocument();
  expect(done.compareDocumentPosition(screen.getByText("Two private questions.")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByText(ON_THE_RECORD)).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Change your call" }));
  await shown(() => screen.getByRole("heading", { name: DECIDE }));
  fireEvent.click(screen.getByRole("radio", { name: /^Modify/ }));
  fireEvent.click(screen.getByRole("button", { name: "Record my call" }));
  await shown(() => screen.getByText("✓ Your call, on the record"));
  expect(sent(calls, "/api/phone/owners-call/")).toEqual([{ call: "reconsider" }, { call: "modify" }]);
});

test("no phone but the owner's is asked for the call", async () => {
  useFakePolling();
  phoneApi(closingPhone());
  render(<Phone />);

  await shown(() => screen.getByText("Two private questions."));
  expect(screen.queryByText(DECIDE)).not.toBeInTheDocument();
  expect(screen.queryByText(ON_THE_RECORD)).not.toBeInTheDocument();
  expect(screen.queryByText("✓ Your call, on the record")).not.toBeInTheDocument();
});

// Printing

const COUNTS: ConsoleClosing = {
  printed: false,
  call: null,
  totals: null,
  confidence_in: 2,
  confidence_of: 5,
  said_in: 3,
  said_of: 6,
  call_made: true,
  owner_name: null,
};

const TOTALS: Closing["totals"] = {
  confidence: { before: "71", after: "52", scale: 100, of: 5, shift: -19 },
  said_everything: { average: "3.8", yes: null, of: 5, asked: 6 },
};

/** Printed before confidence was a percent: 1-5 averages and a yes count. */
const OLD_TOTALS: Closing["totals"] = {
  confidence: { before: "3.4", after: "2.9", scale: 5, of: null, shift: null },
  said_everything: { average: null, yes: 3, of: 5, asked: null },
};

const PRINTED: Closing = { printed: true, call: "proceed", totals: TOTALS, owner_name: "Ana" };

test("the console counts answers, never what, and prints the corrected edition", async () => {
  useFakePolling();
  const done = { correction: { working: 2, items: [ITEM_TESTED], watch: [] } as Correction<ConsoleCorrectionItem, ConsoleWatchItem> };
  const { calls } = consoleApi(
    { phase: phase("10"), contributors: CONSOLE_ROOM, ...done, closing: COUNTS },
    { "POST /api/press-days/7/close/": () => ({ closing: { ...COUNTS, ...PRINTED } }) },
  );
  render(<PressDayConsole id={7} />);

  const decision = await shown(() => screen.getByRole("region", { name: "The owner's decision" }));
  expect(decision).toHaveTextContent("Recorded");
  expect(decision).not.toHaveTextContent("Waiting");
  const ratings = screen.getByRole("region", { name: "Private ratings · totals only" });
  expect(ratings).toHaveTextContent("Confidence2/5 in");
  expect(ratings).toHaveTextContent("Said everything?3/6 in");
  expect(ratings).toHaveTextContent(
    "Totals stay sealed until the edition prints. You never see individual answers.",
  );
  const print = screen.getByRole("button", { name: "Print the corrected edition" });
  expect(print).toHaveClass("ae-btn-primary");
  fireEvent.click(print);

  const edition = await shown(() => screen.getByRole("article", { name: "Corrected edition" }));
  expect(within(edition).getByText("The owner's decision")).toBeInTheDocument();
  expect(within(edition).getByText("Proceed")).toBeInTheDocument();
  expect(within(edition).getByText("Go ahead as planned, with these fixes")).toBeInTheDocument();
  expect(within(edition).getByText("Test in March")).toBeInTheDocument();
  expect(sent(calls, "/api/press-days/7/close/")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Print the corrected edition" })).not.toBeInTheDocument();
});

test.each([
  ["waits for the owner", { call_made: false }, CONSOLE_ROOM, ["Waiting for Ana…", "Ana records this on their phone."]],
  ["has no owner to wait for", { call_made: false }, CONSOLE_ROOM.map((c) => ({ ...c, owner: false })), ["No owner to decide"]],
])("before print the owner's decision %s", async (_, closing, contributors, lines) => {
  consoleServer({ ...printedState(), phase: phase("10"), printed_at: null, metrics: null, contributors, closing: { ...COUNTS, ...closing } });
  render(<PressDayConsole id={7} />);
  const decision = await screen.findByRole("region", { name: "The owner's decision" });
  for (const line of lines) expect(decision).toHaveTextContent(line);
  expect(decision).not.toHaveTextContent("Recorded");
});

test("before print a call stays recorded after its owner is removed", async () => {
  const contributors = CONSOLE_ROOM.map((c) => ({ ...c, owner: false }));
  consoleServer({ ...printedState(), phase: phase("10"), printed_at: null, metrics: null, contributors, closing: COUNTS });
  render(<PressDayConsole id={7} />);
  const decision = await screen.findByRole("region", { name: "The owner's decision" });
  expect(decision).toHaveTextContent("Recorded");
  expect(decision).not.toHaveTextContent("No owner to decide");
});

const PRINTED_CONSOLE = (): ConsoleState => {
  const state = consoleData(printedState());
  return {
    ...state,
    closing: { ...state.closing!, totals: TOTALS },
    metrics: { ...state.metrics!, new_voices: { raised: 2, of: 4 } },
  };
};

test("after print the console shows the room's totals, never one answer", async () => {
  consoleServer(PRINTED_CONSOLE());
  render(<PressDayConsole id={7} />);
  const ratings = await screen.findByRole("region", { name: "Private ratings · totals only" });
  expect(ratings).toHaveTextContent("Confidence71% → 52%−19 ptsBefore and after from 5");
  expect(ratings).toHaveTextContent(
    "Said everything?3.8 / 5“Did you say everything you wanted to say?” · average of 5",
  );
  expect(ratings).toHaveTextContent("New voices2 / 4Contributors who raised a reason the owner hadn't");
});

test("after print a total over too few reads so, and a null caption is left out", async () => {
  const state = printedState();
  consoleServer({
    ...state,
    closing: { ...state.closing!, totals: { ...OLD_TOTALS, said_everything: null } },
  });
  render(<PressDayConsole id={7} />);
  const ratings = await screen.findByRole("region", { name: "Private ratings · totals only" });
  expect(ratings).toHaveTextContent("Confidence3.4 → 2.9Said everything?");
  expect(ratings).not.toHaveTextContent("pts");
  expect(ratings).not.toHaveTextContent("Before and after from");
  expect(ratings).not.toHaveTextContent("average of");
  expect(within(ratings).getAllByText("Too few answers to show")).toHaveLength(2);
});

test.each([
  [-19, "−19 pts"],
  [4, "+4 pts"],
  [0, "0 pts"],
])("a shift of %i reads %s", (shift, text) => {
  expect(shiftPoints(shift)).toBe(text);
});

test("after print the console previews the export and downloads it", async () => {
  const createObjectURL = vi.fn(() => "blob:record");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  consoleServer(PRINTED_CONSOLE());
  render(<PressDayConsole id={7} />);

  const preview = await screen.findByRole("region", { name: "CSV export · preview" });
  expect(preview).toHaveTextContent("One row per item · 2 rows");
  const columns = within(within(preview).getByRole("list", { name: "Columns" })).getAllByRole("listitem");
  expect(columns.map((c) => c.textContent)).toEqual([...CSV_COLUMNS]);
  const exportCsv = within(preview).getByRole("button", { name: "Export CSV" });
  expect(screen.getAllByRole("button").filter((b) => b.classList.contains("ae-btn-primary"))).toEqual([exportCsv]);
  fireEvent.click(exportCsv);

  expect(click).toHaveBeenCalledTimes(1);
  const link = click.mock.instances[0] as unknown as HTMLAnchorElement;
  expect(link.download).toBe("premortem_7_2027-04-01.csv");
  const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
  const session = "2027-04-01,Launch in April,,2027-04-01,Ana,Proceed,71,52,3.8";
  expect(await blob.text()).toBe(
    [
      CSV_COLUMNS.join(","),
      `Hiring,5,1,in_correction,false,Hire in January,Ana,No offers,${session}`,
      `Testing,1,2,in_correction,false,Test in March,Dee,No plan,${session}`,
    ]
      .map((line) => `${line}\r\n`)
      .join(""),
  );
  expect(link.isConnected).toBe(false);
  await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:record"));
  click.mockRestore();
  vi.unstubAllGlobals();
});

test("ending the session sends the console to the list of press days", async () => {
  const { calls } = consoleApi(PRINTED_CONSOLE(), {
    "POST /api/press-days/7/end/": () => ({ ended_at: "2027-04-01T10:00:00+00:00" }),
  });
  render(<PressDayConsole id={7} />);

  fireEvent.click(await screen.findByRole("button", { name: "End session for everyone" }));
  await waitFor(() => expect(goTo).toHaveBeenCalledWith("/console/"));
  expect(sent(calls, "/api/press-days/7/end/")).toHaveLength(1);
});

test("after printing the screen shows the corrected edition, the room's totals and the owner's call", async () => {
  useFakePolling();
  visitScreen({
    ...SCREEN_IN_08,
    phase: phase("10"),
    closing: PRINTED,
    correction: { working: null, items: [ITEM_HIRED, ITEM_TESTED, ITEM_LATE], watch: [] },
  });
  render(<SharedScreen token="tok" />);

  const edition = await shown(() => screen.getByRole("article", { name: "Corrected edition" }));
  expect(screen.getByText("Thursday, April 1, 2027")).toBeInTheDocument();
  const struck = within(edition).getByText("Launch in April fails");
  expect(struck.tagName).toBe("DEL");
  const revised = within(edition).getByRole("heading", { name: "Plan revised before launch" });
  expect(revised.compareDocumentPosition(struck) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(edition).getByLabelText("Correction for We hired late")).toHaveTextContent(
    "What we'll do differentlyNot yet",
  );
  expect(within(edition).getByLabelText("Correction for Nobody tested")).toHaveTextContent(
    "What we'll do differentlyTest in MarchOwnerBenSign to watchNo test plan by March 1",
  );
  expect(within(edition).getByLabelText("Correction for The lease ran late")).toHaveTextContent(
    "Why we accept this riskSign by June",
  );
  // The screen shows the call and the totals in their own panels, not in the edition.
  expect(within(edition).queryByText("Proceed")).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Room totals" })).not.toBeInTheDocument();

  const deck = screen.getByRole("region", { name: "The room · totals only" });
  expect(deck).toHaveTextContent("71 → 52Confidence, before and after");
  expect(deck).toHaveTextContent("3.8 / 5Did you say everything you wanted to?");
  expect(deck).toHaveTextContent("5 of 6 answered. Individual answers aren't shown or exported.");
  const call = screen.getByRole("region", { name: "Ana's call" });
  expect(call).toHaveTextContent(
    "Ana's callProceedGo ahead as planned, with these fixesOff the record, now gone.Unshared notes have been deleted.",
  );
  expect(screen.queryByText("This press day has ended.")).not.toBeInTheDocument();
});

test("an edition printed on the old scales keeps its 1-5 averages and yes count", async () => {
  useFakePolling();
  visitScreen({ ...SCREEN_IN_08, phase: phase("10"), closing: { ...PRINTED, totals: OLD_TOTALS } });
  render(<SharedScreen token="tok" />);

  const deck = await shown(() => screen.getByRole("region", { name: "The room · totals only" }));
  expect(deck).toHaveTextContent("3.4 → 2.9");
  expect(deck).toHaveTextContent("3 of 5 said yes");
  // How many were asked wasn't kept, so the count is left out.
  expect(deck).not.toHaveTextContent("answered");
});

test("a total over too few people, and no call or owner, say so on the screen", async () => {
  useFakePolling();
  visitScreen({
    ...SCREEN_IN_08,
    phase: phase("10"),
    closing: { printed: true, call: null, totals: { confidence: null, said_everything: null }, owner_name: null },
  });
  render(<SharedScreen token="tok" />);

  const call = await shown(() => screen.getByRole("region", { name: "The owner's call" }));
  expect(call).toHaveTextContent("The owner hasn't made the call");
  const deck = screen.getByRole("region", { name: "The room · totals only" });
  expect(within(deck).getAllByText("Too few answers to show")).toHaveLength(2);
  expect(deck).not.toHaveTextContent("answered");
});

test("once ended the screen says so above the edition", async () => {
  useFakePolling();
  visitScreen({ ...SCREEN_IN_08, phase: phase("10"), closing: PRINTED, ended_at: "2027-04-01T10:00:00+00:00" });
  render(<SharedScreen token="tok" />);

  const ended = await shown(() => screen.getByText("This press day has ended."));
  const edition = screen.getByRole("article", { name: "Corrected edition" });
  expect(ended.compareDocumentPosition(edition) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("a printed console's edition reads the owner's decision, or that none was made", async () => {
  const state = printedState();
  consoleServer({ ...state, closing: { ...state.closing!, call: null } });
  render(<PressDayConsole id={7} />);
  const edition = await screen.findByRole("article", { name: "Corrected edition" });
  expect(within(edition).getByText("The owner's decision")).toBeInTheDocument();
  expect(within(edition).getByText("The owner hasn't made the call")).toBeInTheDocument();
});

test("once printed a phone that hadn't answered stops asking and shows the edition", async () => {
  useFakePolling();
  const items: CorrectionItem[] = [ITEM_TESTED];
  phoneApi(closingPhone({ ...PRINTED }, { correction: { working: 2, items, watch: [] } }));
  render(<Phone />);

  const edition = await shown(() => screen.getByRole("article", { name: "Corrected edition" }));
  expect(within(edition).getByText("3.8 of 5")).toBeInTheDocument();
  expect(within(edition).getByText("No test plan by March 1")).toBeInTheDocument();
  expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Seal my answers" })).not.toBeInTheDocument();
});

test("a printed console shows how it went beside the edition, with each item's votes", async () => {
  consoleServer(printedState());
  render(<PressDayConsole id={7} />);
  const went = await screen.findByRole("region", { name: "How it went" });
  const counts = Object.fromEntries(
    within(went)
      .getAllByRole("listitem")
      .map((li) => [li.firstChild?.textContent, li.lastChild?.textContent]),
  );
  expect(counts).toEqual({
    Joined: "3",
    "Joined late": "1",
    Removed: "1",
    "Pieces shared": "7",
    "Notes deleted unshared": "2",
    "Marked already said": "1",
    "Board items": "4",
    "Questions asked": "2",
    "Questions answered": "1",
    "Ballots cast": "3",
  });
  const times = within(within(went).getByRole("table", { name: "Time taken" })).getAllByRole("row");
  expect(times.slice(1).map((row) => row.textContent)).toEqual([
    "02 Before we start2 of 3 min",
    "05 On the record17 of 15 min +2 min",
    "10 Corrected edition5 of 5 min",
  ]);
  const edition = screen.getByRole("article", { name: "Corrected edition" });
  expect(within(edition).getByText("5 votes")).toBeInTheDocument();
  expect(within(edition).getByText("1 vote")).toBeInTheDocument();
});

test("a phone in a press day from a pre-mortem is told the owner keeps who raised each top item", async () => {
  useFakePolling();
  phoneApi(closingPhone({}, { keeps_authors: true, plan_owner_name: "Dana Ortiz" }));
  render(<Phone />);
  expect(
    await shown(() =>
      screen.getByText(
        "If a piece of yours is behind a top item, Dana keeps your name with it, to follow up later. Nobody else sees it.",
      ),
    ),
  ).toBeInTheDocument();
});

test("a phone in a press day made by hand isn't told of any authors kept", async () => {
  useFakePolling();
  phoneApi(closingPhone());
  render(<Phone />);
  expect(await shown(() => screen.getByRole("heading", { name: "Two private questions." }))).toBeInTheDocument();
  expect(screen.queryByText(/keeps your name/)).not.toBeInTheDocument();
});
