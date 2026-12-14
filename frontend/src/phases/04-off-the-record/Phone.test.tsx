import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { JoinedPhoneState } from "../../api";
import { OFF_THE_RECORD } from "../../headline";
import { Phone } from "../../Phone";
import { JOINED_PHONE, phase, stubApi, useFakePolling, visit, wait } from "../../testApi";

beforeEach(() => {
  visit("/join/");
  document.title = "Premortem Panel";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const WRITING: JoinedPhoneState = {
  ...JOINED_PHONE,
  phase: phase("04"),
  seconds_left: 300,
  notes: [
    { id: 1, text: "No budget", shared: false, already_said: null, since_prompt: false },
    { id: 2, text: "We hired late", shared: false, already_said: null, since_prompt: false },
  ],
};

/** A server in 04 whose note writes act on `server.state`; `closed` makes them answer 409. */
function writingApi(state: JoinedPhoneState = WRITING) {
  const server = { state, closed: false };
  const refused = () => Response.json({ error: "Writing time is over" }, { status: 409 });
  const calls = stubApi({
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/phone/": () => Response.json(server.state),
    "POST /api/phone/notes/": (body) => {
      if (server.closed) return refused();
      const note = { id: 99, text: (body as { text: string }).text, shared: false, already_said: null, since_prompt: false };
      server.state = { ...server.state, notes: [...server.state.notes, note] };
      return Response.json(server.state, { status: 201 });
    },
    "PATCH /api/phone/notes/1/": (body) => {
      if (server.closed) return refused();
      const notes = server.state.notes.map((n) => (n.id === 1 ? { ...n, text: (body as { text: string }).text } : n));
      server.state = { ...server.state, notes };
      return Response.json(server.state);
    },
    "POST /api/phone/notes/2/position/": (body) => {
      if (server.closed) return refused();
      const { position } = body as { position: number };
      const rest = server.state.notes.filter((n) => n.id !== 2);
      const moved = server.state.notes.find((n) => n.id === 2)!;
      server.state = { ...server.state, notes: [...rest.slice(0, position - 1), moved, ...rest.slice(position - 1)] };
      return Response.json(server.state);
    },
    "DELETE /api/phone/notes/2/": () => {
      if (server.closed) return refused();
      server.state = { ...server.state, notes: server.state.notes.filter((n) => n.id !== 2) };
      return Response.json(server.state);
    },
  });
  return { server, calls };
}

test("in 04 the phone shows the instruction, the time left, numbered notes and the off-the-record card", async () => {
  writingApi();
  render(<Phone />);

  expect(
    await screen.findByRole("heading", { name: "Alone, in silence, write every reason it failed." }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Time left")).toHaveTextContent("5:00");
  const notes = within(screen.getByRole("list", { name: "My notes, most important first" })).getAllByRole("listitem");
  expect(notes.map((n) => n.textContent)).toEqual([
    expect.stringContaining("1. No budget"),
    expect.stringContaining("2. We hired late"),
  ]);
  const card = screen
    .getByText("Unshared notes are deleted after the sharing round. Only the count is kept.")
    .closest(".ae-offrecord");
  expect(card).toHaveClass("ae-paper");
  expect(card).toHaveTextContent("Only you can see these.");
  expect(card).toHaveTextContent("On your turn, choose what goes on the record.");
  expect(screen.queryByText("Now: what did we do, or not do, that let it fail?")).not.toBeInTheDocument();
});

test("a note is added, edited and deleted", async () => {
  const { calls } = writingApi();
  render(<Phone />);

  await userEvent.type(await screen.findByLabelText("Another reason · 2 so far"), "Nobody owned it");
  await userEvent.click(screen.getByRole("button", { name: "Add to my notes" }));
  expect(await screen.findByText("Nobody owned it")).toBeInTheDocument();
  expect(screen.getByLabelText("Another reason · 3 so far")).toHaveValue("");

  await userEvent.click(screen.getByRole("button", { name: "Edit note 1" }));
  const field = screen.getByLabelText("Note 1");
  await userEvent.clear(field);
  await userEvent.type(field, "Too little budget");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Too little budget")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Delete note 2" }));
  await waitFor(() => expect(screen.queryByText("We hired late")).not.toBeInTheDocument());

  const writes = calls.filter((c) => c.url.startsWith("/api/phone/notes/"));
  expect(writes.map((c) => [c.method, c.url, c.body])).toEqual([
    ["POST", "/api/phone/notes/", { text: "Nobody owned it" }],
    ["PATCH", "/api/phone/notes/1/", { text: "Too little budget" }],
    ["DELETE", "/api/phone/notes/2/", undefined],
  ]);
  expect(writes.every((c) => c.csrf !== null)).toBe(true);
});

test("in 04 the phone asks for one reason per note, most important first", async () => {
  writingApi();
  render(<Phone />);

  expect(await screen.findByText("One reason per note. Keep going until time runs out.")).toBeInTheDocument();
  expect(screen.getByText("Note 1 is what you'll share first on the record.")).toBeInTheDocument();
  const field = screen.getByLabelText("Another reason · 2 so far");
  expect(field).toHaveAttribute("placeholder", "It failed because…");
  expect(screen.getByRole("button", { name: "Add to my notes" })).toBeInTheDocument();
});

test("with no notes yet the field asks for one reason and there is no note 1 hint", async () => {
  writingApi({ ...WRITING, notes: [] });
  render(<Phone />);

  expect(await screen.findByLabelText("One reason")).toHaveAttribute("placeholder", "It failed because…");
  expect(screen.getByText("One reason per note. Keep going until time runs out.")).toBeInTheDocument();
  expect(screen.queryByText("Note 1 is what you'll share first on the record.")).not.toBeInTheDocument();
});

test("every note but the first moves up one place", async () => {
  const { calls } = writingApi();
  render(<Phone />);

  await screen.findByText("No budget");
  expect(screen.queryByRole("button", { name: "Move note 1 up" })).not.toBeInTheDocument();
  const up = screen.getByRole("button", { name: "Move note 2 up" });
  expect(up).toHaveTextContent("↑");
  expect(up).toHaveClass("ae-btn-secondary");
  await userEvent.click(up);

  const list = screen.getByRole("list", { name: "My notes, most important first" });
  await waitFor(() =>
    expect(within(list).getAllByRole("listitem").map((n) => n.textContent)).toEqual([
      expect.stringContaining("1. We hired late"),
      expect.stringContaining("2. No budget"),
    ]),
  );
  const moves = calls.filter((c) => c.url.endsWith("/position/"));
  expect(moves.map((c) => [c.method, c.url, c.body])).toEqual([
    ["POST", "/api/phone/notes/2/position/", { position: 1 }],
  ]);
  expect(moves[0]?.csrf).not.toBeNull();
});

const STILL_OFF = "Still off the record. Only you can see these.";

test("the prompt about what we did heads the phone once the time left reaches the server's threshold", async () => {
  useFakePolling();
  const { server } = writingApi({ ...WRITING, seconds_left: 31, prompt_at_seconds_left: 30 });
  render(<Phone />);
  await wait(0);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(OFF_THE_RECORD);
  expect(screen.queryByText("New prompt")).not.toBeInTheDocument();
  expect(screen.queryByText(STILL_OFF)).not.toBeInTheDocument();
  expect(screen.getByLabelText("Another reason · 2 so far")).toBeInTheDocument();
  expect(screen.getByRole("list", { name: "My notes, most important first" })).toBeInTheDocument();

  server.state = { ...server.state, seconds_left: 30 };
  await wait(1000);

  const title = screen.getByRole("heading", { level: 1 });
  expect(title).toHaveTextContent("Name something we did, or didn't do, that caused this.");
  expect(within(title).getByText("we").tagName).toBe("EM");
  expect(screen.queryByText(OFF_THE_RECORD)).not.toBeInTheDocument();
  expect(screen.getByText("New prompt").parentElement).toHaveTextContent("New prompt0:30");
  expect(screen.getByLabelText("What did we do, or not do?")).toBeEnabled();
  expect(screen.getByText(STILL_OFF)).toBeInTheDocument();
  expect(screen.getByText(/Unshared notes are deleted/)).toBeInTheDocument();
  expect(screen.getByLabelText("Time left")).toHaveTextContent("0:30");
});

test.each([
  [120, "2 minutes"],
  [60, "1 minute"],
  [150, "2:30"],
])("a prompt of %i seconds is said to last %s", async (promptAt, length) => {
  writingApi({ ...WRITING, seconds_left: promptAt, prompt_at_seconds_left: promptAt });
  render(<Phone />);

  const row = (await screen.findByText("New prompt")).parentElement!;
  expect(row).toHaveTextContent(`New prompt${length}`);
});

const PROMPTED: JoinedPhoneState = {
  ...WRITING,
  seconds_left: 100,
  notes: [
    { id: 1, text: "No budget", shared: false, already_said: null, since_prompt: false },
    { id: 2, text: "We hid the pilot", shared: false, already_said: null, since_prompt: true },
    { id: 3, text: "We hired late", shared: false, already_said: null, since_prompt: false },
  ],
};

function group(name: string): string[] {
  return within(screen.getByRole("region", { name }))
    .getAllByRole("listitem")
    .map((li) => li.querySelector("span")?.textContent ?? "");
}

test("from the prompt on the phone groups its notes, each keeping its number", async () => {
  writingApi(PROMPTED);
  render(<Phone />);

  await screen.findByRole("region", { name: "Since the prompt" });
  expect(group("Since the prompt")).toEqual(["2. We hid the pilot"]);
  expect(group("Earlier")).toEqual(["1. No budget", "3. We hired late"]);
  const regions = screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"));
  expect(regions.indexOf("Since the prompt")).toBeLessThan(regions.indexOf("Earlier"));
  expect(screen.getByRole("button", { name: "Move note 2 up" })).toBeInTheDocument();
  expect(screen.queryByRole("list", { name: "My notes, most important first" })).not.toBeInTheDocument();
});

test("a group with no notes isn't shown", async () => {
  writingApi({ ...PROMPTED, notes: PROMPTED.notes.filter((n) => !n.since_prompt) });
  render(<Phone />);

  await screen.findByRole("region", { name: "Earlier" });
  expect(screen.queryByRole("region", { name: "Since the prompt" })).not.toBeInTheDocument();
  expect(screen.queryByText("Since the prompt")).not.toBeInTheDocument();
});

test("once time is up the phone keeps its groups and goes back to the instruction", async () => {
  writingApi({ ...PROMPTED, seconds_left: 0 });
  render(<Phone />);

  expect(await screen.findByRole("region", { name: "Since the prompt" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(OFF_THE_RECORD);
  expect(screen.queryByText("New prompt")).not.toBeInTheDocument();
  expect(screen.getByLabelText("What did we do, or not do?")).toBeDisabled();
});

test("at 0 the phone stops adding and editing and says writing time is over", async () => {
  useFakePolling();
  const { server } = writingApi({ ...WRITING, seconds_left: 1 });
  render(<Phone />);
  await wait(0);
  expect(screen.getByRole("button", { name: "Add to my notes" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Move note 2 up" })).toBeInTheDocument();

  server.state = { ...server.state, seconds_left: 0 };
  await wait(1000);

  expect(screen.getByRole("status")).toHaveTextContent("Writing time is over");
  expect(screen.getByRole("button", { name: "Add to my notes" })).toBeDisabled();
  expect(screen.getByLabelText("What did we do, or not do?")).toBeDisabled();
  expect(screen.queryByRole("button", { name: /^Move note/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Edit note 1" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Delete note 1" })).not.toBeInTheDocument();
  expect(screen.getByText("No budget")).toBeInTheDocument();
});

test("a note refused because time ran out stays in its field", async () => {
  const { server } = writingApi();
  render(<Phone />);

  await userEvent.type(await screen.findByLabelText("Another reason · 2 so far"), "Sent too late");
  server.closed = true;
  await userEvent.click(screen.getByRole("button", { name: "Add to my notes" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Writing time is over");
  expect(screen.getByLabelText("Another reason · 2 so far")).toHaveValue("Sent too late");
});

test("a phone that reloads in 04 shows its notes and the time left", async () => {
  writingApi({ ...WRITING, seconds_left: 125 });
  const first = render(<Phone />);
  expect(await screen.findByText("No budget")).toBeInTheDocument();
  first.unmount();

  render(<Phone />);

  expect(await screen.findByText("No budget")).toBeInTheDocument();
  expect(screen.getByText("We hired late")).toBeInTheDocument();
  expect(screen.getByLabelText("Time left")).toHaveTextContent("2:05");
});

test("an edit refused because time ran out stays in its field", async () => {
  useFakePolling();
  const { server } = writingApi({ ...WRITING, seconds_left: 1 });
  render(<Phone />);
  await wait(0);

  fireEvent.click(screen.getByRole("button", { name: "Edit note 1" }));
  fireEvent.change(screen.getByLabelText("Note 1"), { target: { value: "Rewritten too late" } });
  server.closed = true;
  server.state = { ...server.state, seconds_left: 0 };
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await wait(1000);

  expect(screen.getByRole("alert")).toHaveTextContent("Writing time is over");
  expect(screen.getByLabelText("Note 1")).toHaveValue("Rewritten too late");
  expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
});
