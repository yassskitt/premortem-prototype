import { fireEvent, render, screen, within } from "@testing-library/react";

import type { Closing, ConsoleClosing, ConsoleCorrectionItem, Correction, CorrectionItem, JoinedPhoneState, PhoneClosing } from "../../api";
import { PressDayConsole } from "../../Console";
import { Phone } from "../../Phone";
import { SharedScreen } from "../../SharedScreen";
import {
  BENS_PHONE_IN_08,
  CONSOLE_ROOM,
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


afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

beforeEach(() => visit("/join/"));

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
  const done = { correction: { working: 2, items: [ITEM_TESTED] } as Correction<ConsoleCorrectionItem> };
  const { calls } = consoleApi(
    { phase: phase("10"), contributors: CONSOLE_ROOM, ...done, closing: COUNTS },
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
  visitScreen({
    ...SCREEN_IN_08,
    phase: phase("10"),
    closing: PRINTED,
    correction: { working: null, items: [ITEM_HIRED, ITEM_TESTED, ITEM_LATE] },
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
  visitScreen({ ...SCREEN_IN_08, phase: phase("10"), closing: { ...PRINTED, totals: OLD_TOTALS } });
  render(<SharedScreen token="tok" />);

  const totals = await shown(() => screen.getByRole("region", { name: "Room totals" }));
  expect(totals).toHaveTextContent("Confidence3.4 before, 2.9 after");
  expect(totals).toHaveTextContent("Said everything?3 of 5 said yes");
});

test("a total over too few people, and no call, say so on the edition", async () => {
  useFakePolling();
  visitScreen({
    ...SCREEN_IN_08,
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
  const items: CorrectionItem[] = [ITEM_TESTED];
  phoneApi(closingPhone({ ...PRINTED }, { correction: { working: 2, items } }));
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
