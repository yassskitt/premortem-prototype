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
  { id: 1, name: "Ana", email: "ana@example.com", joined_late: false, removed: false, late_acknowledged: false, locked: false, owner: true, notes: 2, notes_written: 2, notes_since_prompt: null, confidence_sealed: true },
  { id: 2, name: "Ben", email: "ben@example.com", joined_late: false, removed: false, late_acknowledged: false, locked: false, owner: false, notes: 1, notes_written: 1, notes_since_prompt: null, confidence_sealed: true },
];

function item(id: number, title: string, changes: Partial<ConsoleCorrectionItem> = {}): ConsoleCorrectionItem {
  const filled = { fix: "", accepted: false, owner: "", owner_id: null, sign: "", votes: 0, ...changes };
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

const FIX = "What we'll do differently";
const REASON = "Why we accept this risk";
const LATE = item(3, "The lease ran late", {
  fix: "Sign by June",
  accepted: true,
  owner: "Dee",
});

test("a correction field saves 300 ms after typing stops, one field at a time", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([HIRED, TESTED]), {
    "PATCH /api/press-days/7/correction/1/": (body) => ({
      correction: {
        working: 1,
        items: [item(1, "We hired late", body as Partial<ConsoleCorrectionItem>), TESTED],
      },
    }),
  });
  render(<PressDayConsole id={7} />);

  await shown(() => field(FIX));
  expect(screen.getAllByText(ONE_OWNER)).toHaveLength(1);
  fireEvent.focus(field(FIX));
  type(FIX, "Hire");
  await wait(200);
  type(FIX, "Hire in January ");
  await wait(299);
  expect(sent(calls, "/api/press-days/7/correction/1/")).toEqual([]);
  await wait(1);
  expect(sent(calls, "/api/press-days/7/correction/1/")).toEqual([{ fix: "Hire in January" }]);
  // What's typed stays while the field is in use, though polls bring the saved value.
  await wait(1000);
  expect(field(FIX)).toHaveValue("Hire in January ");
  fireEvent.blur(field(FIX));
  expect(field(FIX)).toHaveValue("Hire in January");
});

test("an owner named in the room is saved as that contributor, any other name as someone not in the room", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([HIRED]), {
    "PATCH /api/press-days/7/correction/1/": () => ({}),
  });
  render(<PressDayConsole id={7} />);

  await shown(() => field("Owner"));
  type("Owner", "Ana");
  await wait(300);
  type("Owner", "Dana from finance");
  await wait(300);
  type("Sign to watch", "No offer by February");
  await wait(300);
  expect(sent(calls, "/api/press-days/7/correction/1/")).toEqual([
    { owner_id: 1 },
    { owner_name: "Dana from finance" },
    { sign: "No offer by February" },
  ]);
});

test("moving to the next item before a field saves still saves what was typed", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([HIRED, TESTED]), {
    "PATCH /api/press-days/7/correction/1/": () => ({}),
    "PUT /api/press-days/7/correction/working/": () => ({ correction: { working: 2, items: [HIRED, TESTED] } }),
  });
  render(<PressDayConsole id={7} />);

  await shown(() => field(FIX));
  fireEvent.focus(field(FIX));
  type(FIX, "Hire in January");
  await wait(100);
  fireEvent.blur(field(FIX));
  fireEvent.click(screen.getByRole("button", { name: "Next item" }));
  await shown(() => screen.getByRole("region", { name: "Nobody tested" }));
  await wait(1000);
  expect(sent(calls, "/api/press-days/7/correction/1/")).toEqual([{ fix: "Hire in January" }]);
});

test("an emptied field is not sent", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([TESTED]), {
    "PATCH /api/press-days/7/correction/2/": () => ({}),
  });
  render(<PressDayConsole id={7} />);

  await shown(() => field(FIX));
  type(FIX, "   ");
  await wait(300);
  expect(sent(calls, "/api/press-days/7/correction/2/")).toEqual([]);
  expect(field(FIX)).toHaveValue("Test in March");
});

test("only the working item's editor shows, with its rank, votes, labels and placeholders", async () => {
  useFakePolling();
  consoleApi(
    correcting([
      { ...HIRED, votes: 5 },
      { ...TESTED, votes: 3 },
    ]),
  );
  render(<PressDayConsole id={7} />);

  const editor = await shown(() => screen.getByRole("region", { name: "We hired late" }));
  expect(editor).toHaveTextContent("The lead · 5 votes");
  expect(within(editor).getByRole("heading", { name: "We hired late" })).toBeInTheDocument();
  expect(within(editor).getByRole("list", { name: "Pieces in We hired late" })).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Nobody tested" })).not.toBeInTheDocument();
  expect(field(FIX)).toHaveAttribute("placeholder", "A concrete change to the plan, not “communicate better”");
  expect(field("Owner")).toHaveAttribute("placeholder", "Choose a named owner…");
  expect(field("Owner")).toHaveAccessibleDescription(ONE_OWNER);
  expect(within(editor).getByRole("heading", { name: "Signs to watch" })).toBeInTheDocument();
  expect(field("Sign to watch")).toHaveAttribute("placeholder", "We'd know it's happening when…");
  expect(screen.queryByRole("button", { name: /on the screen/ })).not.toBeInTheDocument();
  for (const name of ["Fix it", "Accept the risk", "Previous", "Next item"]) {
    const control = within(editor).getByRole(name.includes("risk") || name === "Fix it" ? "radio" : "button", { name });
    expect(control).not.toHaveClass("ae-btn-primary");
  }
  expect(screen.getAllByRole("button").filter((b) => b.classList.contains("ae-btn-primary"))).toEqual([
    screen.getByRole("button", { name: "Advance to 10 Corrected edition" }),
  ]);
});

test("Fix it or Accept the risk saves accepted and relabels the text, keeping what was typed", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([TESTED]), {
    "PATCH /api/press-days/7/correction/2/": (body) => ({
      correction: { working: 2, items: [{ ...TESTED, ...(body as object) }] },
    }),
  });
  render(<PressDayConsole id={7} />);

  const response = await shown(() => screen.getByRole("radiogroup", { name: "Response" }));
  const fix = within(response).getByRole("radio", { name: "Fix it" });
  const accept = within(response).getByRole("radio", {
    name: "Accept the risk",
  });
  expect(fix).toHaveAttribute("aria-checked", "true");
  expect(accept).toHaveAttribute("aria-checked", "false");
  fireEvent.click(fix);
  fireEvent.click(accept);

  await shown(() => field(REASON));
  expect(accept).toHaveAttribute("aria-checked", "true");
  expect(field(REASON)).toHaveValue("Test in March");
  expect(field(REASON)).toHaveAttribute(
    "placeholder",
    "e.g. Preventing it costs more than it would if it happened, because…",
  );
  expect(screen.queryByLabelText(FIX)).not.toBeInTheDocument();
  expect(sent(calls, "/api/press-days/7/correction/2/")).toEqual([{ accepted: true }]);
});

test("Previous and Next item set the working item and stop at each end", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([HIRED, TESTED, LATE]), {
    "PUT /api/press-days/7/correction/working/": (body) => ({
      correction: {
        working: (body as { item: number }).item,
        items: [HIRED, TESTED, LATE],
      },
    }),
  });
  render(<PressDayConsole id={7} />);

  await shown(() => screen.getByRole("region", { name: "We hired late" }));
  expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Next item" }));
  const second = await shown(() => screen.getByRole("region", { name: "Nobody tested" }));
  expect(second).toHaveTextContent("No. 2");
  fireEvent.click(screen.getByRole("button", { name: "Next item" }));
  await shown(() => screen.getByRole("region", { name: "The lease ran late" }));
  expect(screen.getByRole("button", { name: "Next item" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  await shown(() => screen.getByRole("region", { name: "Nobody tested" }));
  expect(sent(calls, "/api/press-days/7/correction/working/")).toEqual([{ item: 2 }, { item: 3 }, { item: 2 }]);
});

test("with one top item Previous and Next are both disabled", async () => {
  useFakePolling();
  consoleApi(correcting([HIRED]));
  render(<PressDayConsole id={7} />);

  await shown(() => screen.getByRole("region", { name: "We hired late" }));
  expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Next item" })).toBeDisabled();
  expect(screen.getByRole("complementary", { name: "Before we go to print" })).toHaveTextContent(
    "0/1 top items complete",
  );
});

test("Before we go to print counts complete items and marks what each has", async () => {
  useFakePolling();
  const reasonless = item(4, "Prices changed", {
    accepted: true,
    owner: "Ana",
    owner_id: 1,
  });
  consoleApi(correcting([HIRED, TESTED, reasonless]));
  render(<PressDayConsole id={7} />);

  const panel = await shown(() => screen.getByRole("complementary", { name: "Before we go to print" }));
  expect(panel).toHaveTextContent("Before we go to print");
  expect(panel).toHaveTextContent("1/3 top items complete");
  const rows = within(panel)
    .getAllByRole("listitem")
    .filter((li) => li.querySelector("ul"));
  expect(rows.map((r) => r.textContent)).toEqual([
    "1 · We hired late○ Fix○ Owner○ Sign to watch",
    "2 · Nobody tested✓ Fix✓ Owner✓ Sign to watch",
    "3 · Prices changed○ Risk accepted✓ Owner○ Sign to watch",
  ]);
  expect(panel).toHaveTextContent(
    "The corrected edition prints only when each top item has a fix or an accepted risk, a named owner and a sign to watch.",
  );
});

test("until every top item is complete the console shows Not ready to print, naming what's missing", async () => {
  useFakePolling();
  const partly = item(1, "We hired late", { fix: "Hire in January" });
  const accepting = item(3, "The lease ran late", {
    accepted: true,
    owner: "Dee",
  });
  consoleApi(correcting([partly, TESTED, accepting]), {
    "PATCH /api/press-days/7/correction/1/": () => ({
      correction: {
        working: 1,
        items: [
          {
            ...partly,
            owner: "Ana",
            owner_id: 1,
            sign: "No offer",
            missing: [],
          },
          TESTED,
          LATE,
        ],
      },
    }),
  });
  render(<PressDayConsole id={7} />);

  const banner = await shown(() => screen.getByRole("region", { name: "Live checks" }));
  expect(within(banner).getByText("Needed")).toHaveClass("ae-chip-needed");
  expect(within(banner).getByText("L4")).toBeInTheDocument();
  expect(within(banner).getByText("Not ready to print: 1 · We hired late needs an owner and a sign to watch")).toBeInTheDocument();
  expect(
    within(banner).getByText("Every top item needs a fix or an accepted risk, an owner and a sign to watch."),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Advance to 10 Corrected edition" })).toBeDisabled();

  type("Sign to watch", "No offer");
  await wait(300);
  expect(
    within(screen.getByRole("region", { name: "Live checks" })).getByText(
      "Not ready to print: 3 · The lease ran late needs a sign to watch",
    ),
  ).toBeInTheDocument();
});

test("Go to N makes the first incomplete item the working one and focuses its first missing field", async () => {
  useFakePolling();
  const partly = item(1, "We hired late", { fix: "Hire in January" });
  const { calls } = consoleApi(correcting([partly, TESTED], 2), {
    "PUT /api/press-days/7/correction/working/": () => ({ correction: { working: 1, items: [partly, TESTED] } }),
  });
  render(<PressDayConsole id={7} />);

  const goTo = await shown(() => screen.getByRole("button", { name: "Go to 1" }));
  expect(goTo).toHaveClass("ae-btn-fix");
  fireEvent.click(goTo);
  await wait(0);

  expect(sent(calls, "/api/press-days/7/correction/working/")).toEqual([{ item: 1 }]);
  expect(field("Owner")).toHaveFocus();
  expect(field("Owner")).toHaveAttribute("id", "owner-1");
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
});

test("Go to N on the working item focuses its missing field without moving the room", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([HIRED, TESTED]));
  render(<PressDayConsole id={7} />);

  fireEvent.click(await shown(() => screen.getByRole("button", { name: "Go to 1" })));
  await wait(0);

  expect(sent(calls, "/api/press-days/7/correction/working/")).toEqual([]);
  expect(field(FIX)).toHaveFocus();
});

test("Go to N ends a look back", async () => {
  useFakePolling();
  consoleApi(correcting([HIRED, TESTED]));
  render(<PressDayConsole id={7} />);
  await shown(() => screen.getByRole("button", { name: "Go to 1" }));

  fireEvent.click(screen.getByRole("button", { name: "Look back at 07 Choosing the lead" }));
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Choosing the lead");
  fireEvent.click(screen.getByRole("button", { name: "Go to 1" }));
  await wait(0);

  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The correction");
  expect(field(FIX)).toHaveFocus();
});

test("with no top items there is nothing to correct, no panel, and the console can advance at once", async () => {
  useFakePolling();
  consoleApi(correcting([]));
  render(<PressDayConsole id={7} />);

  expect(await shown(() => screen.getByText("Nothing to correct"))).toBeInTheDocument();
  expect(screen.queryByText("Before we go to print")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Advance to 10 Corrected edition" })).toBeEnabled();
  expect(screen.queryByText(/Not ready to print/)).not.toBeInTheDocument();
});

// The screen and phones in 08

const SCREEN: ScreenState = {
  decision_name: "Launch in April",
  edition_date: "2027-04-01",
  story: "We ship on the first.",
  success: "",
  join_code: "ABC234",
  phase: phase("08"),
  seconds_left: null,
  phase_clock: null,
  writing_seconds: 300,
  prompt_at_seconds_left: 150,
  notes_so_far: null,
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
  expect(screen.getByLabelText("Correction for We hired late")).toHaveTextContent(
    "What we'll do differentlyNot yetOwnerNot yetEarly signsWhat would tell us early that this is happening anyway?",
  );
  expect(screen.queryByRole("heading", { name: "Nobody tested" })).not.toBeInTheDocument();

  server.state = {
    ...SCREEN,
    correction: { working: 2, items: [HIRED, TESTED] },
  };
  await wait(1000);
  expect(screen.getByRole("heading", { name: "Nobody tested" })).toBeInTheDocument();
  expect(screen.getByLabelText("Correction for Nobody tested")).toHaveTextContent(
    "What we'll do differentlyTest in MarchOwnerBenEarly signsNo test plan by March 1",
  );

  server.state = {
    ...SCREEN,
    correction: {
      working: 2,
      items: [HIRED, { ...TESTED, fix: "Test in February", accepted: true }],
    },
  };
  await wait(1000);
  expect(screen.getByLabelText("Correction for Nobody tested")).toHaveTextContent(
    "Why we accept this riskTest in February",
  );
});

test("the screen's rail lists the top items in order, each Done, Now or Next", async () => {
  useFakePolling();
  const server = screenApi({
    ...SCREEN,
    correction: { working: 3, items: [HIRED, TESTED, LATE] },
  });
  render(<SharedScreen token="tok" />);

  const rail = await shown(() => screen.getByRole("complementary", { name: "Corrections in order" }));
  expect(rail).toHaveTextContent("The lead and two more");
  expect(
    within(rail)
      .getAllByRole("listitem")
      .map((li) => li.textContent),
  ).toEqual([
    "The lead We hired lateNext",
    "No. 2 Nobody tested · Owner · BenDone",
    "No. 3 The lease ran late · Owner · DeeNow",
  ]);

  server.state = {
    ...SCREEN,
    correction: { working: 2, items: [HIRED, TESTED] },
  };
  await wait(1000);
  expect(rail).toHaveTextContent("The lead and one more");
  server.state = { ...SCREEN, correction: { working: 1, items: [HIRED] } };
  await wait(1000);
  expect(within(rail).getByText("The lead", { selector: ".ae-kicker" })).toBeInTheDocument();
});

test("with no top items the screen has nothing to correct and no rail", async () => {
  useFakePolling();
  screenApi({ ...SCREEN, correction: { working: null, items: [] } });
  render(<SharedScreen token="tok" />);

  expect(await shown(() => screen.getByText("Nothing to correct"))).toBeInTheDocument();
  expect(screen.queryByRole("complementary", { name: "Corrections in order" })).not.toBeInTheDocument();
});

const BENS_PHONE: JoinedPhoneState = {
  removed: false,
  id: 2,
  joined_late: false,
  waiting: false,
  join_code: "ABC234",
  name: "Ben",
  rejoin_code: "K7M4QZ",
  decision_name: "Launch in April",
  edition_date: "2027-04-01",
  story: "We ship on the first.",
  success: "",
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

test("the phone lists every top item in order, tagged, read-only", async () => {
  useFakePolling();
  phoneApi({
    ...BENS_PHONE,
    correction: { working: 2, items: [HIRED, TESTED, LATE] },
  });
  render(<Phone />);

  expect(await shown(() => screen.getByText("Follow along"))).toBeInTheDocument();
  expect(screen.getByText("A fix and an owner on each.")).toBeInTheDocument();
  const items = within(screen.getByRole("list", { name: "Corrections in order" })).getAllByRole("listitem");
  expect(items.map((li) => li.getAttribute("aria-label"))).toEqual([
    "We hired late",
    "Nobody tested",
    "The lease ran late",
  ]);
  expect(items[0]).toHaveTextContent("The lead · Next");
  expect(within(items[0]!).getByLabelText("Correction for We hired late")).toHaveTextContent(
    "What we'll do differentlyNot yetOwnerNot yetSign to watchNo sign to watch yet. What would tell us early?",
  );
  expect(items[1]).toHaveTextContent("No. 2 · Now");
  expect(items[1]).toHaveTextContent("No test plan by March 1");
  expect(items[2]).toHaveTextContent("No. 3 · Next");
  expect(items[2]).toHaveTextContent("Why we accept this riskSign by June");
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
  screenApi({
    ...SCREEN,
    phase: phase("10"),
    closing: PRINTED,
    correction: { working: null, items: [HIRED, TESTED, LATE] },
  });
  render(<SharedScreen token="tok" />);

  const edition = await shown(() => screen.getByRole("article", { name: "Corrected edition" }));
  expect(screen.getByText("Thursday, April 1, 2027")).toBeInTheDocument();
  const struck = within(edition).getByText("Launch in April fails");
  expect(struck.tagName).toBe("DEL");
  const revised = within(edition).getByRole("heading", { name: "Plan revised before launch" });
  expect(revised.compareDocumentPosition(struck) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(edition).getByText("Go ahead with the corrections")).toBeInTheDocument();
  expect(within(edition).getByLabelText("Correction for We hired late")).toHaveTextContent(
    "What we'll do differentlyNot yet",
  );
  expect(within(edition).getByLabelText("Correction for Nobody tested")).toHaveTextContent(
    "What we'll do differentlyTest in MarchOwnerBenSign to watchNo test plan by March 1",
  );
  expect(within(edition).getByLabelText("Correction for The lease ran late")).toHaveTextContent(
    "Why we accept this riskSign by June",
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
      correction={{ working: 1, items: [HIRED, TESTED, LATE] }}
      contributors={ROOM}
      onSave={vi.fn()}
      onWorkOn={vi.fn()}
      readOnly
    />,
  );

  expect(screen.getByLabelText("Correction for Nobody tested")).toHaveTextContent(
    "What we'll do differentlyTest in MarchOwnerBenSign to watchNo test plan by March 1",
  );
  expect(screen.getByLabelText("Correction for The lease ran late")).toHaveTextContent(
    "Why we accept this riskSign by June",
  );
  expect(screen.getByLabelText("Correction for We hired late")).toHaveTextContent("Not yet");
  expect(screen.getByRole("region", { name: "We hired late" })).toHaveTextContent("The lead");
  expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
  expect(screen.queryByText("Before we go to print")).not.toBeInTheDocument();
  expect(screen.getByRole("list", { name: "Pieces in We hired late" })).toBeInTheDocument();
  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(screen.queryAllByRole("textbox")).toEqual([]);
  expect(screen.queryAllByRole("combobox")).toEqual([]);
  expect(screen.queryByText("On the screen and phones")).not.toBeInTheDocument();
  expect(screen.queryByText(ONE_OWNER)).not.toBeInTheDocument();
});
