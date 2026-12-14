import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { JoinedPhoneState, PastEdition, PhoneState } from "./api";
import { OFF_THE_RECORD } from "./headline";
import { Phone } from "./Phone";
import { phase, stubApi, useFakePolling, visit, wait } from "./testApi";

const JOINED: JoinedPhoneState = {
  removed: false,
  id: 1,
  joined_late: false,
  waiting: false,
  join_code: "ABC234",
  name: "Ana",
  rejoin_code: "K7M4QZ",
  decision_name: "Launch in April",
  edition_date: "2027-04-01",
  story: "We ship on the first.",
  success: "",
  phase: phase("02"),
  seconds_left: null,
  phase_clock: null,
  prompt_at_seconds_left: 150,
  confidence_sealed: false,
  confidence_count: null,
  owner: false,
  round: null,
  question: null,
  vote: null,
  correction: null,
  closing: null,
  notes: [],
};

/** A server where this browser has joined as `state`, or not at all when it is null, and whose
 * email took part in `editions`. */
function phoneApi(state: PhoneState | null, editions: PastEdition[] = []) {
  const server = { state, editions };
  const summaries = () =>
    server.editions.map((e, i) => ({
      id: 100 + i,
      decision_name: e.decision_name,
      edition_date: e.edition_date,
      printed_at: e.printed_at,
    }));
  const calls = stubApi({
    "GET /api/phone/editions/": () => Response.json({ editions: summaries() }),
    ...Object.fromEntries(
      editions.map((e, i) => [`GET /api/phone/editions/${100 + i}/`, () => Response.json(e)]),
    ),
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/phone/": () =>
      server.state ? Response.json(server.state) : Response.json({ error: "not joined" }, { status: 404 }),
    "POST /api/join/": (body) => {
      const { code, name } = body as { code: string; name: string };
      if (!["ABC234", "XYZ789"].includes(code)) {
        return Response.json({ error: "No press day has that code." }, { status: 404 });
      }
      server.state = { ...JOINED, join_code: code, name };
      return Response.json(server.state, { status: 201 });
    },
  });
  return { server, calls };
}

beforeEach(() => {
  visit("/join/");
  document.title = "Premortem Panel";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("a new phone joins with the code from its link and sees the story", async () => {
  const { calls } = phoneApi(null);
  visit("/join/?code=ABC234");
  render(<Phone />);

  expect(await screen.findByLabelText("Code")).toHaveValue("ABC234");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  expect(screen.getByLabelText("Your email")).toHaveAttribute("type", "email");
  await userEvent.type(screen.getByLabelText("Your email"), "ana@example.com");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
  expect(screen.getByText("We ship on the first.")).toBeInTheDocument();
  expect(screen.getByText("Waiting for the facilitator.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Join a different press day" })).toBeInTheDocument();
  expect(calls.find((c) => c.url === "/api/join/")?.body).toEqual({
    code: "ABC234",
    name: "Ana",
    email: "ana@example.com",
  });
});

const REASSURANCES = [
  "No account. Nothing to install.",
  "Off the record first. Only you can see your notes.",
  "Totals only. Your ratings are never shown on their own.",
];

test("the join form says what joining asks of you, under Join", async () => {
  phoneApi(null);
  render(<Phone />);

  const name = await screen.findByLabelText("Your name");
  expect(name).toHaveAccessibleDescription("Shown next to what you share on the record.");
  const join = screen.getByRole("button", { name: "Join" });
  for (const line of REASSURANCES) {
    const row = screen.getByText(line);
    expect(row).toHaveClass("hint");
    expect(join.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
  expect(screen.getAllByRole("button").filter((b) => b.classList.contains("ae-btn-primary"))).toEqual([join]);
});

test("a code from the link says so until it is edited", async () => {
  phoneApi(null);
  visit("/join/?code=ABC234");
  render(<Phone />);

  const code = await screen.findByLabelText("Code");
  expect(code).toHaveAccessibleDescription("✓ Filled from your link");
  fireEvent.change(code, { target: { value: "ABC23" } });
  fireEvent.change(code, { target: { value: "ABC234" } });
  expect(screen.queryByText("✓ Filled from your link")).not.toBeInTheDocument();
});

test("a code typed by hand has no hint", async () => {
  phoneApi(null);
  render(<Phone />);

  await userEvent.type(await screen.findByLabelText("Code"), "ABC234");
  expect(screen.queryByText("✓ Filled from your link")).not.toBeInTheDocument();
});

test("in 02 the brief names the decision in its kicker and shows what success looks like", async () => {
  phoneApi({ ...JOINED, success: "Every checkout on the new provider by March." });
  render(<Phone />);

  expect(await screen.findByText("02 · The story · Launch in April")).toBeInTheDocument();
  const title = screen.getByRole("heading", { name: "You're in, Ana" });
  expect(screen.getByText("02 · The story · Launch in April").compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const kicker = screen.getByText("Success looks like");
  expect(kicker).toHaveClass("ae-kicker-dim");
  const story = screen.getByText("We ship on the first.");
  const success = screen.getByText("Every checkout on the new provider by March.");
  expect(story.compareDocumentPosition(kicker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(kicker.compareDocumentPosition(success) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("in 02 with no success line the brief shows no kicker for it", async () => {
  phoneApi(JOINED);
  render(<Phone />);

  await screen.findByText("We ship on the first.");
  expect(screen.queryByText("Success looks like")).not.toBeInTheDocument();
});

test("in 02 the confidence question is marked off the record, only you see this", async () => {
  phoneApi(JOINED);
  render(<Phone />);

  const slider = await screen.findByRole("slider", { name: "How confident are you that this plan will succeed?" });
  const kicker = screen.getByText("Off the record");
  expect(kicker).toHaveClass("ae-kicker");
  const hint = screen.getByText("Only you see this");
  expect(hint).toHaveClass("hint");
  expect(kicker.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(hint.compareDocumentPosition(slider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(hint.nextElementSibling).toBe(slider.closest("form"));
});

const OWNER_WELCOME = [
  "You're in · owner",
  "Same screens as everyone else. In every round, your turn comes after all contributors.",
  "Your pledge",
  "I'll go last. I won't rebut until the round ends.",
  "Your ratings are private too.",
  "Even on your own plan, they count only in room totals.",
];

test("in 02 the owner is welcomed first, then reads the story", async () => {
  phoneApi({ ...JOINED, owner: true });
  render(<Phone />);

  expect(await screen.findByRole("heading", { name: "Hi Ana. Today you go last." })).toBeInTheDocument();
  for (const line of OWNER_WELCOME) expect(screen.getByText(line)).toBeInTheDocument();
  expect(screen.getByText("Your ratings are private too.").closest(".ae-paper")).not.toBeNull();
  const read = screen.getByRole("button", { name: "Read the story" });
  expect(screen.getAllByRole("button").filter((b) => b.classList.contains("ae-btn-primary"))).toEqual([read]);
  expect(screen.queryByText("We ship on the first.")).not.toBeInTheDocument();

  await userEvent.click(read);
  expect(screen.getByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
  expect(screen.getByText("We ship on the first.")).toBeInTheDocument();
  expect(screen.queryByText("You're in · owner")).not.toBeInTheDocument();
});

test("a contributor who isn't the owner never sees the welcome", async () => {
  phoneApi(JOINED);
  render(<Phone />);

  await screen.findByRole("heading", { name: "You're in, Ana" });
  expect(screen.queryByText("You're in · owner")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Read the story" })).not.toBeInTheDocument();
});

test.each(["03", "04"])("an owner in %s gets no welcome", async (code) => {
  phoneApi({ ...JOINED, owner: true, phase: phase(code), seconds_left: 300 });
  render(<Phone />);

  await waitFor(() => expect(screen.getByText("Rejoin code: K7M4QZ")).toBeInTheDocument());
  expect(screen.queryByText("You're in · owner")).not.toBeInTheDocument();
});

test("marked owner on the brief, the welcome comes at the next poll; unmarked, it goes", async () => {
  useFakePolling();
  const { server } = phoneApi(JOINED);
  render(<Phone />);
  await wait(0);
  expect(screen.getByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();

  server.state = { ...JOINED, owner: true };
  await wait(1000);
  expect(screen.getByRole("heading", { name: "Hi Ana. Today you go last." })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Read the story" }));
  expect(screen.getByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();

  server.state = { ...JOINED, owner: false };
  await wait(1000);
  server.state = { ...JOINED, owner: true };
  await wait(1000);
  expect(screen.getByRole("heading", { name: "Hi Ana. Today you go last." })).toBeInTheDocument();
});

test.each([
  [132, "0:48"],
  [220, "0:00"],
])("in 02 the phone's clock above the story shows time left, stopping at 0:00 (%i s spent)", async (spent, shown) => {
  phoneApi({ ...JOINED, phase_clock: { budget_seconds: 180, elapsed_seconds: spent } });
  render(<Phone />);

  const timer = await screen.findByRole("timer", { name: "Time left" });
  expect(timer).toHaveTextContent(shown);
  expect(timer).not.toHaveClass("ae-timer-over");
  expect(timer.querySelector(".ae-timer-bar")).not.toBeNull();
  const story = screen.getByText("We ship on the first.");
  expect(timer.compareDocumentPosition(story) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("a refused join shows why and keeps the form", async () => {
  phoneApi(null);
  render(<Phone />);

  await userEvent.type(await screen.findByLabelText("Code"), "ZZZZZZ");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("No press day has that code.");
  expect(screen.getByLabelText("Your name")).toHaveValue("Ana");
});

test("a phone that has joined comes back to its place, with no join form", async () => {
  phoneApi({ ...JOINED, phase: phase("08") });
  visit("/join/?code=abc234");
  render(<Phone />);

  expect(await screen.findByRole("heading", { name: "The correction" })).toBeInTheDocument();
  expect(screen.getByText("Phase 08")).toBeInTheDocument();
  expect(screen.getByText("Joined as Ana")).toBeInTheDocument();
  expect(screen.queryByLabelText("Your name")).not.toBeInTheDocument();
});

test("a removed phone says so, and can join another press day", async () => {
  phoneApi({ removed: true });
  render(<Phone />);

  expect(await screen.findByText("The facilitator removed you from this press day.")).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Code"), "XYZ789");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
  expect(screen.queryByText("The facilitator removed you from this press day.")).not.toBeInTheDocument();
});

test("a press day joined after a removal shows at once, not after the next poll", async () => {
  useFakePolling();
  phoneApi({ removed: true });
  render(<Phone />);
  await wait(0);

  fireEvent.change(screen.getByLabelText("Code"), { target: { value: "XYZ789" } });
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ana" } });
  fireEvent.click(screen.getByRole("button", { name: "Join" }));
  await wait(0);

  expect(screen.getByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
});

test("a phone with a place in one press day can join another without a link", async () => {
  phoneApi({ ...JOINED, phase: phase("10") });
  render(<Phone />);

  await userEvent.click(await screen.findByRole("button", { name: "Join a different press day" }));
  await userEvent.type(screen.getByLabelText("Code"), "XYZ789");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
});

test("a phone with a place in one press day can follow a link to another", async () => {
  phoneApi(JOINED);
  visit("/join/?code=XYZ789");
  render(<Phone />);

  expect(await screen.findByLabelText("Code")).toHaveValue("XYZ789");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
});

test("the phone follows an advance within a second", async () => {
  useFakePolling();
  const { server } = phoneApi(JOINED);
  render(<Phone />);
  await wait(0);
  expect(screen.getByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();

  server.state = { ...JOINED, phase: phase("08") };
  await wait(1000);

  expect(screen.getByRole("heading", { name: "The correction" })).toBeInTheDocument();
});

test("the phone learns it was removed within a second", async () => {
  useFakePolling();
  const { server } = phoneApi(JOINED);
  render(<Phone />);
  await wait(0);

  server.state = { removed: true };
  await wait(1000);

  expect(screen.getByText("The facilitator removed you from this press day.")).toBeInTheDocument();
});

test("the phone shows its rejoin code in every phase", async () => {
  useFakePolling();
  const { server } = phoneApi(JOINED);
  render(<Phone />);
  await wait(0);
  expect(screen.getByText("Rejoin code: K7M4QZ")).toBeInTheDocument();

  server.state = { ...JOINED, phase: phase("08") };
  await wait(1000);
  expect(screen.getByRole("heading", { name: "The correction" })).toBeInTheDocument();
  expect(screen.getByText("Rejoin code: K7M4QZ")).toBeInTheDocument();
});

test("after 5 seconds of failed requests the phone says how to rejoin, until one succeeds", async () => {
  useFakePolling();
  const { server } = phoneApi(JOINED);
  render(<Phone />);
  await wait(0);

  const down = stubApi({ "GET /api/phone/": () => Response.json({ error: "Bad gateway" }, { status: 502 }) });
  await wait(4000);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  await wait(1500);
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Lost connection. Scan the new code on the shared screen, then rejoin with your email and code K7M4QZ.",
  );
  expect(down.length).toBeGreaterThan(5);

  phoneApi(server.state);
  await wait(1000);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
});

test("a taken email asks for the rejoin code, and the email and code take the place back", async () => {
  const calls = stubApi({
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/phone/": () => Response.json({ error: "not joined" }, { status: 404 }),
    "POST /api/join/": (body) => {
      const { rejoin_code } = body as { rejoin_code?: string };
      if (rejoin_code === "K7M4QZ") return Response.json({ ...JOINED, rejoin_code: "N3W2CD", phase: phase("04") });
      return Response.json(
        { error: "That email already has a place here. If it's yours, enter your rejoin code.", needs_rejoin_code: true },
        { status: 400 },
      );
    },
  });
  visit("/join/?code=ABC234");
  render(<Phone />);

  await userEvent.type(await screen.findByLabelText("Your name"), "Ana");
  await userEvent.type(screen.getByLabelText("Your email"), "ana@example.com");
  expect(screen.queryByLabelText("Rejoin code")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Join" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("That email already has a place here.");
  expect(screen.getByLabelText("Your email")).toHaveValue("ana@example.com");

  await userEvent.type(screen.getByLabelText("Rejoin code"), "K7M4QZ");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("heading", { name: "Alone, in silence, write every reason it failed." })).toBeInTheDocument();
  expect(screen.getByText("Rejoin code: N3W2CD")).toBeInTheDocument();
  const joins = calls.filter((c) => c.url === "/api/join/").map((c) => c.body);
  expect(joins).toEqual([
    { code: "ABC234", name: "Ana", email: "ana@example.com" },
    { code: "ABC234", name: "Ana", email: "ana@example.com", rejoin_code: "K7M4QZ" },
  ]);
});

test("another refusal doesn't ask for a rejoin code", async () => {
  phoneApi(null);
  render(<Phone />);

  await userEvent.type(await screen.findByLabelText("Code"), "ZZZZZZ");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.queryByLabelText("Rejoin code")).not.toBeInTheDocument();
});

test("a phone whose place was taken on another device says so and offers the join form", async () => {
  useFakePolling();
  const { server } = phoneApi(JOINED);
  render(<Phone />);
  await wait(0);

  server.state = { moved: true };
  await wait(1000);

  expect(screen.getByRole("status")).toHaveTextContent("You rejoined on another device");
  expect(screen.getByLabelText("Your name")).toBeInTheDocument();
  expect(screen.queryByText(/Rejoin code: K7M4QZ/)).not.toBeInTheDocument();
});

// Confidence, the headline and off the record

const SAVED_PRIVACY = "Nobody sees your number. The room sees only the total shift at the end.";

test("in 02 the phone asks for confidence on a 0-100% slider and saves it once", async () => {
  const server = { state: { ...JOINED, confidence_count: { in: 2, of: 6 } } };
  const calls = stubApi({
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/phone/": () => Response.json(server.state),
    "POST /api/phone/confidence/": () => {
      server.state = { ...server.state, confidence_sealed: true, confidence_count: { in: 3, of: 6 } };
      return Response.json(server.state, { status: 201 });
    },
  });
  render(<Phone />);

  const slider = await screen.findByRole("slider", { name: "How confident are you that this plan will succeed?" });
  expect(slider).toHaveAttribute("min", "0");
  expect(slider).toHaveAttribute("max", "100");
  expect(slider).toHaveAttribute("step", "5");
  expect(slider).toHaveValue("50");
  expect(slider).toHaveAttribute("aria-valuetext", "50 percent, Toss-up");
  expect(document.querySelector(".ae-confidence-figure")).toHaveTextContent("50%");
  for (const end of ["Very unlikely", "Near certain"]) expect(screen.getByText(end)).toBeInTheDocument();
  expect(screen.getAllByText("Toss-up")).toHaveLength(2);
  expect(screen.getByText(SAVED_PRIVACY)).toBeInTheDocument();
  // There is no earlier answer to anchor on at the start.
  expect(screen.queryByText("Your earlier answer isn't shown, so it can't anchor you.")).not.toBeInTheDocument();

  fireEvent.change(slider, { target: { value: "70" } });
  expect(slider).toHaveAttribute("aria-valuetext", "70 percent, Likely");
  expect(document.querySelector(".ae-confidence-figure")).toHaveTextContent("70%");
  await userEvent.click(screen.getByRole("button", { name: "Save my rating" }));

  const saved = await screen.findByRole("status");
  expect(saved).toHaveTextContent("✓ Rating saved, off the record.");
  expect(saved).toHaveTextContent(SAVED_PRIVACY);
  expect(saved).toHaveTextContent("3 of 6 saved");
  expect(screen.getByText("Next: the facilitator reads the headline.")).toBeInTheDocument();
  expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  expect(screen.queryByText(/70/)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Change rating" })).not.toBeInTheDocument();
  expect(calls.find((c) => c.url === "/api/phone/confidence/")?.body).toEqual({ confidence: 70 });
});

test.each([
  [0, "Very unlikely"],
  [20, "Very unlikely"],
  [25, "Doubtful"],
  [40, "Doubtful"],
  [45, "Toss-up"],
  [60, "Toss-up"],
  [65, "Likely"],
  [80, "Likely"],
  [85, "Near certain"],
  [100, "Near certain"],
])("a confidence of %i%% reads %s", async (value, word) => {
  phoneApi(JOINED);
  render(<Phone />);

  const slider = await screen.findByRole("slider");
  fireEvent.change(slider, { target: { value: String(value) } });
  expect(slider).toHaveAttribute("aria-valuetext", `${value} percent, ${word}`);
  expect(document.querySelector(".ae-confidence-word")).toHaveTextContent(word);
});

test("a phone whose confidence is saved shows it saved after a reload, not the question", async () => {
  phoneApi({ ...JOINED, confidence_sealed: true, confidence_count: { in: 5, of: 6 } });
  render(<Phone />);

  expect(await screen.findByText("✓ Rating saved, off the record.")).toBeInTheDocument();
  expect(screen.getByText("5 of 6 saved")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Save my rating" })).not.toBeInTheDocument();
});

const STANDBY = "Your notes open when the facilitator starts the clock. Only you can see them.";

test("in 03 the phone shows the date, the headline, the standby card and what makes a useful piece", async () => {
  phoneApi({ ...JOINED, phase: phase("03") });
  render(<Phone />);

  const headline = await screen.findByRole("heading", { name: "Launch in April fails" });
  expect(headline).toHaveClass("ae-headline-text");
  const main = screen.getByRole("main");
  const lines = Array.from(main.querySelectorAll("p, h1, li")).map((e) => e.textContent);
  expect(lines.slice(0, 11)).toEqual([
    "Thursday, April 1, 2027",
    "03 · The headline",
    "Launch in April fails",
    "It's April. It failed. Each of you may hold a piece of why.",
    "Standby · off the record next",
    STANDBY,
    "Useful pieces are",
    "Specific.",
    "About what we did. Or didn't do. Not just bad luck.",
    "Candid. Including decisions and how we made them.",
    "Joined as Ana",
  ]);
  expect(screen.getByText(STANDBY).closest(".ae-paper")).not.toBeNull();
  expect(within(screen.getByRole("list", { name: "Useful pieces are" })).getAllByRole("listitem")).toHaveLength(3);
  expect(screen.queryByText("Listen to the facilitator")).not.toBeInTheDocument();
  expect(main.querySelector(".ae-btn-primary")).toBeNull();
});

test("the phone's 03 shows the edition's own month and day, even on the 1st west of UTC", async () => {
  vi.stubEnv("TZ", "America/Los_Angeles");
  phoneApi({ ...JOINED, phase: phase("03"), edition_date: "2027-05-01" });
  render(<Phone />);

  expect(await screen.findByText("Saturday, May 1, 2027")).toBeInTheDocument();
  expect(screen.getByText("It's May. It failed. Each of you may hold a piece of why.")).toBeInTheDocument();
});

test.each(["02", "04"])("in %s the phone has none of 03's lines", async (code) => {
  phoneApi({ ...JOINED, phase: phase(code), seconds_left: 300 });
  render(<Phone />);

  expect(await screen.findByText(/Joined as Ana|You're in, Ana/)).toBeInTheDocument();
  expect(screen.queryByText("Thursday, April 1, 2027")).not.toBeInTheDocument();
  expect(screen.queryByText("03 · The headline")).not.toBeInTheDocument();
  expect(screen.queryByText(STANDBY)).not.toBeInTheDocument();
  expect(screen.queryByText("Useful pieces are")).not.toBeInTheDocument();
});

const WRITING: JoinedPhoneState = {
  ...JOINED,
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

// The tab title

test("a joined phone's tab names the decision, and the join form keeps the tab's own title", async () => {
  phoneApi(null);
  render(<Phone />);

  await userEvent.type(await screen.findByLabelText("Code"), "ABC234");
  expect(document.title).toBe("Premortem Panel");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  await screen.findByRole("heading", { name: "You're in, Ana" });
  await waitFor(() => expect(document.title).toBe("Launch in April"));
});

test("a phone removed while open gets the tab's own title back", async () => {
  useFakePolling();
  const { server } = phoneApi({ ...JOINED, decision_name: "Q3 pricing", seconds_left: 300 });
  render(<Phone />);
  await wait(0);
  expect(document.title).toBe("Q3 pricing");

  server.state = { ...JOINED, decision_name: "Q3 pricing", seconds_left: 200, phase: phase("04") };
  await wait(1000);
  expect(document.title).toBe("Q3 pricing");

  server.state = { removed: true };
  await wait(1000);
  expect(screen.getByText("The facilitator removed you from this press day.")).toBeInTheDocument();
  expect(document.title).toBe("Premortem Panel");
});

test("a phone moved to another device gets the tab's own title back", async () => {
  useFakePolling();
  const { server } = phoneApi(JOINED);
  render(<Phone />);
  await wait(0);
  expect(document.title).toBe("Launch in April");

  server.state = { moved: true };
  await wait(1000);
  expect(screen.getByRole("status")).toHaveTextContent("You rejoined on another device");
  expect(document.title).toBe("Premortem Panel");
});

test("a phone that loads removed keeps the tab's own title", async () => {
  phoneApi({ removed: true });
  render(<Phone />);

  expect(await screen.findByText("The facilitator removed you from this press day.")).toBeInTheDocument();
  expect(document.title).toBe("Premortem Panel");
});

/** Ana's phone once the edition has printed: the codes and her answers are gone. */
const PRINTED: JoinedPhoneState = {
  ...JOINED,
  join_code: null,
  rejoin_code: null,
  phase: phase("10"),
  confidence_sealed: null,
  correction: {
    working: null,
    items: [{ id: 31, title: "Hiring", pieces: [], fix: "Hire in January", accepted: false, owner: "Ben", sign: "No offers", missing: [] }],
  },
  closing: {
    printed: true,
    call: "hold",
    totals: { confidence: null, said_everything: null },
    ask_confidence: null,
    confidence_sealed: null,
    said_sealed: null,
    call_made: null,
  },
};

test("a printed phone shows the edition and no rejoin code, whatever code its link holds", async () => {
  visit("/join/?code=XYZ789");
  phoneApi(PRINTED);
  render(<Phone />);

  const edition = await screen.findByRole("article", { name: "Corrected edition" });
  expect(within(edition).getByText("Hiring")).toBeInTheDocument();
  expect(screen.queryByText(/Rejoin code/)).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: /code/i })).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("link", { name: "Join another press day" }));
  expect(await screen.findByRole("heading", { name: "Join the press day" })).toBeInTheDocument();
});

test("a printed phone that loses its connection doesn't quote a rejoin code", async () => {
  useFakePolling();
  phoneApi(PRINTED);
  render(<Phone />);
  await wait(0);
  stubApi({ "GET /api/phone/": () => Response.json({ error: "Bad gateway" }, { status: 502 }) });
  await wait(6000);
  expect(screen.queryByText(/Lost connection/)).not.toBeInTheDocument();
  expect(screen.getByRole("article", { name: "Corrected edition" })).toBeInTheDocument();
});

const HIRING: PastEdition = {
  decision_name: "Hire in spring",
  edition_date: "2026-11-02",
  printed_at: "2026-11-02T11:00:00+00:00",
  call: "go",
  totals: {
    confidence: { before: "71", after: "52", scale: 100 },
    said_everything: { average: "3.8", yes: null, of: 5 },
  },
  items: [{ id: 41, title: "Nobody owned onboarding", fix: "Name an owner", accepted: false, owner: "Cy", sign: "No plan by May" }],
};

const OFFICE: PastEdition = {
  ...HIRING,
  decision_name: "Move office",
  edition_date: "2026-10-05",
  printed_at: "2026-10-05T11:00:00+00:00",
  call: "rethink",
  items: [{ id: 42, title: "The lease ran late", fix: "Sign by June", accepted: true, owner: "Dev", sign: "No lease" }],
};

const editionsCalls = (calls: { method: string; url: string }[]) =>
  calls.filter((c) => c.url === "/api/phone/editions/").length;

test("a live phone with no past editions has no editions button", async () => {
  const { calls } = phoneApi(JOINED);
  render(<Phone />);
  await screen.findByRole("heading", { name: "You're in, Ana" });
  await waitFor(() => expect(editionsCalls(calls)).toBe(1));
  expect(screen.queryByRole("button", { name: /Your editions/ })).not.toBeInTheDocument();
});

test("a live phone lists its past editions, opens one and goes back, without votes", async () => {
  const { calls } = phoneApi(JOINED, [HIRING, OFFICE]);
  render(<Phone />);

  await userEvent.click(await screen.findByRole("button", { name: "Your editions (2)" }));
  const list = screen.getByRole("list", { name: "Your editions" });
  expect(within(list).getAllByRole("button").map((b) => b.textContent)).toEqual([
    "Hire in spring · Monday, November 2, 2026",
    "Move office · Monday, October 5, 2026",
  ]);

  await userEvent.click(within(list).getByRole("button", { name: /Move office/ }));
  const edition = await screen.findByRole("article", { name: "Corrected edition" });
  expect(within(edition).getByText("The lease ran late")).toBeInTheDocument();
  expect(within(edition).getByLabelText("Correction for The lease ran late")).toHaveTextContent(
    "Why we accept this riskSign by June",
  );
  expect(within(edition).queryByText(/vote/i)).not.toBeInTheDocument();
  expect(calls.some((c) => c.url === "/api/phone/editions/101/")).toBe(true);

  await userEvent.click(screen.getByRole("button", { name: "Back" }));
  await userEvent.click(within(screen.getByRole("list", { name: "Your editions" })).getByRole("button", { name: /Hire in spring/ }));
  expect(await screen.findByText("Nobody owned onboarding")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Back" }));
  await userEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
});

test("the editions list is fetched on load and when the press day prints, not polled", async () => {
  useFakePolling();
  const { server, calls } = phoneApi(JOINED);
  render(<Phone />);
  await wait(0);
  await wait(3000);
  expect(editionsCalls(calls)).toBe(1);
  expect(screen.queryByRole("button", { name: /Your editions/ })).not.toBeInTheDocument();

  server.state = PRINTED;
  server.editions = [HIRING];
  await wait(1000);
  expect(editionsCalls(calls)).toBe(2);
  expect(screen.getByRole("article", { name: "Corrected edition" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Your editions (1)" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Join another press day" })).toBeInTheDocument();
  await wait(3000);
  expect(editionsCalls(calls)).toBe(2);
});

// A late joiner: waiting to be let in, then the catch-up

const LATE: JoinedPhoneState = {
  ...JOINED,
  name: "Jo",
  joined_late: true,
  phase: phase("03"),
  confidence_sealed: false,
};

test("a late joiner waiting to be let in is told so and has nothing to write in", async () => {
  phoneApi({ ...LATE, waiting: true });
  render(<Phone />);

  expect(await screen.findByRole("heading", { name: "You're on the list, Jo." })).toBeInTheDocument();
  expect(screen.getByText("The facilitator will let you in.")).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "I'm caught up" })).not.toBeInTheDocument();
  expect(screen.queryByText(/Standby/)).not.toBeInTheDocument();
});

test("let in, the waiting phone turns into the catch-up at the next poll", async () => {
  useFakePolling();
  const { server } = phoneApi({ ...LATE, waiting: true });
  render(<Phone />);
  await wait(0);
  expect(screen.getByRole("heading", { name: "You're on the list, Jo." })).toBeInTheDocument();

  server.state = LATE;
  await wait(1000);

  expect(screen.getByRole("heading", { name: "You're in, Jo." })).toBeInTheDocument();
});

test("in 03 a late joiner gets the catch-up: the story, the headline, the missed confidence and what's next", async () => {
  phoneApi(LATE);
  render(<Phone />);

  expect(await screen.findByRole("heading", { name: "You're in, Jo." })).toBeInTheDocument();
  expect(screen.getByText("Late edition · Jo")).toBeInTheDocument();
  expect(
    screen.getByText("The facilitator has just read the headline. Here's the 30-second catch-up."),
  ).toBeInTheDocument();
  const list = screen.getByRole("list", { name: "Catch-up" });
  expect(within(list).getByText("The story")).toBeInTheDocument();
  expect(within(list).getByText("· Launch in April")).toBeInTheDocument();
  expect(within(list).getByText("The headline")).toBeInTheDocument();
  expect(within(list).getByText("Launch in April fails")).toHaveClass("ae-paper");
  expect(within(list).getByText("Opening confidence")).toBeInTheDocument();
  expect(within(list).getByText("Missed. That's fine. Every reason you write still counts.")).toBeInTheDocument();
  expect(screen.getByText("Next · Off the record")).toBeInTheDocument();
  expect(
    screen.getByText(/^When the facilitator starts Off the record, write every reason it failed, alone and without talking\. Halfway through you'll get a prompt about what/),
  ).toHaveTextContent(/what we did\.$/);
  expect(screen.getByText("If you drop")).toBeInTheDocument();
  expect(screen.getByText(/Reconnecting brings you back here with your list intact\./)).toBeInTheDocument();
  const accent = document.querySelectorAll(".ae-btn-primary");
  expect(accent).toHaveLength(1);
  expect(accent[0]).toHaveTextContent("I'm caught up");
});

test("Read shows the story", async () => {
  phoneApi(LATE);
  render(<Phone />);
  await screen.findByRole("heading", { name: "You're in, Jo." });
  expect(screen.queryByText("We ship on the first.")).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Read" }));

  expect(screen.getByText("We ship on the first.")).toBeInTheDocument();
});

test("I'm caught up shows the phase's own screen", async () => {
  phoneApi(LATE);
  render(<Phone />);

  await userEvent.click(await screen.findByRole("button", { name: "I'm caught up" }));

  expect(screen.getByText("Standby · off the record next")).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "You're in, Jo." })).not.toBeInTheDocument();
});

test("in 04 with writing time left the catch-up says Off the record has started", async () => {
  phoneApi({ ...LATE, phase: phase("04"), seconds_left: 200 });
  render(<Phone />);

  expect(await screen.findByRole("heading", { name: "You're in, Jo." })).toBeInTheDocument();
  expect(screen.getByText("Off the record has started. Here's the 30-second catch-up.")).toBeInTheDocument();
  expect(screen.getByText("Now · Off the record")).toBeInTheDocument();
  expect(screen.getByText("Alone, in silence, write every reason it failed.")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "I'm caught up" }));

  expect(screen.getByRole("list", { name: "My notes, most important first" })).toBeInTheDocument();
});

test.each([
  ["04 once writing time is up", { ...LATE, phase: phase("04"), seconds_left: 0 }],
  ["05", { ...LATE, phase: phase("05") }],
  ["03, for someone who joined on time", { ...LATE, joined_late: false }],
])("there is no catch-up in %s", async (_, state) => {
  phoneApi(state);
  render(<Phone />);
  await screen.findByText("Joined as Jo");

  expect(screen.queryByRole("heading", { name: "You're in, Jo." })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "I'm caught up" })).not.toBeInTheDocument();
});

test("someone who joined on time and rejoins in 03 gets the catch-up without the late edition kicker", async () => {
  stubApi({
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/phone/": () => Response.json({ error: "not joined" }, { status: 404 }),
    "POST /api/join/": (body) => {
      const { rejoin_code } = body as { rejoin_code?: string };
      if (rejoin_code === "K7M4QZ") {
        return Response.json({ ...JOINED, phase: phase("03"), confidence_sealed: true });
      }
      return Response.json(
        { error: "That email already has a place here. If it's yours, enter your rejoin code.", needs_rejoin_code: true },
        { status: 400 },
      );
    },
  });
  visit("/join/?code=ABC234");
  render(<Phone />);
  await userEvent.type(await screen.findByLabelText("Your name"), "Ana");
  await userEvent.type(screen.getByLabelText("Your email"), "ana@example.com");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));
  await userEvent.type(await screen.findByLabelText("Rejoin code"), "K7M4QZ");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("heading", { name: "You're in, Ana." })).toBeInTheDocument();
  expect(screen.queryByText(/Late edition/)).not.toBeInTheDocument();
  expect(within(screen.getByRole("list", { name: "Catch-up" })).getByText("Sealed.")).toBeInTheDocument();
});
