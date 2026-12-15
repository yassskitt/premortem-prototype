import { fireEvent, render, screen, within } from "@testing-library/react";

import type { Board, BoardItem, BoardQuestion, ConsoleBoardPiece, JoinedPhoneState, ScreenPiece, ScreenState } from "../../api";
import { PressDayConsole } from "../../Console";
import { formatEditionDate } from "../../headline";
import { POLL_MS } from "../../poll";
import { Phone } from "../../Phone";
import { SharedScreen } from "../../SharedScreen";
import { BENS_PHONE, SCREEN_ROOM, consoleApi, consoleData, phase, phoneApi, sent, shown, stubApi, useFakePolling, visit, wait } from "../../testApi";
import { PuttingItTogetherConsole } from "./Console";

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

function question(id: number, text: string, changes: Partial<BoardQuestion> = {}): BoardQuestion {
  return { id, text, answer: null, aloud: false, closed: false, ...changes };
}

function questionsPanel(): HTMLElement {
  return screen.getByRole("region", { name: /Clarifying questions/ });
}

const VOTING = "3 votes each · max 2 on one group · results hidden until everyone votes";

function onBoard(board: Board<ConsoleBoardPiece> = BOARD) {
  return { phase: phase("06b"), board };
}

test("the console heads 06b with its action title and intro line", async () => {
  useFakePolling();
  consoleApi(onBoard());
  render(<PressDayConsole id={7} />);

  expect(await shown(() => screen.getByRole("heading", { level: 1 }))).toHaveTextContent("Group the pieces.");
  expect(screen.getByText("06b · Putting it together")).toBeInTheDocument();
  expect(screen.getByText("Group pieces that say the same thing. Counts carry over.")).toBeInTheDocument();
  expect(screen.queryByText("Phase 06b")).not.toBeInTheDocument();
});

test("Advance starts choosing the lead, with the next phase above it and the vote's rules under it", async () => {
  useFakePolling();
  consoleApi(onBoard());
  render(<PressDayConsole id={7} />);

  expect(await shown(() => screen.getByRole("button", { name: "Start choosing the lead" }))).toBeEnabled();
  expect(screen.getByText("Next · 07 Choosing the lead")).toBeInTheDocument();
  expect(screen.getByText(VOTING)).toBeInTheDocument();
});

test("with one item there is no vote to describe under Advance", async () => {
  useFakePolling();
  consoleApi(onBoard({ version: 4, items: [HIRED] }));
  render(<PressDayConsole id={7} />);

  expect(await shown(() => screen.getByRole("button", { name: "Start choosing the lead" }))).toBeInTheDocument();
  expect(screen.queryByText(VOTING)).not.toBeInTheDocument();
});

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
  const advance = screen.getByRole("button", { name: "Start choosing the lead" });
  expect(screen.getAllByRole("button").filter((b) => b.classList.contains("ae-btn-primary"))).toEqual([advance]);
  // A piece alone in its item can't be kept separate.
  expect(screen.queryByRole("button", { name: /Keep separate/ })).not.toBeInTheDocument();
  expect(within(questionsPanel()).getByText("Questions clarify. They don't debate whether a reason counts.")).toBeInTheDocument();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Merge selected" })).not.toBeInTheDocument();
});

test("a new group is built from ticked pieces and a name, and sent in board order", async () => {
  useFakePolling();
  const { calls } = consoleApi(onBoard(), {
    "POST /api/press-days/7/board/group/": () => ({
      board: {
        version: 5,
        items: [
          { id: 4, title: "Nobody planned", pieces: [B1, A2] },
          { id: 2, title: "Nobody tested", pieces: [A1] },
        ],
      },
    }),
  });
  render(<PressDayConsole id={7} />);

  fireEvent.click(await shown(() => screen.getByRole("button", { name: "+ New group" })));
  const flow = screen.getByRole("region", { name: "New group" });
  const create = within(flow).getByRole("button", { name: "Create group" });
  expect(create).toHaveClass("ae-btn-solid");
  expect(within(flow).getByText("New group · 0 selected")).toBeInTheDocument();
  expect(within(flow).getByLabelText("Name for the new group")).toHaveAttribute(
    "placeholder",
    "Name it, e.g. “No one owned the launch”",
  );
  expect(
    within(flow).getByText("Tick reasons below. They move in with their authors and +1s. Pick at least 2."),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("checkbox", { name: "Select for new group: No budget" }));
  fireEvent.change(within(flow).getByLabelText("Name for the new group"), { target: { value: "Nobody planned" } });
  // One piece and a name: not yet.
  expect(create).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: "Select for new group: We hired late" }));
  expect(within(flow).getByText("New group · 2 selected")).toBeInTheDocument();
  expect(create).toBeEnabled();
  fireEvent.change(within(flow).getByLabelText("Name for the new group"), { target: { value: "  " } });
  // Two pieces and no name: not yet.
  expect(create).toBeDisabled();
  fireEvent.change(within(flow).getByLabelText("Name for the new group"), { target: { value: "Nobody planned" } });
  fireEvent.click(create);

  expect(await shown(() => screen.getByRole("list", { name: "Pieces: Nobody planned" }))).toHaveTextContent("No budget");
  expect(sent(calls, "/api/press-days/7/board/group/")).toEqual([{ version: 4, pieces: [20, 22], title: "Nobody planned" }]);
  // Created, the flow closes.
  expect(screen.queryByRole("region", { name: "New group" })).not.toBeInTheDocument();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "+ New group" })).toBeInTheDocument();
});

test("Cancel closes the new group flow and drops its ticks", async () => {
  useFakePolling();
  consoleApi(onBoard());
  render(<PressDayConsole id={7} />);

  fireEvent.click(await shown(() => screen.getByRole("button", { name: "+ New group" })));
  fireEvent.click(screen.getByRole("checkbox", { name: "Select for new group: No budget" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("region", { name: "New group" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "+ New group" }));
  expect(screen.getByRole("checkbox", { name: "Select for new group: No budget" })).not.toBeChecked();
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

test("the facilitator asks an author, and follows the question and answer in the questions panel", async () => {
  useFakePolling();
  const { server, calls } = consoleApi(onBoard(), {
    "POST /api/press-days/7/board/questions/": () => ({
      board: asked([question(9, "How late?")]),
    }),
  });
  render(<PressDayConsole id={7} />);

  fireEvent.click(await shown(() => screen.getByRole("button", { name: "Ask about: We hired late" })));
  fireEvent.change(screen.getByLabelText("Ask Ben about this piece"), { target: { value: "How late?" } });
  fireEvent.click(screen.getByRole("button", { name: "Send question" }));

  const entry = await shown(() => within(questionsPanel()).getByRole("listitem"));
  expect([...entry.children].map((line) => line.textContent)).toEqual([
    "To Ben",
    "We hired late",
    "How late?",
    "Waiting for Ben…",
  ]);
  // The piece no longer lists its questions itself.
  expect(within(screen.getByRole("list", { name: "Board" })).queryByText("How late?")).not.toBeInTheDocument();
  expect(sent(calls, "/api/press-days/7/board/questions/")).toEqual([{ piece: 20, question: "How late?" }]);

  // The author answers from their phone; the next poll brings it.
  server.state = { ...server.state, board: asked([question(9, "How late?", { answer: "Three months" })]) };
  await wait(500);
  expect(await shown(() => within(questionsPanel()).getByText("✓ “Three months”"))).toBeInTheDocument();
});

test("the questions panel lists every question in the order asked, each with where it stands, while 06b is open", async () => {
  useFakePolling();
  const board: Board<ConsoleBoardPiece> = {
    version: 4,
    items: [
      { ...HIRED, pieces: [{ ...B1, questions: [question(12, "Which hires?", { aloud: true })] }] },
      {
        ...TESTED,
        pieces: [{ ...A1, questions: [question(9, "Tested what?", { closed: true }), question(14, "Who knew?")] }],
      },
      { ...BUDGET, pieces: [{ ...A2, questions: [question(11, "How much?", { answer: "Half" })] }] },
    ],
  };
  consoleApi(onBoard(board));
  render(<PressDayConsole id={7} />);

  const panel = await shown(questionsPanel);
  expect(within(panel).getByRole("heading", { name: "Clarifying questions Open" })).toBeInTheDocument();
  expect(within(panel).getByText("Open")).toHaveClass("ae-chip");
  const entries = within(panel).getAllByRole("listitem").map((li) => [...li.children].map((line) => line.textContent));
  expect(entries).toEqual([
    ["To Ana", "Nobody tested", "Tested what?", "Unanswered"],
    ["To Ana", "No budget", "How much?", "✓ “Half”"],
    ["To Ben", "We hired late", "Which hires?", "✓ Answered out loud"],
    ["To Ana", "Nobody tested", "Who knew?", "Waiting for Ana…"],
  ]);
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
    "POST /api/press-days/7/board/group/": () => {
      // Another tab grouped first.
      server.state = { ...server.state, board: changed };
      refusedAt = Date.now();
      return Response.json({ error: "The board has changed since you loaded it." }, { status: 409 });
    },
  });
  render(<PressDayConsole id={7} />);

  fireEvent.click(await shown(() => screen.getByRole("button", { name: "+ New group" })));
  fireEvent.click(screen.getByRole("checkbox", { name: "Select for new group: We hired late" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Select for new group: No budget" }));
  fireEvent.change(screen.getByLabelText("Name for the new group"), { target: { value: "Late and broke" } });
  fireEvent.click(screen.getByRole("button", { name: "Create group" }));

  expect(await shown(() => screen.getByRole("alert"))).toHaveTextContent("The board has changed since you loaded it.");
  expect(await shown(() => screen.getByRole("heading", { name: "Hiring" }))).toBeInTheDocument();
  // Refused, the draft stays: its ticks and its name.
  expect(screen.getByRole("checkbox", { name: "Select for new group: We hired late" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Select for new group: No budget" })).toBeChecked();
  expect(screen.getByLabelText("Name for the new group")).toHaveValue("Late and broke");
  // Loaded after the refusal and before the next poll was due.
  const reloadedAt = loadedAt.find((t) => t >= refusedAt);
  expect(reloadedAt).toBeLessThan((loadedAt[0] ?? 0) + POLL_MS);
});

test("with nothing shared the console says so and can still advance", async () => {
  useFakePolling();
  consoleApi(onBoard({ version: 0, items: [] }));
  render(<PressDayConsole id={7} />);

  expect(await shown(() => screen.getByText("Nothing was shared on the record"))).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Start choosing the lead" })).toBeEnabled();
  expect(screen.queryByText(VOTING)).not.toBeInTheDocument();
});

// The phone

const BENS_PHONE_IN_06B: JoinedPhoneState = { ...BENS_PHONE, phase: phase("06b") };

const MERGED = "Merged reasons keep your name and their +1s. Choosing the lead is next.";

const QUESTION = { id: 9, piece: "We hired late", text: "How late?" };

beforeEach(() => visit("/join/"));

test("without a question the phone says the facilitator is putting the pieces together", async () => {
  useFakePolling();
  phoneApi(BENS_PHONE_IN_06B);
  render(<Phone />);

  expect(await shown(() => screen.getByText("The facilitator is putting the pieces together."))).toBeInTheDocument();
  expect(screen.queryByLabelText("Your answer")).not.toBeInTheDocument();
  expect(screen.getByText("Rejoin code: K7M4QZ")).toBeInTheDocument();
  expect(screen.getByText(MERGED)).toBeInTheDocument();
});

test("the phone shows the facilitator's question about a piece and sends the answer", async () => {
  useFakePolling();
  const calls = phoneApi(
    { ...BENS_PHONE_IN_06B, question: QUESTION },
    { "POST /api/phone/questions/9/answer/": () => BENS_PHONE_IN_06B },
  );
  render(<Phone />);

  expect(await shown(() => screen.getByText("The facilitator has a question · Ben"))).toBeInTheDocument();
  expect(screen.getByText("Your reason")).toBeInTheDocument();
  expect(screen.getByText("We hired late")).toHaveClass("ae-piece-quote");
  expect(screen.getByRole("heading", { name: "How late?" })).toBeInTheDocument();
  expect(screen.queryByText(MERGED)).not.toBeInTheDocument();
  const send = screen.getByRole("button", { name: "Send" });
  expect(screen.getAllByRole("button").filter((b) => b.classList.contains("ae-btn-primary"))).toEqual([send]);
  expect(screen.getByRole("button", { name: "I'll say it" })).toHaveClass("ae-btn-secondary");
  fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: "Three months" } });
  fireEvent.click(send);

  expect(await shown(() => screen.getByText("The facilitator is putting the pieces together."))).toBeInTheDocument();
  expect(calls.find((c) => c.url === "/api/phone/questions/9/answer/")?.body).toEqual({ text: "Three months" });
});

test("I'll say it tells the facilitator the answer comes out loud", async () => {
  useFakePolling();
  const calls = phoneApi(
    { ...BENS_PHONE_IN_06B, question: QUESTION },
    { "POST /api/phone/questions/9/answer/": () => BENS_PHONE_IN_06B },
  );
  render(<Phone />);

  fireEvent.click(await shown(() => screen.getByRole("button", { name: "I'll say it" })));

  expect(await shown(() => screen.getByText("The facilitator is putting the pieces together."))).toBeInTheDocument();
  expect(screen.getByText("Phase 06b · Putting it together")).toBeInTheDocument();
  expect(calls.find((c) => c.url === "/api/phone/questions/9/answer/")?.body).toEqual({ aloud: true });
});

test("an answer that lands as the board is fixed says it wasn't sent, after the phase moves on", async () => {
  useFakePolling();
  const server = { state: { ...BENS_PHONE_IN_06B, question: QUESTION } as JoinedPhoneState };
  stubApi({
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/phone/": () => Response.json(server.state),
    "POST /api/phone/questions/9/answer/": () => {
      server.state = { ...BENS_PHONE_IN_06B, phase: phase("08") };
      return Response.json({ error: "The board is fixed. Your answer wasn't sent." }, { status: 409 });
    },
  });
  render(<Phone />);

  fireEvent.change(await shown(() => screen.getByLabelText("Your answer")), { target: { value: "Three months" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await wait(500);

  expect(await shown(() => screen.getByRole("heading", { name: "The correction" }))).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("The board is fixed. Your answer wasn't sent.");
});

// The shared screen

function screenWith(board: Board<ScreenPiece>) {
  const state: ScreenState = { ...SCREEN_ROOM, phase: phase("06b"), board };
  stubApi({ "GET /api/screen/tok/": () => Response.json(state) });
  render(<SharedScreen token="tok" />);
}

test("the screen's masthead counts one piece and one to choose from in the singular", async () => {
  useFakePolling();
  screenWith({ version: 0, items: [{ id: 1, title: "Hiring", pieces: [{ id: 20, speaker: "Ben", text: "We hired late", also_said: 0 }] }] });

  expect(await shown(() => screen.getByText("Putting it together · 1 piece → 1 to choose from"))).toBeInTheDocument();
});

test("with an empty board the screen's masthead shows the edition date", async () => {
  useFakePolling();
  screenWith({ version: 0, items: [] });

  expect(await shown(() => screen.getByText(formatEditionDate(SCREEN_ROOM.edition_date)))).toBeInTheDocument();
  expect(screen.queryByText(/to choose from/)).not.toBeInTheDocument();
});

test("the screen shows the items as columns under their titles, with speakers and how many also said it", async () => {
  useFakePolling();
  const pieces: ScreenPiece[] = [
    { id: 20, speaker: "Ben", text: "We hired late", also_said: 2 },
    { id: 22, speaker: "Ana", text: "No budget", also_said: 0 },
  ];
  const state: ScreenState = {
    ...SCREEN_ROOM,
    phase: phase("06b"),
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
  expect(screen.getByText("Putting it together · 3 pieces → 2 to choose from")).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The pieces, taking shape.");
  expect(screen.getByText("taking shape.")).toHaveClass("ae-turn");
  expect(screen.queryByText("Putting it together")).not.toBeInTheDocument();
  expect(screen.getByText("Questions open")).toHaveClass("ae-chip");
  expect(within(board).getAllByRole("heading").map((h) => h.textContent)).toEqual(["Hiring", "Nobody tested"]);
  const hiring = within(screen.getByRole("list", { name: "Pieces: Hiring" })).getAllByRole("listitem");
  expect(hiring.map((li) => li.textContent)).toEqual(["Ben: We hired lateAlso said by 2", "Ana: No budget"]);
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(
    screen.getByText("The facilitator may ask an author to clarify. Questions only, no debate. Choosing the lead is next."),
  ).toBeInTheDocument();
});

test("a read-only board shows items, pieces, questions and answers, and no controls", () => {
  const answered = { ...B1, questions: [question(5, "How late?", { answer: "Two months" })] };
  const grouped = { ...HIRED, pieces: [answered, A1] };
  const state = consoleData({ phase: phase("07"), board: { version: 4, items: [grouped, BUDGET] } });
  render(<PuttingItTogetherConsole id={7} state={state} act={vi.fn()} boardAct={vi.fn()} readOnly />);

  const columns = within(screen.getByRole("list", { name: "Board" })).getAllByRole("heading");
  expect(columns.map((h) => h.textContent)).toEqual(["We hired late", "No budget"]);
  expect(questionsPanel()).toHaveTextContent("How late?");
  expect(questionsPanel()).toHaveTextContent("✓ “Two months”");
  // Looking back, the panel isn't open.
  expect(within(questionsPanel()).queryByText("Open")).not.toBeInTheDocument();
  expect(screen.getByRole("list", { name: "Already said by others: We hired late" })).toBeInTheDocument();
  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(screen.queryAllByRole("checkbox")).toEqual([]);
  expect(screen.queryAllByRole("textbox")).toEqual([]);
});
