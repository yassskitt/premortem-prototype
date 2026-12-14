import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { ConsoleState } from "./api";
import { PressDayConsole, PressDayList } from "./Console";
import { consoleData, phase, stubApi, useFakePolling, wait } from "./testApi";

const ANA = { id: 1, name: "Ana", email: "ana@example.com", joined_late: false, removed: false, late_acknowledged: false, locked: false, owner: false, notes: 0, notes_written: 0, notes_since_prompt: null, confidence_sealed: true };
const BEN = { id: 2, name: "Ben", email: "ben@example.com", joined_late: true, removed: false, late_acknowledged: false, locked: false, owner: false, notes: 0, notes_written: 0, notes_since_prompt: null, confidence_sealed: null };

/** A server holding one press day; tests change `server.state` to stand for other people. */
function consoleApi(initial: Partial<ConsoleState> = {}) {
  const server = { state: consoleData(initial) };
  const calls = stubApi({
    "GET /api/press-days/7/": () => Response.json(server.state),
    "POST /api/press-days/7/advance/": (body) => {
      if ((body as { phase: string }).phase !== server.state.phase.code) {
        return Response.json({ error: "the press day has already moved on" }, { status: 409 });
      }
      server.state = { ...server.state, phase: phase("03") };
      return Response.json(server.state);
    },
    "POST /api/press-days/7/contributors/1/remove/": () => {
      server.state = { ...server.state, here: 1, contributors: server.state.contributors.filter((c) => c.id !== 1) };
      return Response.json(server.state);
    },
    "POST /api/press-days/7/contributors/1/rejoin-code/": () => {
      const contributors = server.state.contributors.map((c) => (c.id === 1 ? { ...c, locked: false } : c));
      server.state = { ...server.state, contributors };
      return Response.json({ ...server.state, issued_rejoin_code: { name: "Ana", code: "N3W2CD" } });
    },
    "POST /api/press-days/7/owner/": (body) => {
      const owner = (body as { contributor: number }).contributor;
      const contributors = server.state.contributors.map((c) => ({ ...c, owner: c.id === owner }));
      server.state = { ...server.state, contributors };
      return Response.json(server.state);
    },
    "POST /api/press-days/7/contributors/2/acknowledge/": () => {
      const contributors = server.state.contributors.map((c) => (c.id === 2 ? { ...c, late_acknowledged: true } : c));
      server.state = { ...server.state, contributors };
      return Response.json(server.state);
    },
  });
  return { server, calls };
}

beforeEach(() => {
  document.title = "Premortem Panel";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const VALUES_SEALED = "Values are sealed.";
const BEFORE_WE_START_SCRIPT =
  "Take two minutes to read the story on your phone. Then rate, privately, how confident you are this plan will succeed. Nobody sees your number, not me, not the owner. The room only sees the total, at the end.";
const WHO_NOT_WHAT = "You see who has rated, never what. The room sees only the total shift, at close.";
const COUNTS_ONLY = "Counts only. You never see a note until it goes on the record.";
const REPLIES_LOCKED = "Replies stay locked until everyone passes in a row.";

test("phase 02 shows the track, the code, the screen link, the room and one accent action", async () => {
  consoleApi({ here: 2, contributors: [ANA, BEN] });
  const { container } = render(<PressDayConsole id={7} />);

  expect(await screen.findByText("ABC234")).toBeInTheDocument();
  const track = screen.getByRole("list", { name: "Phases" });
  const [skipped, now] = within(track).getAllByRole("listitem");
  expect(skipped).toHaveTextContent("01Prep · skipped");
  expect(now).toHaveTextContent("02Before we start");
  expect(now).toHaveAttribute("aria-current", "step");
  expect(screen.getByRole("link", { name: "Open the shared screen" })).toHaveAttribute("href", "/screen/tok/");
  expect(screen.getByText("We ship on the first.")).toBeInTheDocument();
  expect(screen.getByText("2 here")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Remove Ana" })).toBeInTheDocument();
  expect(container.querySelectorAll(".ae-btn-primary")).toHaveLength(1);
  const next = screen.getByRole("button", { name: "Show the headline" });
  expect(next).toHaveClass("ae-btn-primary");
  expect(next).toHaveTextContent("Show the headline →");
  expect(within(next).getByText("→")).toHaveAttribute("aria-hidden", "true");
  expect(screen.getByText("Contributors · arrivals")).toBeInTheDocument();
  expect(screen.getByText(VALUES_SEALED)).toBeInTheDocument();
  expect(screen.getByText(WHO_NOT_WHAT)).toBeInTheDocument();
});

test("advancing sends the phase on screen and shows the next one", async () => {
  const { calls } = consoleApi();
  render(<PressDayConsole id={7} />);

  await userEvent.click(await screen.findByRole("button", { name: "Show the headline" }));

  expect(await screen.findByRole("heading", { name: "The headline" })).toBeInTheDocument();
  expect(screen.getByText("Phase 03")).toBeInTheDocument();
  expect(calls.find((c) => c.url === "/api/press-days/7/advance/")?.body).toEqual({ phase: "02" });
  expect(screen.queryByText("ABC234")).not.toBeInTheDocument();
});

test("an advance the server refuses shows why", async () => {
  const { server } = consoleApi();
  render(<PressDayConsole id={7} />);
  const button = await screen.findByRole("button", { name: "Show the headline" });

  server.state = { ...server.state, phase: phase("03") };
  await userEvent.click(button);

  expect(await screen.findByRole("alert")).toHaveTextContent("the press day has already moved on");
});

test("the last phase has nothing to advance to", async () => {
  consoleApi({ phase: phase("10") });
  render(<PressDayConsole id={7} />);

  expect(await screen.findByRole("heading", { name: "Corrected edition" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Advance/ })).not.toBeInTheDocument();
});

test("removing someone takes them out of the room", async () => {
  consoleApi({ here: 2, contributors: [ANA, BEN] });
  render(<PressDayConsole id={7} />);

  await userEvent.click(await screen.findByRole("button", { name: "Remove Ana" }));

  expect(await screen.findByText("1 here")).toBeInTheDocument();
  expect(screen.queryByText("Ana")).not.toBeInTheDocument();
});

function roomRow(name: string): HTMLElement {
  const room = screen.getByRole("button", { name: `Remove ${name}` }).closest("li");
  if (!room) throw new Error(`no room row for ${name}`);
  return room;
}

function expectIconButton(name: string): HTMLElement {
  const button = screen.getByRole("button", { name });
  expect(button).toHaveAttribute("title", name);
  expect(button).toHaveClass("ae-btn-icon");
  expect(button).toHaveTextContent(/^$/);
  const icon = button.querySelector("svg");
  expect(icon).not.toBeNull();
  expect(icon).toHaveAttribute("aria-hidden", "true");
  expect(icon).toHaveAttribute("focusable", "false");
  return button;
}

test("in the room, each person's actions are icon buttons named and titled for that person", async () => {
  consoleApi({ phase: phase("03"), here: 2, contributors: [{ ...ANA, owner: true }, BEN] });
  render(<PressDayConsole id={7} />);
  await screen.findByRole("button", { name: "Remove Ben" });

  // The facilitator sees each email, to tell who took part.
  expect(roomRow("Ben")).toHaveTextContent(/^Ben · ben@example.com$/);
  expectIconButton("Mark Ben as the owner");
  expectIconButton("New rejoin code for Ben");
  expectIconButton("Remove Ben");
  expectIconButton("New rejoin code for Ana");
  expectIconButton("Remove Ana");
  // The owner keeps the hint and has no Mark owner.
  expect(roomRow("Ana")).toHaveTextContent(/^Ana · ana@example.com · Owner$/);
  expect(within(roomRow("Ana")).getAllByRole("button")).toHaveLength(2);
  expect(screen.queryByRole("button", { name: "Mark Ana as the owner" })).not.toBeInTheDocument();
  // Other buttons keep their text.
  expect(screen.getByRole("button", { name: "Let Ben in" })).toHaveTextContent("Let Ben in");
  expect(screen.getByRole("button", { name: "Let Ben in" })).not.toHaveClass("ae-btn-icon");
});

test("the Mark owner icon marks that person as the owner", async () => {
  const { calls } = consoleApi({ phase: phase("03"), here: 2, contributors: [ANA, BEN] });
  render(<PressDayConsole id={7} />);

  await userEvent.click(await screen.findByRole("button", { name: "Mark Ben as the owner" }));

  expect(await within(roomRow("Ben")).findByText("· Owner")).toBeInTheDocument();
  expect(calls.find((c) => c.url === "/api/press-days/7/owner/")?.body).toEqual({ contributor: 2 });
});

test("outside the owner phases a row has only the rejoin code and Remove icons", async () => {
  consoleApi({ phase: phase("05"), here: 2, contributors: [ANA, BEN] });
  render(<PressDayConsole id={7} />);
  await screen.findByRole("button", { name: "Remove Ben" });

  expect(screen.queryByRole("button", { name: /as the owner/ })).not.toBeInTheDocument();
  expect(within(roomRow("Ben")).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
    "New rejoin code for Ben",
    "Remove Ben",
  ]);
});

test("a late joiner waiting to join is a Hold in the banner until let in", async () => {
  const { calls } = consoleApi({ phase: phase("03"), here: 1, contributors: [{ ...ANA, owner: true }, BEN] });
  render(<PressDayConsole id={7} />);

  const banner = await screen.findByRole("region", { name: "Live checks" });
  expect(within(banner).getByText("Hold")).toHaveClass("ae-chip-hold");
  expect(within(banner).getByText("Ben is waiting to join")).toBeInTheDocument();
  expect(within(banner).getByText("L1")).toBeInTheDocument();
  expect(screen.queryByText(/Ana is waiting/)).not.toBeInTheDocument();
  expect(within(banner).getByRole("button", { name: "Let Ben in" })).toHaveClass("ae-btn-solid");
  expect(within(banner).getByRole("button", { name: "Not now" })).toHaveClass("ae-btn-secondary");

  await userEvent.click(within(banner).getByRole("button", { name: "Let Ben in" }));

  expect(calls.some((c) => c.url === "/api/press-days/7/contributors/2/acknowledge/")).toBe(true);
  await waitFor(() => expect(screen.queryByRole("region", { name: "Live checks" })).not.toBeInTheDocument());
});

test.each([
  ["03", null, "Missed the confidence rating before. Joining now adds them to the round on the record."],
  ["04", 120, "Missed the confidence rating before. Joining now adds them to the round on the record."],
  ["04", 0, "Missed the confidence rating and Off the record. Joining now lets them follow from here."],
  ["05", null, "Missed the confidence rating and Off the record. Joining now lets them follow from here."],
  ["07", null, "Missed the confidence rating and Off the record. Joining now lets them follow from here."],
])("in %s with %s seconds of writing left, L1 explains what letting them in means", async (code, left, hint) => {
  consoleApi({ phase: phase(code), seconds_left: left, contributors: [{ ...ANA, owner: true }, BEN] });
  render(<PressDayConsole id={7} />);

  const banner = await screen.findByRole("region", { name: "Live checks" });
  expect(within(banner).getByText("Ben is waiting to join")).toBeInTheDocument();
  expect(within(banner).getByText(hint)).toBeInTheDocument();
});

test("Not now hides a waiting joiner's check, uncounted, until the live phase changes", async () => {
  useFakePolling();
  const dee = { ...BEN, id: 4, name: "Dee" };
  const { server, calls } = consoleApi({ phase: phase("03"), contributors: [{ ...ANA, owner: true }, BEN, dee] });
  render(<PressDayConsole id={7} />);
  await wait(0);
  const banner = () => screen.queryByRole("region", { name: "Live checks" });
  const title = () => banner()?.querySelector(".ae-check-title")?.textContent;
  expect(title()).toBe("Ben is waiting to join");
  expect(within(banner()!).getByText("1 more after this")).toBeInTheDocument();

  fireEvent.click(within(banner()!).getByRole("button", { name: "Not now" }));
  expect(title()).toBe("Dee is waiting to join");
  expect(screen.queryByText(/more after this/)).not.toBeInTheDocument();

  fireEvent.click(within(banner()!).getByRole("button", { name: "Not now" }));
  expect(banner()).not.toBeInTheDocument();
  expect(calls.some((c) => c.url.endsWith("/acknowledge/"))).toBe(false);

  // Still hidden at the next poll in the same phase; back once the phase moves on.
  await wait(1000);
  expect(banner()).not.toBeInTheDocument();
  server.state = { ...server.state, phase: phase("04"), seconds_left: 300 };
  await wait(1000);
  expect(title()).toBe("Ben is waiting to join");
  expect(within(banner()!).getByText("1 more after this")).toBeInTheDocument();
});

test("the console shows another tab's advance within a second", async () => {
  useFakePolling();
  const { server } = consoleApi();
  render(<PressDayConsole id={7} />);
  await wait(0);
  expect(screen.getByRole("heading", { name: "Before we start" })).toBeInTheDocument();

  server.state = { ...server.state, phase: phase("03") };
  await wait(1000);

  expect(screen.getByRole("heading", { name: "The headline" })).toBeInTheDocument();
});

test("a refresh that fails says so instead of showing an old state as current", async () => {
  useFakePolling();
  const { server } = consoleApi();
  render(<PressDayConsole id={7} />);
  await wait(0);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();

  // Signed out in another tab.
  stubApi({ "GET /api/press-days/7/": () => Response.json({ error: "sign in first" }, { status: 401 }) });
  server.state = { ...server.state, phase: phase("03") };
  await wait(1000);

  expect(screen.getByRole("alert")).toHaveTextContent("sign in first");
});

test("the console shows a new joiner within a second", async () => {
  useFakePolling();
  const { server } = consoleApi();
  render(<PressDayConsole id={7} />);
  await wait(0);
  expect(screen.getByText("0 here")).toBeInTheDocument();

  server.state = { ...server.state, here: 1, contributors: [ANA] };
  await wait(1000);

  expect(screen.getByText("1 here")).toBeInTheDocument();
  expect(screen.getByText("Ana")).toBeInTheDocument();
});

test("the console shows the public address with the screen and phone links on it", async () => {
  consoleApi({ public_url: "https://abc-def.trycloudflare.com", phase: phase("04") });
  render(<PressDayConsole id={7} />);

  expect(await screen.findByText("https://abc-def.trycloudflare.com")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Open the shared screen" })).toHaveAttribute(
    "href",
    "https://abc-def.trycloudflare.com/screen/tok/",
  );
  const phoneLink = "https://abc-def.trycloudflare.com/join/?code=ABC234";
  expect(screen.getByRole("link", { name: phoneLink })).toHaveAttribute("href", phoneLink);
  expect(screen.queryByText(/No tunnel/)).not.toBeInTheDocument();
});

test("with no tunnel the console says how to start one and links the screen on the laptop", async () => {
  consoleApi({ public_url: null });
  render(<PressDayConsole id={7} />);

  expect(await screen.findByText("No tunnel: run make tunnel ENV=…")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Open the shared screen" })).toHaveAttribute("href", "/screen/tok/");
  expect(screen.queryByText(/Phone link/)).not.toBeInTheDocument();
});

test("the console shows a new tunnel address within a second", async () => {
  useFakePolling();
  const { server } = consoleApi({ public_url: "https://abc-def.trycloudflare.com" });
  render(<PressDayConsole id={7} />);
  await wait(0);

  server.state = { ...server.state, public_url: "https://restarted.trycloudflare.com" };
  await wait(1000);

  expect(screen.getByText("https://restarted.trycloudflare.com")).toBeInTheDocument();
});

test("wrong rejoin codes are a Hold, and a new rejoin code is shown once and clears it", async () => {
  useFakePolling();
  const { calls } = consoleApi({ here: 1, contributors: [{ ...ANA, locked: true, owner: true }] });
  render(<PressDayConsole id={7} />);
  await wait(0);

  expect(screen.getByText("Wrong rejoin codes for Ana")).toBeInTheDocument();
  expect(screen.getByText("Hold")).toHaveClass("ae-chip-hold");

  fireEvent.click(screen.getByRole("button", { name: "New rejoin code for Ana" }));
  await wait(0);
  expect(screen.getByRole("status")).toHaveTextContent("New rejoin code for Ana: N3W2CD");
  expect(screen.queryByText("Wrong rejoin codes for Ana")).not.toBeInTheDocument();
  expect(calls.some((c) => c.method === "POST" && c.url === "/api/press-days/7/contributors/1/rejoin-code/")).toBe(
    true,
  );

  // Polling doesn't take it away; the next action does, and nothing brings it back.
  await wait(1000);
  expect(screen.getByText(/N3W2CD/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Show the headline" }));
  await wait(1000);
  expect(screen.queryByText(/N3W2CD/)).not.toBeInTheDocument();
});

// Confidence, the headline and off the record

test("in 02 the console counts sealed confidence answers, never the numbers", async () => {
  consoleApi({ here: 2, contributors: [ANA, BEN], confidence_sealed: 1, confidence_expected: 2 });
  render(<PressDayConsole id={7} />);

  expect(await screen.findByText("1/2 confidence sealed")).toBeInTheDocument();
});

test("in 02 the console shows what success looks like between the story and the script", async () => {
  consoleApi({ success: "Every checkout on the new provider by March." });
  render(<PressDayConsole id={7} />);

  const success = await screen.findByText("Every checkout on the new provider by March.");
  const kicker = screen.getByText("Success looks like");
  const story = screen.getByText("We ship on the first.");
  const script = screen.getByLabelText("Read aloud");
  expect(story.compareDocumentPosition(kicker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(kicker.compareDocumentPosition(success) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(success.compareDocumentPosition(script) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("in 02 with no success line the console shows no kicker for it", async () => {
  consoleApi();
  render(<PressDayConsole id={7} />);

  await screen.findByText("We ship on the first.");
  expect(screen.queryByText("Success looks like")).not.toBeInTheDocument();
});

test("the create form has an optional success field of at most 500 characters", async () => {
  const calls = stubApi({
    "GET /api/press-days/": () => Response.json({ press_days: [] }),
    "POST /api/press-days/": () => Response.json(consoleData(), { status: 201 }),
  });
  const onOpen = vi.fn();
  render(<PressDayList onOpen={onOpen} />);

  const field = await screen.findByLabelText("Success looks like");
  expect(field.tagName).toBe("TEXTAREA");
  expect(field).toHaveAttribute("maxLength", "500");
  await userEvent.type(screen.getByLabelText("The decision's name"), "Launch in April");
  await userEvent.type(screen.getByLabelText("Edition date"), "2027-04-01");
  await userEvent.type(screen.getByLabelText("The story"), "We ship on the first.");
  await userEvent.type(field, "Nobody waits.");
  await userEvent.click(screen.getByRole("button", { name: "Create press day" }));

  await waitFor(() => expect(onOpen).toHaveBeenCalledWith(7));
  expect(calls.find((c) => c.method === "POST")?.body).toEqual({
    decision_name: "Launch in April",
    edition_date: "2027-04-01",
    story: "We ship on the first.",
    success: "Nobody waits.",
  });
});

test("in 02 the console has the script to read aloud, under the story", async () => {
  consoleApi({ phase_clock: { budget_seconds: 180, elapsed_seconds: 0 } });
  render(<PressDayConsole id={7} />);

  const script = await screen.findByLabelText("Read aloud");
  expect(script).toHaveClass("ae-paper", "read-aloud");
  const lines = Array.from(script.querySelectorAll("p")).map((p) => p.textContent);
  expect(lines).toEqual(["SayRead aloud · stay neutral", `“${BEFORE_WE_START_SCRIPT}”`]);
  const story = screen.getByText("We ship on the first.");
  expect(story.compareDocumentPosition(script) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("in 02 the console's clock shows time left against the budget, and the time spent", async () => {
  consoleApi({ phase_clock: { budget_seconds: 180, elapsed_seconds: 132 } });
  render(<PressDayConsole id={7} />);

  const timer = await screen.findByRole("timer", { name: "Time left" });
  expect(timer).toHaveTextContent("0:48");
  expect(screen.getByText("budget 3:00")).toBeInTheDocument();
  expect(screen.getByText("2:12 elapsed")).toBeInTheDocument();
});

test("past 02's budget the console's clock shows the overrun in accent", async () => {
  consoleApi({ phase_clock: { budget_seconds: 180, elapsed_seconds: 220 } });
  render(<PressDayConsole id={7} />);

  const timer = await screen.findByRole("timer", { name: "Over budget" });
  expect(timer).toHaveTextContent("+0:40");
  expect(timer).toHaveClass("ae-timer-over");
  expect(screen.getByText("3:40 elapsed")).toBeInTheDocument();
});

test.each([
  [["Ana"], "Moving on now marks Ana as missing the first confidence answer."],
  [["Ana", "Ben"], "Moving on now marks Ana and Ben as missing the first confidence answer."],
  [["Ana", "Ben", "Cy"], "Moving on now marks Ana, Ben and Cy as missing the first confidence answer."],
])("in 02 a Hold names who hasn't sealed: %j", async (names, sentence) => {
  const contributors = names.map((name, i) => ({ ...ANA, id: i + 1, name, confidence_sealed: false }));
  const sealed = { ...ANA, id: 9, name: "Dee", confidence_sealed: true };
  const late = { ...BEN, id: 10, name: "Eve" };
  consoleApi({ here: names.length + 2, contributors: [...contributors, sealed, late] });
  render(<PressDayConsole id={7} />);

  const hold = (await screen.findByText(/Moving on now marks/)).closest("p")!;
  expect(hold).toHaveTextContent(
    `Hold ${sentence} They can still write, share and help choose the lead.`,
  );
  expect(within(hold).getByText("Hold")).toHaveClass("ae-chip-hold");
  const button = screen.getByRole("button", { name: "Show the headline" });
  expect(hold.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(button).toBeEnabled();
});

test("in 02 there is no Hold once everyone who can has sealed", async () => {
  consoleApi({ here: 2, contributors: [ANA, BEN] });
  render(<PressDayConsole id={7} />);

  await screen.findByRole("button", { name: "Show the headline" });
  expect(screen.queryByText(/Moving on now marks/)).not.toBeInTheDocument();
});

test("after 02 the console shows no Hold for someone who never sealed", async () => {
  consoleApi({ phase: phase("03"), here: 1, contributors: [{ ...ANA, confidence_sealed: false }] });
  render(<PressDayConsole id={7} />);

  await screen.findByRole("heading", { name: "The headline" });
  expect(screen.queryByText(/Moving on now marks/)).not.toBeInTheDocument();
});

test("looking back at 02 shows none of its script, clock, Hold or next step", async () => {
  consoleApi({
    phase: phase("03"),
    phase_clock: { budget_seconds: 60, elapsed_seconds: 10 },
    here: 1,
    contributors: [{ ...ANA, confidence_sealed: false }],
  });
  render(<PressDayConsole id={7} />);
  await screen.findByRole("heading", { name: "The headline" });

  lookBack("02 Before we start");

  expect(mainColumn()).toHaveTextContent("ABC234");
  expect(screen.queryByText(BEFORE_WE_START_SCRIPT, { exact: false })).not.toBeInTheDocument();
  expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  expect(screen.queryByText(/Moving on now marks/)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Show the headline" })).not.toBeInTheDocument();
});

const CUE = "State it as fact, not a question. No “what if” or “imagine”. The room's job is to put the pieces together.";

test("in 03 the console has the read-aloud script, with its pauses, in order", async () => {
  consoleApi({ phase: phase("03") });
  render(<PressDayConsole id={7} />);

  const script = await screen.findByLabelText("Read aloud");
  expect(script).toHaveClass("ae-paper");
  expect(within(script).getByText("Launch in April fails").closest(".ae-headline")).toHaveClass("ae-headline-sm");
  const lines = Array.from(script.querySelectorAll("p")).map((p) => p.textContent);
  expect(lines).toEqual([
    "The Advance EditionThursday, April 1, 2027",
    "It's April 1, 2027.",
    "‖ Pause",
    "Launch in April fails",
    "Each of you may hold a piece of why.",
    "‖ Pause · let it land",
    "Alone, in silence, write every reason it failed.",
  ]);
  for (const rule of [VALUES_SEALED, WHO_NOT_WHAT, COUNTS_ONLY, REPLIES_LOCKED]) {
    expect(screen.queryByText(rule)).not.toBeInTheDocument();
  }
});

test("in 03 the console cues how to state it, and what to say and avoid", async () => {
  consoleApi({ phase: phase("03") });
  render(<PressDayConsole id={7} />);

  const cue = await screen.findByText(CUE, { exact: false });
  expect(cue).toHaveTextContent(`Cue ${CUE}`);
  expect(within(cue).getByText("Cue")).toHaveClass("ae-chip");
  const frame = screen.getByRole("region", { name: "Hold the frame" });
  expect(within(frame).getByRole("heading", { name: "Hold the frame" })).toBeInTheDocument();
  expect(within(frame).getByText("Softening the frame is the first mistake Klein names")).toBeInTheDocument();
  const say = within(frame).getByRole("list", { name: "Say" });
  expect(within(say).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "“It failed.”",
    "“Why did it fail?”",
    "“What did we do, or not do?”",
  ]);
  expect(within(say).getByText("we").tagName).toBe("EM");
  const avoid = within(frame).getByRole("list", { name: "Avoid" });
  const struck = within(avoid).getAllByRole("listitem");
  expect(struck.map((li) => li.textContent)).toEqual([
    "“What could go wrong?”",
    "“If it were to fail…”",
    "“Any risks we should think about?”",
  ]);
  for (const li of struck) expect(li.firstElementChild?.tagName).toBe("DEL");
});

test("in 03 the sequence reminds to read aloud, then goes off the record", async () => {
  const { calls } = consoleApi({ phase: phase("03"), writing_seconds: 90 });
  render(<PressDayConsole id={7} />);

  const sequence = await screen.findByRole("region", { name: "Sequence" });
  const steps = within(sequence).getAllByRole("listitem");
  expect(steps.map((s) => s.querySelector("strong")?.textContent)).toEqual([
    "Reveal on every screen",
    "Read it aloud",
    "Start the 1:30 clock",
  ]);
  expect(steps[0]).toHaveClass("step-done");
  expect(steps[0]).toHaveTextContent("Phones and the shared screen switch together");
  expect(within(steps[0] as HTMLElement).getByText("✓")).toHaveClass("ae-chip");
  expect(steps[1]).not.toHaveClass("step-done");
  expect(steps[1]).toHaveTextContent("Slowly. Pause where marked.");
  expect(steps[2]).toHaveTextContent("Phones open private notes");
  expect(screen.queryByRole("button", { name: /Advance/ })).not.toBeInTheDocument();
  expect(within(sequence).getByText("You can start now, but read it aloud first.")).toBeInTheDocument();

  await userEvent.click(within(steps[1] as HTMLElement).getByRole("button", { name: "Done" }));

  expect(steps[1]).toHaveClass("step-done");
  expect(within(steps[1] as HTMLElement).getByText("✓ Read")).toHaveClass("ae-chip");
  expect(within(steps[1] as HTMLElement).queryByRole("button")).not.toBeInTheDocument();
  expect(within(sequence).getByText("Ready. The clock starts on every phone at once.")).toBeInTheDocument();
  expect(screen.queryByText("You can start now, but read it aloud first.")).not.toBeInTheDocument();

  const go = within(sequence).getByRole("button", { name: "Go off the record" });
  expect(go).toHaveClass("ae-btn-primary");
  expect(screen.getAllByRole("button").filter((b) => b.classList.contains("ae-btn-primary"))).toEqual([go]);
  await userEvent.click(go);
  await waitFor(() =>
    expect(calls.find((c) => c.url === "/api/press-days/7/advance/")?.body).toEqual({ phase: "03" }),
  );
});

test("Go off the record works without reading aloud first", async () => {
  const { calls } = consoleApi({ phase: phase("03") });
  render(<PressDayConsole id={7} />);

  await userEvent.click(await screen.findByRole("button", { name: "Go off the record" }));

  await waitFor(() =>
    expect(calls.find((c) => c.url === "/api/press-days/7/advance/")?.body).toEqual({ phase: "03" }),
  );
});

test.each(["02", "04"])("in %s the console has none of 03's lines", async (code) => {
  consoleApi({ phase: phase(code), seconds_left: 300 });
  render(<PressDayConsole id={7} />);

  await screen.findByRole("heading", { name: phase(code).name });
  expect(screen.queryByText("‖ Pause")).not.toBeInTheDocument();
  expect(screen.queryByText(CUE, { exact: false })).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Hold the frame" })).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Sequence" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Go off the record" })).not.toBeInTheDocument();
});

test("the track marks the phases before the current one as done", async () => {
  consoleApi({ phase: phase("03") });
  render(<PressDayConsole id={7} />);

  const track = await screen.findByRole("list", { name: "Phases" });
  const [, before, now, after] = within(track).getAllByRole("listitem");
  expect(before).toHaveClass("ae-phase-done");
  expect(now).toHaveAttribute("aria-current", "step");
  expect(after).toHaveClass("ae-phase-later");
});

test("the script's month is the edition date's, even on the 1st west of UTC", async () => {
  vi.stubEnv("TZ", "America/Los_Angeles");
  consoleApi({ phase: phase("03"), edition_date: "2027-05-01" });
  render(<PressDayConsole id={7} />);

  expect(await screen.findByText("It's May 1, 2027.")).toBeInTheDocument();
  expect(screen.getByText("Saturday, May 1, 2027")).toBeInTheDocument();
});

const WRITING: Partial<ConsoleState> = {
  phase: phase("04"),
  seconds_left: 151,
  here: 2,
  contributors: [
    { ...ANA, notes: 3, notes_since_prompt: 0 },
    { ...BEN, notes: 0, notes_since_prompt: 0 },
  ],
};

function noteCounts(): string[] {
  const list = screen.getByRole("list", { name: "Contributors · notes so far" });
  return within(list)
    .getAllByRole("listitem")
    .map((li) => li.textContent ?? "");
}

function pips(name: string): string[] {
  const row = within(screen.getByRole("list", { name: "Contributors · notes so far" }))
    .getByText(name)
    .closest("li")!;
  return [...row.querySelectorAll(".pip")].map((pip) => pip.className.replace("pip ", ""));
}

test("in 04 before the prompt the console shows the time in two parts and each person's count", async () => {
  consoleApi(WRITING);
  render(<PressDayConsole id={7} />);

  expect(await screen.findByLabelText("Time left")).toHaveTextContent("2:31");
  expect(screen.getByText("left · 2:29 of 5:00")).toBeInTheDocument();
  expect(screen.getByText("Open · 2:30")).toBeInTheDocument();
  expect(screen.getByText("Prompt · 2:30")).toBeInTheDocument();
  expect(screen.getByText("0:00")).toBeInTheDocument();
  expect(screen.getByText("5:00")).toBeInTheDocument();
  expect(screen.queryByText(/prompt sent/)).not.toBeInTheDocument();
  expect(noteCounts()).toEqual(["Ana3", "Ben0"]);
  expect(pips("Ana")).toEqual(["pip-before", "pip-before", "pip-before"]);
  expect(pips("Ben")).toEqual([]);
  expect(screen.getByText("Before the prompt")).toBeInTheDocument();
  expect(screen.getByText("Since “what did we do”")).toBeInTheDocument();
  expect(screen.getByText(COUNTS_ONLY)).toBeInTheDocument();
  expect(screen.getByText(REPLIES_LOCKED)).toBeInTheDocument();
  expect(screen.queryByText("Prompt live")).not.toBeInTheDocument();
  expect(screen.queryByText("On phones now")).not.toBeInTheDocument();
  expect(screen.queryByText(/since prompt/)).not.toBeInTheDocument();
});

test("from the prompt on the console says it is live, what the phones show and who wrote since", async () => {
  useFakePolling();
  const { server } = consoleApi(WRITING);
  render(<PressDayConsole id={7} />);
  await wait(0);

  server.state = {
    ...server.state,
    seconds_left: 150,
    contributors: [
      { ...ANA, notes: 3, notes_since_prompt: 1 },
      { ...BEN, notes: 2, notes_since_prompt: 0 },
    ],
  };
  await wait(1000);

  expect(screen.getByText("Prompt live")).toHaveClass("ae-chip-role");
  const box = screen.getByLabelText("On phones now");
  expect(box).toHaveTextContent("On phones now“Name something we did, or didn't do, that caused this.”");
  expect(within(box).getByText("we").tagName).toBe("EM");
  expect(screen.getByText("2:30 prompt sent ✓")).toBeInTheDocument();
  expect(noteCounts()).toEqual(["Ana3 · +1 since prompt", "Ben2 · none since prompt"]);
  expect(pips("Ana")).toEqual(["pip-before", "pip-before", "pip-since"]);
  expect(pips("Ben")).toEqual(["pip-before", "pip-before"]);
  expect(screen.queryByText("Read the prompt aloud")).not.toBeInTheDocument();
});

test("the console's two parts of writing time are the server's", async () => {
  consoleApi({ ...WRITING, writing_seconds: 90, prompt_at_seconds_left: 45, seconds_left: 45 });
  render(<PressDayConsole id={7} />);

  expect(await screen.findByText("Open · 0:45")).toBeInTheDocument();
  expect(screen.getByText("Prompt · 0:45")).toBeInTheDocument();
  expect(screen.getByText("0:45 prompt sent ✓")).toBeInTheDocument();
  expect(screen.getByText("left · 0:45 of 1:30")).toBeInTheDocument();
  expect(screen.getByText("1:30")).toBeInTheDocument();
});

test("when writing time is over the prompt is no longer live but its box and counts stay", async () => {
  consoleApi({ ...WRITING, seconds_left: 0, contributors: [{ ...ANA, notes: 2, notes_since_prompt: 2 }] });
  render(<PressDayConsole id={7} />);

  expect(await screen.findByLabelText("On phones now")).toBeInTheDocument();
  expect(screen.queryByText("Prompt live")).not.toBeInTheDocument();
  expect(screen.getByText("left · 5:00 of 5:00")).toBeInTheDocument();
  expect(noteCounts()).toEqual(["Ana2 · +2 since prompt"]);
});

test("in 04 the aside totals the room's notes, and from the prompt how many came since", async () => {
  useFakePolling();
  const { server } = consoleApi(WRITING);
  render(<PressDayConsole id={7} />);
  await wait(0);

  const total = screen.getByRole("region", { name: "The room · total" });
  expect(total).toHaveTextContent("The room · total3notes written");
  expect(total).not.toHaveTextContent("since the prompt");

  server.state = {
    ...server.state,
    seconds_left: 100,
    contributors: [
      { ...ANA, notes: 4, notes_since_prompt: 1 },
      { ...BEN, notes: 2, notes_since_prompt: 2 },
    ],
  };
  await wait(1000);
  expect(total).toHaveTextContent("The room · total6notes written3 since the prompt");
});

test("with nobody in the room the console's totals read 0", async () => {
  consoleApi({ ...WRITING, contributors: [], seconds_left: 10 });
  render(<PressDayConsole id={7} />);

  expect(await screen.findByRole("region", { name: "The room · total" })).toHaveTextContent(
    "The room · total0notes written0 since the prompt",
  );
});

test("04's advance goes on the record and says the phones stop at the server's time", async () => {
  consoleApi({ ...WRITING, writing_seconds: 240, seconds_left: 0, contributors: [{ ...ANA, owner: true }] });
  render(<PressDayConsole id={7} />);

  expect(await screen.findByRole("button", { name: "Go on the record" })).toBeEnabled();
  expect(
    screen.getByText("Phones show “Writing time is over” at 4:00. You still start the round."),
  ).toBeInTheDocument();
});

test("advance stays disabled in 04 until writing time is over", async () => {
  useFakePolling();
  const { server } = consoleApi({ phase: phase("04"), seconds_left: 1, contributors: [{ ...ANA, owner: true }] });
  render(<PressDayConsole id={7} />);
  await wait(0);

  expect(screen.getByRole("button", { name: "Go on the record" })).toBeDisabled();
  expect(screen.getByText("Writing time isn't over")).toBeInTheDocument();

  server.state = { ...server.state, seconds_left: 0 };
  await wait(1000);

  expect(screen.getByRole("button", { name: "Go on the record" })).toBeEnabled();
  expect(screen.queryByText("Writing time isn't over")).not.toBeInTheDocument();
});

// Looking back at finished phases

/** A press day in 08 with every earlier phase's record filled in. Ben joined in 05. */
function inEight(): Partial<ConsoleState> {
  return {
    phase: phase("08"),
    here: 2,
    confidence_sealed: 1,
    confidence_expected: 1,
    contributors: [
      { ...ANA, owner: true, notes: 0, notes_written: 2, notes_since_prompt: null },
      { ...BEN, notes: 0, notes_written: null, notes_since_prompt: null },
    ],
    round: {
      order: [{ id: 1, name: "Ana", owner: true }],
      speaker: null,
      pass: 2,
      turn: 3,
      chosen: false,
      piece: null,
      over: true,
      pieces: [{ id: 20, speaker: "Ana", text: "We hired late", also_said: [] }],
    },
    board: {
      version: 2,
      items: [
        {
          id: 1,
          title: "Hiring",
          pieces: [
            {
              id: 20,
              speaker: "Ana",
              text: "We hired late",
              also_said: [],
              questions: [{ id: 5, text: "How late?", answer: "Two months", closed: false }],
            },
          ],
        },
      ],
    },
    vote: {
      due: 2,
      in: 1,
      of: 1,
      revealed: true,
      results: [{ id: 1, title: "Hiring", votes: 2, tied: false }],
      top: [1],
      voted: ["Ana"],
    },
    correction: {
      working: 1,
      items: [
        {
          id: 1,
          title: "Hiring",
          pieces: [{ id: 20, speaker: "Ana", text: "We hired late" }],
          fix: "Hire in January",
          accepted: false,
          owner: "Ana",
          owner_id: 1,
          votes: 2,
          sign: "No offers out by February",
          missing: [],
        },
      ],
    },
  };
}

/** The main column, which shows the phase looked at; the sidebar is outside it. */
function mainColumn(): HTMLElement {
  return screen.getByRole("heading", { level: 1 }).closest("section")!;
}

function lookBack(name: string) {
  fireEvent.click(screen.getByRole("button", { name: `Look back at ${name}` }));
}

/** Every control in the main column but the look-back navigation itself. */
function writingControls(): HTMLElement[] {
  const column = within(mainColumn());
  const navigation = /^(Previous phase|Next phase|Back to live: .*)$/;
  return [
    ...column.queryAllByRole("button").filter((b) => !navigation.test(b.textContent ?? "")),
    ...column.queryAllByRole("textbox"),
    ...column.queryAllByRole("checkbox"),
    ...column.queryAllByRole("combobox"),
  ];
}

test("each finished phase is a look-back button; the live phase and later ones aren't", async () => {
  consoleApi(inEight());
  render(<PressDayConsole id={7} />);

  const track = await screen.findByRole("list", { name: "Phases" });
  const buttons = within(track).getAllByRole("button");
  expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
    "Look back at 02 Before we start",
    "Look back at 03 The headline",
    "Look back at 04 Off the record",
    "Look back at 05 On the record",
    "Look back at 06b Putting it together",
    "Look back at 07 Choosing the lead",
  ]);
});

test("looking back shows each finished phase read-only, with no Advance", async () => {
  consoleApi(inEight());
  render(<PressDayConsole id={7} />);
  await screen.findByRole("button", { name: "Advance to 10 Corrected edition" });

  const expected: [string, string][] = [
    ["02 Before we start", "ABC234"],
    ["03 The headline", "Launch in April"],
    ["04 Off the record", "Ana2BenJoined later"],
    ["05 On the record", "Everyone has passed"],
    ["06b Putting it together", "How late?"],
    ["07 Choosing the lead", "Hiring"],
  ];
  for (const [name, content] of expected) {
    lookBack(name);
    expect(mainColumn()).toHaveTextContent(content);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(name.split(" ").slice(1).join(" "));
    expect(within(mainColumn()).getByText("Looking back · read-only · as the press day is now")).toBeInTheDocument();
    expect(writingControls()).toEqual([]);
    expect(screen.queryByRole("button", { name: /^Advance/ })).not.toBeInTheDocument();
  }
  // In 03, the script and how to hold the frame, but not the sequence or its action.
  lookBack("03 The headline");
  expect(screen.getByLabelText("Read aloud")).toHaveTextContent("‖ Pause · let it land");
  expect(screen.getByText(CUE, { exact: false })).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Hold the frame" })).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Sequence" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Go off the record" })).not.toBeInTheDocument();
  expect(screen.queryByText("You can start now, but read it aloud first.")).not.toBeInTheDocument();
  // In 04, no timer or prompt; in 06b, the answer as well as the question.
  lookBack("04 Off the record");
  expect(screen.queryByLabelText("Time left")).not.toBeInTheDocument();
  expect(screen.queryByText("On phones now")).not.toBeInTheDocument();
  expect(screen.queryByText("Contributors · notes so far")).not.toBeInTheDocument();
  expect(document.querySelector(".pip")).toBeNull();
  // The rules that applied then still show.
  expect(screen.getByText(COUNTS_ONLY)).toBeInTheDocument();
  expect(screen.getByText(REPLIES_LOCKED)).toBeInTheDocument();
  lookBack("02 Before we start");
  expect(screen.getByText(VALUES_SEALED)).toBeInTheDocument();
  lookBack("06b Putting it together");
  expect(mainColumn()).toHaveTextContent("Two months");
});

test("from 10, looking back at 08 shows each fix as text and nothing that writes", async () => {
  consoleApi({ ...inEight(), phase: phase("10") });
  render(<PressDayConsole id={7} />);
  await screen.findByRole("button", { name: "Look back at 08 The correction" });

  lookBack("08 The correction");

  expect(within(mainColumn()).getByLabelText("Correction for Hiring")).toHaveTextContent("What we'll do differentlyHire in JanuaryOwnerAnaSign to watchNo offers out by February");
  expect(writingControls()).toEqual([]);
  // The screen has moved on to 10, so the working item isn't marked as on it.
  expect(screen.queryByText("On the screen and phones")).not.toBeInTheDocument();
});

test("back to live returns to the live phase with its controls", async () => {
  consoleApi(inEight());
  render(<PressDayConsole id={7} />);
  await screen.findByRole("button", { name: "Advance to 10 Corrected edition" });

  lookBack("06b Putting it together");
  const track = screen.getByRole("list", { name: "Phases" });
  const viewed = within(track).getByRole("button", { name: "Look back at 06b Putting it together" }).closest("li");
  expect(viewed).toHaveAttribute("aria-current", "page");
  expect(within(track).getAllByRole("listitem").at(-2)).toHaveAttribute("aria-current", "step");

  fireEvent.click(screen.getByRole("button", { name: "Back to live: 08 The correction" }));

  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The correction");
  expect(screen.getByLabelText("What we'll do differently")).toHaveValue("Hire in January");
  expect(screen.getByRole("button", { name: "Advance to 10 Corrected edition" })).toBeInTheDocument();
  expect(screen.queryByText("Looking back · read-only · as the press day is now")).not.toBeInTheDocument();
  expect(viewed).not.toHaveAttribute("aria-current");
});

test("previous and next step through the phases and stop at the live one", async () => {
  consoleApi(inEight());
  render(<PressDayConsole id={7} />);
  await screen.findByRole("button", { name: "Advance to 10 Corrected edition" });
  const heading = () => screen.getByRole("heading", { level: 1 }).textContent;

  fireEvent.click(screen.getByRole("button", { name: "Previous phase" }));
  expect(heading()).toBe("Choosing the lead");
  fireEvent.click(screen.getByRole("button", { name: "Previous phase" }));
  expect(heading()).toBe("Putting it together");
  fireEvent.click(screen.getByRole("button", { name: "Next phase" }));
  expect(heading()).toBe("Choosing the lead");
  fireEvent.click(screen.getByRole("button", { name: "Next phase" }));
  expect(heading()).toBe("The correction");
  expect(screen.queryByRole("button", { name: "Next phase" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Advance to 10 Corrected edition" })).toBeInTheDocument();

  lookBack("02 Before we start");
  expect(screen.queryByRole("button", { name: "Previous phase" })).not.toBeInTheDocument();
});

test("in 02 there is nothing to look back at", async () => {
  consoleApi();
  render(<PressDayConsole id={7} />);

  const track = await screen.findByRole("list", { name: "Phases" });
  expect(within(track).queryAllByRole("button")).toEqual([]);
  expect(screen.queryByRole("button", { name: "Previous phase" })).not.toBeInTheDocument();
});

test("the sidebar stays live while looking back", async () => {
  consoleApi(inEight());
  render(<PressDayConsole id={7} />);
  await screen.findByRole("button", { name: "Advance to 10 Corrected edition" });

  lookBack("02 Before we start");

  expect(screen.getByRole("button", { name: "Remove Ana" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "New rejoin code for Ana" })).toBeInTheDocument();
  // Both follow the live phase, 08: the owner can't be marked and confidence isn't shown.
  expect(screen.queryByRole("button", { name: "Mark Ben as the owner" })).not.toBeInTheDocument();
  expect(screen.queryByText(/confidence sealed/i)).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Remove Ana" }));
  expect(await screen.findByText("1 here")).toBeInTheDocument();
  expect(mainColumn()).toHaveTextContent("ABC234");
});

test("a live phase moved on elsewhere keeps the look back and renames Back to live", async () => {
  useFakePolling();
  const { server } = consoleApi(inEight());
  render(<PressDayConsole id={7} />);
  await wait(0);

  lookBack("05 On the record");
  server.state = { ...server.state, phase: phase("10") };
  await wait(1000);

  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("On the record");
  expect(screen.getByRole("button", { name: "Back to live: 10 Corrected edition" })).toBeInTheDocument();
});

test("Advance's hints stay with Advance, on the live phase only", async () => {
  const state = inEight();
  const unready = { ...state.correction!.items[0]!, sign: "", missing: ["sign" as const] };
  consoleApi({ ...state, correction: { working: 1, items: [unready] } });
  render(<PressDayConsole id={7} />);
  await screen.findByRole("button", { name: "Advance to 10 Corrected edition" });
  expect(within(mainColumn()).getByText("Not ready to print")).toBeInTheDocument();

  lookBack("07 Choosing the lead");

  expect(within(mainColumn()).queryByText("Not ready to print")).not.toBeInTheDocument();
  // The banner still says what 08 needs.
  expect(
    within(screen.getByRole("region", { name: "Live checks" })).getByText(
      "Not ready to print: 1 · Hiring needs a sign to watch",
    ),
  ).toBeInTheDocument();
});

// The tab title

test("the tab names the console, the live phase and the decision, and follows an advance", async () => {
  consoleApi();
  render(<PressDayConsole id={7} />);
  await waitFor(() => expect(document.title).toBe("Console · Before we start · Launch in April"));

  await userEvent.click(screen.getByRole("button", { name: "Show the headline" }));

  await waitFor(() => expect(document.title).toBe("Console · The headline · Launch in April"));
});

test("the tab follows another tab's advance, and nothing else that changes", async () => {
  useFakePolling();
  const { server } = consoleApi({ phase: phase("02") });
  render(<PressDayConsole id={7} />);
  await wait(0);
  expect(document.title).toBe("Console · Before we start · Launch in April");

  server.state = { ...server.state, here: 3, join_code: "XYZ789", contributors: [ANA] };
  await wait(1000);
  expect(screen.getByText("3 here")).toBeInTheDocument();
  expect(document.title).toBe("Console · Before we start · Launch in April");

  server.state = { ...server.state, phase: phase("05") };
  await wait(1000);
  expect(document.title).toBe("Console · On the record · Launch in April");
});

test("while the clock runs, the tab leads with the time left and counts down with the page's timer", async () => {
  useFakePolling();
  const { server } = consoleApi({ phase: phase("04"), seconds_left: 272 });
  render(<PressDayConsole id={7} />);
  await wait(0);
  expect(document.title).toBe("4:32 · Console · Off the record · Launch in April");

  server.state = { ...server.state, seconds_left: 61 };
  await wait(1000);
  expect(document.title).toBe("1:01 · Console · Off the record · Launch in April");
  expect(document.title.split(" · ")[0]).toBe(screen.getByRole("timer", { name: "Time left" }).textContent);
});

test("when the time runs out, the tab says so", async () => {
  consoleApi({ phase: phase("04"), seconds_left: 0 });
  render(<PressDayConsole id={7} />);

  await waitFor(() => expect(document.title).toBe("Time's up · Console · Off the record · Launch in April"));
});

test("advancing out of the clock's phase takes the time off the tab", async () => {
  useFakePolling();
  let state = consoleData({ phase: phase("04"), seconds_left: 0, contributors: [{ ...ANA, owner: true }] });
  stubApi({
    "GET /api/press-days/7/": () => Response.json(state),
    "POST /api/press-days/7/advance/": () => {
      state = { ...state, phase: phase("05"), seconds_left: null };
      return Response.json(state);
    },
  });
  render(<PressDayConsole id={7} />);
  await wait(0);
  expect(document.title).toBe("Time's up · Console · Off the record · Launch in April");

  fireEvent.click(screen.getByRole("button", { name: "Go on the record" }));
  await wait(0);

  expect(document.title).toBe("Console · On the record · Launch in April");
});

test("looking back while the clock runs keeps the time in the tab", async () => {
  consoleApi({ phase: phase("04"), seconds_left: 272 });
  render(<PressDayConsole id={7} />);
  await screen.findByRole("timer", { name: "Time left" });

  lookBack("02 Before we start");

  expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  expect(document.title).toBe("4:32 · Console · Off the record · Launch in April");
});

test("the time in the tab needs no timer of its own", async () => {
  useFakePolling();
  const setInterval = vi.spyOn(window, "setInterval");
  consoleApi({ phase: phase("04"), seconds_left: 272 });
  render(<PressDayConsole id={7} />);
  await wait(0);

  expect(document.title).toBe("4:32 · Console · Off the record · Launch in April");
  // The next poll, and nothing else.
  expect(vi.getTimerCount()).toBe(1);
  expect(setInterval).not.toHaveBeenCalled();
});

test("looking back leaves the tab on the live phase", async () => {
  consoleApi(inEight());
  render(<PressDayConsole id={7} />);
  await screen.findByRole("button", { name: "Advance to 10 Corrected edition" });

  lookBack("04 Off the record");

  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Off the record");
  expect(document.title).toBe("Console · The correction · Launch in April");
});

test("a blank decision name is left out of the tab rather than shown empty", async () => {
  consoleApi({ decision_name: "" });
  render(<PressDayConsole id={7} />);

  await waitFor(() => expect(document.title).toBe("Console · Before we start"));
});

test("the tab keeps its own title until the press day loads, and gets it back on leaving", async () => {
  consoleApi();
  const { unmount } = render(<PressDayConsole id={7} />);
  expect(document.title).toBe("Premortem Panel");
  await waitFor(() => expect(document.title).toBe("Console · Before we start · Launch in April"));

  unmount();

  expect(document.title).toBe("Premortem Panel");
});

/** A press day printed at the end of the demo: Ben removed, Dee joined late, 05 ran over. */
function printedState(): Partial<ConsoleState> {
  const seatless = { late_acknowledged: null, locked: null, notes: null, notes_written: null, notes_since_prompt: null, confidence_sealed: null };
  return {
    phase: phase("10"),
    printed_at: "2027-04-01T12:00:00+00:00",
    join_code: null,
    public_url: "https://room.example",
    here: 2,
    confidence_sealed: null,
    confidence_expected: null,
    contributors: [
      { id: 1, name: "Ana", email: "ana@example.com", joined_late: false, removed: false, owner: true, ...seatless },
      { id: 2, name: "Ben", email: "ben@example.com", joined_late: false, removed: true, owner: false, ...seatless },
      { id: 4, name: "Dee", email: "dee@example.com", joined_late: true, removed: false, owner: false, ...seatless },
    ],
    correction: {
      working: null,
      items: [
        { id: 31, title: "Hiring", pieces: [], fix: "Hire in January", accepted: false, owner: "Ana", owner_id: null, sign: "No offers", missing: [], votes: 5 },
        { id: 32, title: "Testing", pieces: [], fix: "Test in March", accepted: false, owner: "Dee", owner_id: null, sign: "No plan", missing: [], votes: 1 },
      ],
    },
    closing: {
      printed: true,
      call: "go",
      totals: { confidence: null, said_everything: null },
      confidence_in: null,
      confidence_of: null,
      said_in: null,
      said_of: null,
      call_made: null,
    },
    metrics: {
      people: { joined: 3, joined_late: 1, removed: 1 },
      notes: { shared: 7, deleted_unshared: 2, already_said: 1 },
      board: { items: 4, questions_asked: 2, questions_answered: 1 },
      ballots: { cast: 3 },
      phases: [
        { phase: "02", name: "Before we start", budget_minutes: 3, seconds: 179 },
        { phase: "05", name: "On the record", budget_minutes: 15, seconds: 1020 },
        { phase: "10", name: "Corrected edition", budget_minutes: 5, seconds: 359 },
      ],
    },
  };
}

test("a printed console has no look back, no phone link and nobody to act on", async () => {
  consoleApi(printedState());
  render(<PressDayConsole id={7} />);
  await screen.findByRole("article", { name: "Corrected edition" });

  const track = screen.getByRole("list", { name: "Phases" });
  expect(within(track).queryAllByRole("button")).toHaveLength(0);
  expect(screen.queryByRole("button", { name: "Previous phase" })).not.toBeInTheDocument();
  expect(screen.queryByText(/Phone link/)).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Open the shared screen" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Remove / })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^New rejoin code/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Let .* in$/ })).not.toBeInTheDocument();
  expect(screen.queryByText(/Wrong rejoin codes/)).not.toBeInTheDocument();
  expect(screen.queryByText(/L1 · .* · Joined late/)).not.toBeInTheDocument();
});

test("a printed console lists everyone who took part, marking who was removed", async () => {
  consoleApi(printedState());
  render(<PressDayConsole id={7} />);
  expect(await screen.findByText("Who took part")).toBeInTheDocument();
  const people = screen.getByText("Who took part").nextElementSibling as HTMLElement;
  expect(within(people).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "Ana · ana@example.com · Owner",
    "Ben · ben@example.com · Removed",
    "Dee · dee@example.com",
  ]);
});

test("a printed console shows how it went beside the edition, with each item's votes", async () => {
  consoleApi(printedState());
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

test("the list says when a press day printed, and the phase of one still running", async () => {
  stubApi({
    "GET /api/press-days/": () =>
      Response.json({
        press_days: [
          { id: 7, decision_name: "Launch in April", edition_date: "2027-04-01", phase: phase("10"), printed_at: "2027-04-01T12:00:00+00:00" },
          { id: 8, decision_name: "Move offices", edition_date: "2027-05-01", phase: phase("05"), printed_at: null },
        ],
      }),
  });
  render(<PressDayList onOpen={() => undefined} />);
  expect(await screen.findByText(/Printed Apr 1, 2027/)).toBeInTheDocument();
  expect(screen.getByText(/05 On the record/)).toBeInTheDocument();
  expect(screen.queryByText(/10 Corrected edition/)).not.toBeInTheDocument();
});

// The live checks banner

test("the banner sits right under the phase track, outside the columns, and shows only with a check open", async () => {
  useFakePolling();
  const { server } = consoleApi({ here: 1, contributors: [ANA] });
  const { container } = render(<PressDayConsole id={7} />);
  await wait(0);

  const banner = screen.getByRole("region", { name: "Live checks" });
  expect(banner.previousElementSibling).toBe(screen.getByRole("list", { name: "Phases" }));
  expect(container.querySelector(".columns")).not.toContainElement(banner);
  expect(within(banner).getByText("Mark the owner")).toBeInTheDocument();
  expect(banner.querySelector(".ae-check-banner.ae-check-needed")).not.toBeNull();
  expect(screen.queryByText("None.")).not.toBeInTheDocument();
  expect(within(container.querySelector("aside")!).queryByText("Live checks")).not.toBeInTheDocument();

  server.state = { ...server.state, contributors: [{ ...ANA, owner: true }] };
  await wait(1000);
  expect(screen.queryByRole("region", { name: "Live checks" })).not.toBeInTheDocument();
});

test("the banner shows the most urgent check first and counts the rest", async () => {
  useFakePolling();
  const reply = { id: 5, speaker: "Ana", at: "2027-04-01T10:03:00+00:00", acknowledged: false };
  const { server } = consoleApi({
    phase: phase("04"),
    seconds_left: 30,
    here: 2,
    contributors: [{ ...ANA, locked: true }, BEN],
    over_time: { phase: phase("04"), minutes: 3 },
    owner_replies: [reply],
  });
  render(<PressDayConsole id={7} />);
  await wait(0);
  const banner = () => screen.getByRole("region", { name: "Live checks" });
  const title = () => banner().querySelector(".ae-check-title")!.textContent;

  // Mark the owner, wrong rejoin codes, Ben's late join and L3; the reply isn't open outside 05.
  expect(title()).toBe("Mark the owner");
  expect(within(banner()).getByText("3 more after this")).toBeInTheDocument();

  server.state = { ...server.state, contributors: [{ ...ANA, locked: true, owner: true }, BEN] };
  await wait(1000);
  expect(title()).toBe("Wrong rejoin codes for Ana");
  expect(within(banner()).getByText("2 more after this")).toBeInTheDocument();

  server.state = { ...server.state, contributors: [{ ...ANA, owner: true }, BEN] };
  await wait(1000);
  expect(title()).toBe("Ben is waiting to join");
  expect(within(banner()).getByText("1 more after this")).toBeInTheDocument();

  server.state = { ...server.state, contributors: [{ ...ANA, owner: true }, { ...BEN, late_acknowledged: true }] };
  await wait(1000);
  expect(title()).toBe("Off the record is 3 minutes over");
  expect(screen.queryByText(/more after this/)).not.toBeInTheDocument();
});

test("in 05 an owner reply comes before over time, the oldest reply first", async () => {
  const at = "2027-04-01T10:03:00+00:00";
  consoleApi({
    phase: phase("05"),
    contributors: [{ ...ANA, owner: true }],
    round: { order: [], speaker: null, pass: 1, turn: 1, chosen: false, piece: null, over: true, pieces: [] },
    over_time: { phase: phase("05"), minutes: 3 },
    owner_replies: [
      { id: 4, speaker: null, at, acknowledged: true },
      { id: 5, speaker: "Ben", at, acknowledged: false },
      { id: 6, speaker: null, at, acknowledged: false },
    ],
  });
  render(<PressDayConsole id={7} />);

  const banner = await screen.findByRole("region", { name: "Live checks" });
  expect(within(banner).getByText("Ana is responding to Ben's reason")).toBeInTheDocument();
  expect(within(banner).getByText("2 more after this")).toBeInTheDocument();
});

test("an unacknowledged owner reply leaves the banner once 05 is over", async () => {
  consoleApi({
    phase: phase("06b"),
    contributors: [{ ...ANA, owner: true }],
    owner_replies: [{ id: 5, speaker: "Ben", at: "2027-04-01T10:03:00+00:00", acknowledged: false }],
  });
  render(<PressDayConsole id={7} />);

  await screen.findByRole("heading", { level: 1 });
  expect(screen.queryByRole("region", { name: "Live checks" })).not.toBeInTheDocument();
});

test("while writing time runs, L3 says why it can't move on and has no button", async () => {
  consoleApi({
    phase: phase("04"),
    seconds_left: 30,
    contributors: [{ ...ANA, owner: true }],
    over_time: { phase: phase("04"), minutes: 2 },
  });
  render(<PressDayConsole id={7} />);

  const banner = await screen.findByRole("region", { name: "Live checks" });
  expect(within(banner).getByText("Off the record is 2 minutes over")).toBeInTheDocument();
  expect(within(banner).getByText("Writing time isn't over")).toBeInTheDocument();
  expect(within(banner).queryByRole("button")).not.toBeInTheDocument();
});

test("the banner follows the live phase while looking back, and its actions still work", async () => {
  consoleApi({ phase: phase("03"), here: 2, contributors: [{ ...ANA, owner: true }, BEN] });
  render(<PressDayConsole id={7} />);
  await screen.findByRole("region", { name: "Live checks" });

  lookBack("02 Before we start");
  const banner = screen.getByRole("region", { name: "Live checks" });
  expect(within(banner).getByText("Ben is waiting to join")).toBeInTheDocument();
  await userEvent.click(within(banner).getByRole("button", { name: "Let Ben in" }));

  await waitFor(() => expect(screen.queryByRole("region", { name: "Live checks" })).not.toBeInTheDocument());
});

test("no banner button is the accent primary", async () => {
  const at = "2027-04-01T10:03:00+00:00";
  for (const state of [
    { phase: phase("02"), contributors: [{ ...ANA, owner: true }, BEN] },
    {
      phase: phase("05"),
      contributors: [{ ...ANA, owner: true }],
      owner_replies: [{ id: 5, speaker: null, at, acknowledged: false }],
    },
    {
      phase: phase("06b"),
      contributors: [{ ...ANA, owner: true }],
      over_time: { phase: phase("06b"), minutes: 2 },
    },
  ]) {
    consoleApi(state);
    const { unmount } = render(<PressDayConsole id={7} />);
    const banner = await screen.findByRole("region", { name: "Live checks" });
    for (const button of within(banner).getAllByRole("button")) {
      expect(button).not.toHaveClass("ae-btn-primary");
    }
    unmount();
  }
});

test("once printed there is no banner, even with a check left open", async () => {
  consoleApi({
    phase: phase("10"),
    printed_at: "2027-04-01T11:00:00+00:00",
    contributors: [{ ...ANA, locked: true }],
    over_time: { phase: phase("10"), minutes: 2 },
  });
  render(<PressDayConsole id={7} />);

  await screen.findByRole("heading", { level: 1 });
  expect(screen.queryByRole("region", { name: "Live checks" })).not.toBeInTheDocument();
});

test("in 10, before printing, L3 has nothing to move on to", async () => {
  consoleApi({
    phase: phase("10"),
    contributors: [{ ...ANA, owner: true }],
    over_time: { phase: phase("10"), minutes: 1 },
  });
  render(<PressDayConsole id={7} />);

  const banner = await screen.findByRole("region", { name: "Live checks" });
  expect(within(banner).getByText("Corrected edition is 1 minute over")).toBeInTheDocument();
  expect(within(banner).queryByRole("button")).not.toBeInTheDocument();
});

test("in 05 a late join comes before an owner reply", async () => {
  consoleApi({
    phase: phase("05"),
    contributors: [{ ...ANA, owner: true }, BEN],
    round: { order: [], speaker: null, pass: 1, turn: 1, chosen: false, piece: null, over: true, pieces: [] },
    owner_replies: [{ id: 5, speaker: null, at: "2027-04-01T10:03:00+00:00", acknowledged: false }],
  });
  render(<PressDayConsole id={7} />);

  const banner = await screen.findByRole("region", { name: "Live checks" });
  expect(within(banner).getByText("Ben is waiting to join")).toBeInTheDocument();
  expect(within(banner).getByText("1 more after this")).toBeInTheDocument();
});

test("in 08 not ready to print comes before wrong rejoin codes and a late join", async () => {
  const state = inEight();
  const unready = { ...state.correction!.items[0]!, sign: "", missing: ["sign" as const] };
  consoleApi({
    ...state,
    contributors: [{ ...ANA, owner: true, locked: true }, BEN],
    correction: { working: 1, items: [unready] },
  });
  render(<PressDayConsole id={7} />);

  const banner = await screen.findByRole("region", { name: "Live checks" });
  expect(within(banner).getByText("Not ready to print: 1 · Hiring needs a sign to watch")).toBeInTheDocument();
  expect(within(banner).getByText("2 more after this")).toBeInTheDocument();
});
