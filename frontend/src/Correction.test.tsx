import { fireEvent, render, screen, within } from "@testing-library/react";

import type {
  Closing,
  ConsoleClosing,
  ConsoleCorrectionItem,
  ConsoleState,
  Correction,
  CorrectionItem,
  JoinedPhoneState,
  PhoneClosing,
  ScreenState,
} from "./api";
import { PressDayConsole } from "./Console";
import { ConsoleCorrection } from "./Correction";
import { Phone } from "./Phone";
import { SharedScreen } from "./SharedScreen";
import { consoleApi, phase, phoneApi, shown, stubApi, useFakePolling, visit, wait } from "./testApi";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ROOM = [
  { id: 1, name: "Ana", email: "ana@example.com", joined_late: false, removed: false, late_acknowledged: false, locked: false, owner: true, notes: 2, notes_written: 2, confidence_sealed: true },
  { id: 2, name: "Ben", email: "ben@example.com", joined_late: false, removed: false, late_acknowledged: false, locked: false, owner: false, notes: 1, notes_written: 1, confidence_sealed: true },
];

function item(id: number, title: string, changes: Partial<ConsoleCorrectionItem> = {}): ConsoleCorrectionItem {
  const filled = { fix: "", owner: "", owner_id: null, sign: "", votes: 0, ...changes };
  const missing = (["fix", "owner", "sign"] as const).filter((part) => !filled[part]);
  return {
    id,
    title,
    pieces: [{ id: id * 10, speaker: "Ben", text: `${title}, said Ben` }],
    missing,
    ...filled,
  };
}

const HIRED = item(1, "We hired late");
const TESTED = item(2, "Nobody tested", {
  fix: "Test in March",
  owner: "Ben",
  owner_id: 2,
  sign: "No test plan by March 1",
});

function correcting(items: ConsoleCorrectionItem[], working = items[0]?.id ?? null): Partial<ConsoleState> {
  return { phase: phase("08"), contributors: ROOM, here: 2, correction: { working, items } };
}

function sent(calls: { url: string; method: string; body: unknown }[], url: string) {
  return calls.filter((c) => c.url === url && c.method !== "GET").map((c) => c.body);
}

const ONE_OWNER = "One person, not a team.";
const field = (label: string) => screen.getByLabelText(label);
const type = (label: string, text: string) => fireEvent.change(field(label), { target: { value: text } });

// The console in 08

test("a correction field saves 300 ms after typing stops, one field at a time", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([HIRED, TESTED]), {
    "PATCH /api/press-days/7/correction/1/": (body) => ({
      correction: { working: 1, items: [item(1, "We hired late", body as Partial<ConsoleCorrectionItem>), TESTED] },
    }),
  });
  render(<PressDayConsole id={7} />);

  await shown(() => field("Fix for We hired late"));
  expect(screen.getAllByText(ONE_OWNER)).toHaveLength(2);
  fireEvent.focus(field("Fix for We hired late"));
  type("Fix for We hired late", "Hire");
  await wait(200);
  type("Fix for We hired late", "Hire in January ");
  await wait(299);
  expect(sent(calls, "/api/press-days/7/correction/1/")).toEqual([]);
  await wait(1);
  expect(sent(calls, "/api/press-days/7/correction/1/")).toEqual([{ fix: "Hire in January" }]);
  // What's typed stays while the field is in use, though polls bring the saved value.
  await wait(1000);
  expect(field("Fix for We hired late")).toHaveValue("Hire in January ");
  fireEvent.blur(field("Fix for We hired late"));
  expect(field("Fix for We hired late")).toHaveValue("Hire in January");
});

test("an owner named in the room is saved as that contributor, any other name as someone not in the room", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([HIRED]), {
    "PATCH /api/press-days/7/correction/1/": () => ({}),
  });
  render(<PressDayConsole id={7} />);

  await shown(() => field("Owner for We hired late"));
  type("Owner for We hired late", "Ana");
  await wait(300);
  type("Owner for We hired late", "Dana from finance");
  await wait(300);
  type("Sign to watch for We hired late", "No offer by February");
  await wait(300);
  expect(sent(calls, "/api/press-days/7/correction/1/")).toEqual([
    { owner_id: 1 },
    { owner_name: "Dana from finance" },
    { sign: "No offer by February" },
  ]);
});

test("an emptied field is not sent", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([TESTED]), {
    "PATCH /api/press-days/7/correction/2/": () => ({}),
  });
  render(<PressDayConsole id={7} />);

  await shown(() => field("Fix for Nobody tested"));
  type("Fix for Nobody tested", "   ");
  await wait(300);
  expect(sent(calls, "/api/press-days/7/correction/2/")).toEqual([]);
  expect(field("Fix for Nobody tested")).toHaveValue("Test in March");
});

test("until every top item is complete the console shows Not ready to print, naming what's missing", async () => {
  useFakePolling();
  const partly = item(1, "We hired late", { fix: "Hire in January" });
  consoleApi(correcting([partly, TESTED]), {
    "PATCH /api/press-days/7/correction/1/": () => ({
      correction: { working: 1, items: [{ ...partly, owner: "Ana", owner_id: 1, sign: "No offer", missing: [] }, TESTED] },
    }),
  });
  render(<PressDayConsole id={7} />);

  const needed = await shown(() => screen.getByText(/L4 · Not ready to print/));
  expect(needed).toHaveTextContent("Not ready to print: We hired late needs an owner and a sign to watch");
  expect(needed.parentElement).toHaveTextContent("Needed");
  expect(screen.getByRole("button", { name: "Advance to 10 Corrected edition" })).toBeDisabled();

  type("Sign to watch for We hired late", "No offer");
  await wait(300);
  expect(screen.queryByText(/Not ready to print/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Advance to 10 Corrected edition" })).toBeEnabled();
});

test("the facilitator picks which item the screen and phones show", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([HIRED, TESTED]), {
    "PUT /api/press-days/7/correction/working/": () => ({ correction: { working: 2, items: [HIRED, TESTED] } }),
  });
  render(<PressDayConsole id={7} />);

  const lead = await shown(() => screen.getByRole("region", { name: "We hired late" }));
  expect(within(lead).getByText("On the screen and phones")).toBeInTheDocument();
  expect(within(lead).getByText("Lead story")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Show Nobody tested on the screen" }));

  const second = await shown(() => screen.getByRole("region", { name: "Nobody tested" }));
  expect(await shown(() => within(second).getByText("On the screen and phones"))).toBeInTheDocument();
  expect(sent(calls, "/api/press-days/7/correction/working/")).toEqual([{ item: 2 }]);
});

test("with no top items there is nothing to correct and the console can advance at once", async () => {
  useFakePolling();
  consoleApi(correcting([]));
  render(<PressDayConsole id={7} />);

  expect(await shown(() => screen.getByText("Nothing to correct"))).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Advance to 10 Corrected edition" })).toBeEnabled();
  expect(screen.queryByText(/Not ready to print/)).not.toBeInTheDocument();
});

// The screen and phones in 08

const SCREEN: ScreenState = {
  decision_name: "Launch in April",
  edition_date: "2027-04-01",
  story: "We ship on the first.",
  join_code: "ABC234",
  phase: phase("08"),
  seconds_left: null,
  phase_clock: null,
  here: 2,
  round: null,
  board: null,
  vote: null,
  correction: { working: 1, items: [HIRED, TESTED] },
  closing: null,
};

function screenApi(state: ScreenState) {
  visit("/screen/tok/");
  const server = { state };
  stubApi({ "GET /api/screen/tok/": () => Response.json(server.state) });
  return server;
}

test("the screen shows the working item and follows each change within a second", async () => {
  useFakePolling();
  const server = screenApi(SCREEN);
  render(<SharedScreen token="tok" />);

  expect(await shown(() => screen.getByRole("heading", { name: "We hired late" }))).toBeInTheDocument();
  expect(screen.getByRole("list", { name: "Pieces in We hired late" })).toHaveTextContent(
    "Ben: We hired late, said Ben",
  );
  expect(screen.queryByRole("heading", { name: "Nobody tested" })).not.toBeInTheDocument();

  server.state = { ...SCREEN, correction: { working: 2, items: [HIRED, TESTED] } };
  await wait(1000);
  expect(screen.getByRole("heading", { name: "Nobody tested" })).toBeInTheDocument();
  const fixes = screen.getByLabelText("Correction for Nobody tested");
  expect(fixes).toHaveTextContent("FixTest in March");
  expect(fixes).toHaveTextContent("OwnerBen");
  expect(fixes).toHaveTextContent("Sign to watchNo test plan by March 1");

  server.state = {
    ...SCREEN,
    correction: { working: 2, items: [HIRED, { ...TESTED, fix: "Test in February" }] },
  };
  await wait(1000);
  expect(screen.getByText("Test in February")).toBeInTheDocument();
});

const BENS_PHONE: JoinedPhoneState = {
  removed: false,
  id: 2,
  join_code: "ABC234",
  name: "Ben",
  rejoin_code: "K7M4QZ",
  decision_name: "Launch in April",
  edition_date: "2027-04-01",
  story: "We ship on the first.",
  phase: phase("08"),
  seconds_left: null,
  phase_clock: null,
  prompt_at_seconds_left: 150,
  confidence_sealed: true,
  confidence_count: null,
  owner: false,
  round: null,
  question: null,
  vote: null,
  correction: { working: 2, items: [HIRED, TESTED] },
  closing: null,
  notes: [],
};

beforeEach(() => visit("/join/"));

test("the phone follows along with the working item, read-only", async () => {
  useFakePolling();
  phoneApi(BENS_PHONE);
  render(<Phone />);

  expect(await shown(() => screen.getByText("Follow along"))).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Nobody tested" })).toBeInTheDocument();
  expect(screen.getByText("No test plan by March 1")).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.getByText("Read-only. Ideas? Say them out loud; the facilitator captures them.")).toBeInTheDocument();
});

// Closing answers on the phone

const NOT_ANCHORED = "Your earlier answer isn't shown, so it can't anchor you.";
const ON_THE_RECORD = "On the record: shown on the shared screen.";

const ASKING: PhoneClosing = {
  printed: false,
  call: null,
  totals: null,
  ask_confidence: true,
  confidence_sealed: false,
  said_sealed: false,
  call_made: null,
};

function closingPhone(closing: Partial<PhoneClosing> = {}, changes: Partial<JoinedPhoneState> = {}): JoinedPhoneState {
  return { ...BENS_PHONE, phase: phase("10"), closing: { ...ASKING, ...closing }, ...changes };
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

test("the owner's phone asks for the call, in plain words, once", async () => {
  useFakePolling();
  const calls = phoneApi(closingPhone({ call_made: false }, { owner: true }), {
    "POST /api/phone/owners-call/": () => closingPhone({ call_made: true }, { owner: true }),
  });
  render(<Phone />);

  await shown(() => screen.getByText("Your call, as the owner"));
  expect(screen.getByText(ON_THE_RECORD)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Go ahead with the corrections" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Rethink the decision" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Hold until the corrections are in" }));

  expect(await shown(() => screen.getByText("Your call is in"))).toBeInTheDocument();
  expect(screen.queryByText(ON_THE_RECORD)).not.toBeInTheDocument();
  expect(sent(calls, "/api/phone/owners-call/")).toEqual([{ call: "hold" }]);
});

test("no phone but the owner's is asked for the call", async () => {
  useFakePolling();
  phoneApi(closingPhone());
  render(<Phone />);

  await shown(() => screen.getByText("Two private questions."));
  expect(screen.queryByText("Your call, as the owner")).not.toBeInTheDocument();
  expect(screen.queryByText(ON_THE_RECORD)).not.toBeInTheDocument();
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
};

const TOTALS: Closing["totals"] = {
  confidence: { before: "71", after: "52", scale: 100 },
  said_everything: { average: "3.8", yes: null, of: 5 },
};

/** Printed before confidence was a percent: 1-5 averages and a yes count. */
const OLD_TOTALS: Closing["totals"] = {
  confidence: { before: "3.4", after: "2.9", scale: 5 },
  said_everything: { average: null, yes: 3, of: 5 },
};

const PRINTED: Closing = { printed: true, call: "go", totals: TOTALS };

test("the console counts answers, never what, and prints the corrected edition", async () => {
  useFakePolling();
  const done = { correction: { working: 2, items: [TESTED] } as Correction<ConsoleCorrectionItem> };
  const { calls } = consoleApi(
    { phase: phase("10"), contributors: ROOM, ...done, closing: COUNTS },
    { "POST /api/press-days/7/close/": () => ({ closing: { ...COUNTS, ...PRINTED } }) },
  );
  render(<PressDayConsole id={7} />);

  const answers = await shown(() => screen.getByRole("list", { name: "Answers in" }));
  expect(answers).toHaveTextContent("Closing confidence2 of 5");
  expect(answers).toHaveTextContent("Said everything?3 of 6");
  expect(answers).toHaveTextContent("The owner's callMade");
  const print = screen.getByRole("button", { name: "Print the corrected edition" });
  expect(print).toHaveClass("ae-btn-primary");
  fireEvent.click(print);

  const edition = await shown(() => screen.getByRole("article", { name: "Corrected edition" }));
  expect(within(edition).getByText("71% before, 52% after")).toBeInTheDocument();
  expect(within(edition).getByText("Test in March")).toBeInTheDocument();
  expect(sent(calls, "/api/press-days/7/close/")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Print the corrected edition" })).not.toBeInTheDocument();
});

test("after printing the screen shows the corrected edition", async () => {
  useFakePolling();
  screenApi({ ...SCREEN, phase: phase("10"), closing: PRINTED });
  render(<SharedScreen token="tok" />);

  const edition = await shown(() => screen.getByRole("article", { name: "Corrected edition" }));
  expect(screen.getByText("Thursday, April 1, 2027")).toBeInTheDocument();
  const struck = within(edition).getByText("Launch in April fails");
  expect(struck.tagName).toBe("DEL");
  const revised = within(edition).getByRole("heading", { name: "Plan revised before launch" });
  expect(revised.compareDocumentPosition(struck) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(edition).getByText("Go ahead with the corrections")).toBeInTheDocument();
  expect(within(edition).getByLabelText("Correction for We hired late")).toHaveTextContent("FixNot yet");
  expect(within(edition).getByLabelText("Correction for Nobody tested")).toHaveTextContent(
    "FixTest in MarchOwnerBenSign to watchNo test plan by March 1",
  );
  const totals = within(edition).getByRole("region", { name: "Room totals" });
  expect(totals).toHaveTextContent("Confidence71% before, 52% after");
  expect(totals).toHaveTextContent("Said everything?3.8 of 5");
  expect(totals).toHaveTextContent("Nobody sees your number. The room sees only the total.");
});

test("an edition printed on the old scales keeps its 1-5 averages and yes count", async () => {
  useFakePolling();
  screenApi({ ...SCREEN, phase: phase("10"), closing: { ...PRINTED, totals: OLD_TOTALS } });
  render(<SharedScreen token="tok" />);

  const totals = await shown(() => screen.getByRole("region", { name: "Room totals" }));
  expect(totals).toHaveTextContent("Confidence3.4 before, 2.9 after");
  expect(totals).toHaveTextContent("Said everything?3 of 5 said yes");
});

test("a total over too few people, and no call, say so on the edition", async () => {
  useFakePolling();
  screenApi({
    ...SCREEN,
    phase: phase("10"),
    closing: { printed: true, call: null, totals: { confidence: null, said_everything: null } },
  });
  render(<SharedScreen token="tok" />);

  const edition = await shown(() => screen.getByRole("article", { name: "Corrected edition" }));
  expect(within(edition).getByText("The owner hasn't made the call")).toBeInTheDocument();
  expect(within(edition).getAllByText("Too few answers to show")).toHaveLength(2);
});

test("once printed a phone that hadn't answered stops asking and shows the edition", async () => {
  useFakePolling();
  const items: CorrectionItem[] = [TESTED];
  phoneApi(closingPhone({ ...PRINTED }, { correction: { working: 2, items } }));
  render(<Phone />);

  const edition = await shown(() => screen.getByRole("article", { name: "Corrected edition" }));
  expect(within(edition).getByText("3.8 of 5")).toBeInTheDocument();
  expect(within(edition).getByText("No test plan by March 1")).toBeInTheDocument();
  expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Seal my answers" })).not.toBeInTheDocument();
});

test("a read-only correction shows each item's fix, owner and sign as text, and no controls", () => {
  render(
    <ConsoleCorrection
      correction={{ working: 1, items: [HIRED, TESTED] }}
      contributors={ROOM}
      onSave={vi.fn()}
      onWorkOn={vi.fn()}
      readOnly
    />,
  );

  expect(screen.getByLabelText("Correction for Nobody tested")).toHaveTextContent(
    "FixTest in MarchOwnerBenSign to watchNo test plan by March 1",
  );
  expect(screen.getByLabelText("Correction for We hired late")).toHaveTextContent("Not yet");
  expect(screen.getByRole("list", { name: "Pieces in We hired late" })).toBeInTheDocument();
  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(screen.queryAllByRole("textbox")).toEqual([]);
  expect(screen.queryAllByRole("combobox")).toEqual([]);
  expect(screen.queryByText("On the screen and phones")).not.toBeInTheDocument();
  expect(screen.queryByText(ONE_OWNER)).not.toBeInTheDocument();
});
