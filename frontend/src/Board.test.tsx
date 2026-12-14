import { fireEvent, render, screen, within } from "@testing-library/react";

import type { Board, BoardItem, BoardQuestion, ConsoleBoardPiece, JoinedPhoneState, ScreenPiece, ScreenState } from "./api";
import { ConsoleBoard } from "./Board";
import { PressDayConsole } from "./Console";
import { POLL_MS } from "./poll";
import { Phone } from "./Phone";
import { SharedScreen } from "./SharedScreen";
import { consoleApi, phase, phoneApi, shown, stubApi, useFakePolling, visit, wait } from "./testApi";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// The console

function piece(id: number, speaker: string, text: string, changes: Partial<ConsoleBoardPiece> = {}): ConsoleBoardPiece {
  return { id, speaker, text, also_said: [], questions: [], ...changes };
}

const B1 = piece(20, "Ben", "We hired late", { also_said: [{ name: "Cy", text: "Late hires" }] });
const A1 = piece(21, "Ana", "Nobody tested");
const A2 = piece(22, "Ana", "No budget");

const HIRED: BoardItem<ConsoleBoardPiece> = { id: 1, title: "We hired late", pieces: [B1] };
const TESTED: BoardItem<ConsoleBoardPiece> = { id: 2, title: "Nobody tested", pieces: [A1] };
const BUDGET: BoardItem<ConsoleBoardPiece> = { id: 3, title: "No budget", pieces: [A2] };

/** Three items of one piece each, at version 4. */
const BOARD: Board<ConsoleBoardPiece> = { version: 4, items: [HIRED, TESTED, BUDGET] };

/** The board with these questions on B1. */
function asked(questions: BoardQuestion[]): Board<ConsoleBoardPiece> {
  return { ...BOARD, items: [{ ...HIRED, pieces: [{ ...B1, questions }] }, TESTED, BUDGET] };
}

function onBoard(board: Board<ConsoleBoardPiece> = BOARD) {
  return { phase: phase("06b"), board };
}

function sent(calls: { url: string; method: string; body: unknown }[], url: string) {
  return calls.filter((c) => c.url === url && c.method !== "GET").map((c) => c.body);
}

test("the console shows the board as columns with already-said notes and Advance as the accent action", async () => {
  useFakePolling();
  consoleApi(onBoard());
  render(<PressDayConsole id={7} />);

  const board = await shown(() => screen.getByRole("list", { name: "Board" }));
  const columns = within(board).getAllByRole("heading");
  expect(columns.map((h) => h.textContent)).toEqual(["We hired late", "Nobody tested", "No budget"]);
  expect(screen.getByRole("list", { name: "Already said by others: We hired late" })).toHaveTextContent(
    "Cy: Late hires",
  );
  const advance = screen.getByRole("button", { name: "Advance to 07 Choosing the lead" });
  expect(screen.getAllByRole("button").filter((b) => b.classList.contains("ae-btn-primary"))).toEqual([advance]);
  // A piece alone in its item can't be kept separate.
  expect(screen.queryByRole("button", { name: /Keep separate/ })).not.toBeInTheDocument();
  expect(screen.getByText("Questions clarify. They don't debate whether a reason counts.")).toBeInTheDocument();
});

test("merge sends the selected items in board order with the board's version", async () => {
  useFakePolling();
  const { calls } = consoleApi(onBoard(), {
    "POST /api/press-days/7/board/merge/": () => ({
      board: {
        version: 5,
        items: [
          { id: 1, title: "We hired late", pieces: [B1, A2] },
          { id: 2, title: "Nobody tested", pieces: [A1] },
        ],
      },
    }),
  });
  render(<PressDayConsole id={7} />);

  const merge = await shown(() => screen.getByRole("button", { name: "Merge selected" }));
  expect(merge).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: "Select No budget" }));
  expect(merge).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: "Select We hired late" }));
  fireEvent.click(merge);

  expect(await shown(() => screen.getByRole("list", { name: "Pieces: We hired late" }))).toHaveTextContent(
    "No budget",
  );
  expect(sent(calls, "/api/press-days/7/board/merge/")).toEqual([{ version: 4, items: [1, 3] }]);
  expect(screen.getByRole("checkbox", { name: "Select We hired late" })).not.toBeChecked();
});

test("keep separate takes a piece out of its group", async () => {
  useFakePolling();
  const grouped = { version: 5, items: [{ id: 1, title: "We hired late", pieces: [B1, A2] }] };
  const { calls } = consoleApi(onBoard(grouped), {
    "POST /api/press-days/7/board/split/": () => ({
      board: {
        version: 6,
        items: [
          { id: 1, title: "We hired late", pieces: [B1] },
          { id: 4, title: "No budget", pieces: [A2] },
        ],
      },
    }),
  });
  render(<PressDayConsole id={7} />);

  fireEvent.click(await shown(() => screen.getByRole("button", { name: "Keep separate: No budget" })));
  expect(await shown(() => screen.getByRole("list", { name: "Pieces: No budget" }))).toBeInTheDocument();
  expect(sent(calls, "/api/press-days/7/board/split/")).toEqual([{ version: 5, piece: 22 }]);
});

test("an item is retitled", async () => {
  useFakePolling();
  const { calls } = consoleApi(onBoard(), {
    "PATCH /api/press-days/7/board/items/2/": () => ({
      board: { version: 5, items: [HIRED, { ...TESTED, title: "No QA" }, BUDGET] },
    }),
  });
  render(<PressDayConsole id={7} />);

  fireEvent.click(await shown(() => screen.getByRole("button", { name: "Retitle Nobody tested" })));
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "No QA" } });
  fireEvent.click(screen.getByRole("button", { name: "Save title" }));

  expect(await shown(() => screen.getByRole("heading", { name: "No QA" }))).toBeInTheDocument();
  expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
  expect(sent(calls, "/api/press-days/7/board/items/2/")).toEqual([{ version: 4, title: "No QA" }]);
});

test("the facilitator asks an author, and sees the question and answer under the piece", async () => {
  useFakePolling();
  const { server, calls } = consoleApi(onBoard(), {
    "POST /api/press-days/7/board/questions/": () => ({
      board: asked([{ id: 9, text: "How late?", answer: null, closed: false }]),
    }),
  });
  render(<PressDayConsole id={7} />);

  fireEvent.click(await shown(() => screen.getByRole("button", { name: "Ask about: We hired late" })));
  fireEvent.change(screen.getByLabelText("Ask Ben about this piece"), { target: { value: "How late?" } });
  fireEvent.click(screen.getByRole("button", { name: "Send question" }));

  const questions = await shown(() => screen.getByRole("list", { name: "Questions: We hired late" }));
  expect(questions).toHaveTextContent("How late?");
  expect(questions).toHaveTextContent("Waiting for an answer");
  expect(sent(calls, "/api/press-days/7/board/questions/")).toEqual([{ piece: 20, question: "How late?" }]);

  // The author answers from their phone; the next poll brings it.
  server.state = { ...server.state, board: asked([{ id: 9, text: "How late?", answer: "Three months", closed: false }]) };
  await wait(500);
  expect(await shown(() => screen.getByRole("list", { name: "Questions: We hired late" }))).toHaveTextContent(
    "Answer: Three months",
  );
});

test("a question closed unanswered says so", async () => {
  useFakePolling();
  const closed = { id: 9, text: "How late?", answer: null, closed: true };
  consoleApi(onBoard(asked([closed])));
  render(<PressDayConsole id={7} />);

  expect(await shown(() => screen.getByRole("list", { name: "Questions: We hired late" }))).toHaveTextContent(
    "Unanswered",
  );
});

test("a write refused because the board changed in another tab reloads the board at once", async () => {
  // Date too, so the test can tell a reload at the refusal from the next poll.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const changed = { version: 5, items: [{ id: 1, title: "Hiring", pieces: [B1, A1] }, BUDGET] };
  let refusedAt = 0;
  const loadedAt: number[] = [];
  const { server } = consoleApi(onBoard(), {
    "GET /api/press-days/7/": () => {
      loadedAt.push(Date.now());
      return {};
    },
    "POST /api/press-days/7/board/merge/": () => {
      // Another tab merged first.
      server.state = { ...server.state, board: changed };
      refusedAt = Date.now();
      return Response.json({ error: "The board has changed since you loaded it." }, { status: 409 });
    },
  });
  render(<PressDayConsole id={7} />);

  fireEvent.click(await shown(() => screen.getByRole("checkbox", { name: "Select We hired late" })));
  fireEvent.click(screen.getByRole("checkbox", { name: "Select Nobody tested" }));
  fireEvent.click(screen.getByRole("button", { name: "Merge selected" }));

  expect(await shown(() => screen.getByRole("alert"))).toHaveTextContent("The board has changed since you loaded it.");
  expect(await shown(() => screen.getByRole("heading", { name: "Hiring" }))).toBeInTheDocument();
  // Loaded after the refusal and before the next poll was due.
  const reloadedAt = loadedAt.find((t) => t >= refusedAt);
  expect(reloadedAt).toBeLessThan((loadedAt[0] ?? 0) + POLL_MS);
});

test("with nothing shared the console says so and can still advance", async () => {
  useFakePolling();
  consoleApi(onBoard({ version: 0, items: [] }));
  render(<PressDayConsole id={7} />);

  expect(await shown(() => screen.getByText("Nothing was shared on the record"))).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Advance to 07 Choosing the lead" })).toBeEnabled();
});

// The phone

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
  phase: phase("06b"),
  seconds_left: null,
  phase_clock: null,
  prompt_at_seconds_left: 150,
  confidence_sealed: true,
  confidence_count: null,
  owner: false,
  round: null,
  question: null,
  vote: null,
  correction: null,
  closing: null,
  notes: [],
};

const MERGED = "Merged reasons keep your name and their +1s. Choosing the lead is next.";

const QUESTION = { id: 9, piece: "We hired late", text: "How late?" };

beforeEach(() => visit("/join/"));

test("without a question the phone says the facilitator is putting the pieces together", async () => {
  useFakePolling();
  phoneApi(BENS_PHONE);
  render(<Phone />);

  expect(await shown(() => screen.getByText("The facilitator is putting the pieces together."))).toBeInTheDocument();
  expect(screen.queryByLabelText("Your answer")).not.toBeInTheDocument();
  expect(screen.getByText("Rejoin code: K7M4QZ")).toBeInTheDocument();
  expect(screen.getByText(MERGED)).toBeInTheDocument();
});

test("the phone shows the facilitator's question about a piece and sends the answer", async () => {
  useFakePolling();
  const calls = phoneApi(
    { ...BENS_PHONE, question: QUESTION },
    { "POST /api/phone/questions/9/answer/": () => BENS_PHONE },
  );
  render(<Phone />);

  expect(await shown(() => screen.getByText("The facilitator asks about your piece:"))).toBeInTheDocument();
  expect(screen.getByText("We hired late")).toHaveClass("ae-piece-quote");
  expect(screen.getByText("How late?")).toBeInTheDocument();
  expect(screen.queryByText(MERGED)).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: "Three months" } });
  fireEvent.click(screen.getByRole("button", { name: "Send answer" }));

  expect(await shown(() => screen.getByText("The facilitator is putting the pieces together."))).toBeInTheDocument();
  expect(calls.find((c) => c.url === "/api/phone/questions/9/answer/")?.body).toEqual({ text: "Three months" });
});

test("an answer that lands as the board is fixed says it wasn't sent, after the phase moves on", async () => {
  useFakePolling();
  const server = { state: { ...BENS_PHONE, question: QUESTION } as JoinedPhoneState };
  stubApi({
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/phone/": () => Response.json(server.state),
    "POST /api/phone/questions/9/answer/": () => {
      server.state = { ...BENS_PHONE, phase: phase("08") };
      return Response.json({ error: "The board is fixed. Your answer wasn't sent." }, { status: 409 });
    },
  });
  render(<Phone />);

  fireEvent.change(await shown(() => screen.getByLabelText("Your answer")), { target: { value: "Three months" } });
  fireEvent.click(screen.getByRole("button", { name: "Send answer" }));
  await wait(500);

  expect(await shown(() => screen.getByRole("heading", { name: "The correction" }))).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("The board is fixed. Your answer wasn't sent.");
});

// The shared screen

test("the screen shows the items as columns under their titles, with speakers and how many also said it", async () => {
  useFakePolling();
  const pieces: ScreenPiece[] = [
    { id: 20, speaker: "Ben", text: "We hired late", also_said: 2 },
    { id: 22, speaker: "Ana", text: "No budget", also_said: 0 },
  ];
  const state: ScreenState = {
    decision_name: "Launch in April",
    edition_date: "2027-04-01",
    story: "We ship on the first.",
    success: "",
    join_code: "ABC234",
    phase: phase("06b"),
    seconds_left: null,
    phase_clock: null,
    writing_seconds: 300,
  prompt_at_seconds_left: 150,
  notes_so_far: null,
    here: 3,
    round: null,
    vote: null,
    correction: null,
    closing: null,
    board: {
      version: 5,
      items: [
        { id: 1, title: "Hiring", pieces },
        { id: 2, title: "Nobody tested", pieces: [{ id: 21, speaker: "Ana", text: "Nobody tested", also_said: 0 }] },
      ],
    },
  };
  stubApi({ "GET /api/screen/tok/": () => Response.json(state) });
  render(<SharedScreen token="tok" />);

  const board = await shown(() => screen.getByRole("list", { name: "Board" }));
  expect(board).toHaveClass("ae-board-lg");
  expect(within(board).getAllByRole("heading").map((h) => h.textContent)).toEqual(["Hiring", "Nobody tested"]);
  const hiring = within(screen.getByRole("list", { name: "Pieces: Hiring" })).getAllByRole("listitem");
  expect(hiring.map((li) => li.textContent)).toEqual(["Ben: We hired lateAlso said by 2", "Ana: No budget"]);
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(
    screen.getByText("The facilitator may ask an author to clarify. Questions only, no debate. Choosing the lead is next."),
  ).toBeInTheDocument();
});

test("a read-only board shows items, pieces, questions and answers, and no controls", () => {
  const answered = { ...B1, questions: [{ id: 5, text: "How late?", answer: "Two months", closed: false }] };
  const grouped = { ...HIRED, pieces: [answered, A1] };
  const actions = { merge: vi.fn(), keepSeparate: vi.fn(), retitle: vi.fn(), ask: vi.fn() };
  render(<ConsoleBoard board={{ version: 4, items: [grouped, BUDGET] }} actions={actions} readOnly />);

  const columns = within(screen.getByRole("list", { name: "Board" })).getAllByRole("heading");
  expect(columns.map((h) => h.textContent)).toEqual(["We hired late", "No budget"]);
  expect(screen.getByRole("list", { name: "Questions: We hired late" })).toHaveTextContent("How late?");
  expect(screen.getByRole("list", { name: "Questions: We hired late" })).toHaveTextContent("Two months");
  expect(screen.getByRole("list", { name: "Already said by others: We hired late" })).toBeInTheDocument();
  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(screen.queryAllByRole("checkbox")).toEqual([]);
  expect(screen.queryAllByRole("textbox")).toEqual([]);
});
