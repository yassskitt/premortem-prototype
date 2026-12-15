import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { JoinedPhoneState, PastEdition } from "./api";
import { Phone } from "./Phone";
import { JOINED_PHONE, joinPhoneApi, phase, STANDBY, stubApi, useFakePolling, visit, wait } from "./testApi";

beforeEach(() => {
  visit("/join/");
});

test("a new phone joins with the code from its link and sees the story", async () => {
  const { calls } = joinPhoneApi(null);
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
  joinPhoneApi(null);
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
  joinPhoneApi(null);
  visit("/join/?code=ABC234");
  render(<Phone />);

  const code = await screen.findByLabelText("Code");
  expect(code).toHaveAccessibleDescription("✓ Filled from your link");
  fireEvent.change(code, { target: { value: "ABC23" } });
  fireEvent.change(code, { target: { value: "ABC234" } });
  expect(screen.queryByText("✓ Filled from your link")).not.toBeInTheDocument();
});

test("a code typed by hand has no hint", async () => {
  joinPhoneApi(null);
  render(<Phone />);

  await userEvent.type(await screen.findByLabelText("Code"), "ABC234");
  expect(screen.queryByText("✓ Filled from your link")).not.toBeInTheDocument();
});

const OWNER_WELCOME = [
  "You're in · owner",
  "Same screens as everyone else. In every round, your turn comes after all contributors.",
  "Your pledge",
  "I'll go last. I won't rebut until the round ends.",
  "Contributors see you've agreed. Replies stay locked while others are on the record.",
  "Your ratings are private too.",
  "Even on your own plan, they count only in room totals.",
];

test("in 02 the owner is welcomed first, then reads the story", async () => {
  joinPhoneApi({ ...JOINED_PHONE, owner: true });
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

test("the owner of a pre-mortem's press day sees the room's order with themselves last", async () => {
  joinPhoneApi({ ...JOINED_PHONE, owner: true, owner_order: ["Sam Lee", "Priya Raman", "Marcus Bell"] });
  render(<Phone />);

  const order = await screen.findByRole("list", { name: "Order on the record" });
  expect(screen.getByText("Order on the record")).toBeInTheDocument();
  expect(within(order).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "Sam Lee",
    "Priya Raman",
    "Marcus Bell",
    "You",
  ]);
  expect(within(order).getByText("You")).toHaveClass("owner-order-you");
});

test("without a pre-mortem the welcome shows no order", async () => {
  joinPhoneApi({ ...JOINED_PHONE, owner: true });
  render(<Phone />);

  await screen.findByRole("heading", { name: "Hi Ana. Today you go last." });
  expect(screen.queryByText("Order on the record")).not.toBeInTheDocument();
  expect(screen.queryByRole("list", { name: "Order on the record" })).not.toBeInTheDocument();
});

test("a contributor who isn't the owner never sees the welcome", async () => {
  joinPhoneApi(JOINED_PHONE);
  render(<Phone />);

  await screen.findByRole("heading", { name: "You're in, Ana" });
  expect(screen.queryByText("You're in · owner")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Read the story" })).not.toBeInTheDocument();
});

test.each(["03", "04"])("an owner in %s gets no welcome", async (code) => {
  joinPhoneApi({ ...JOINED_PHONE, owner: true, phase: phase(code), seconds_left: 300 });
  render(<Phone />);

  await waitFor(() => expect(screen.getByText("Rejoin code: K7M4QZ")).toBeInTheDocument());
  expect(screen.queryByText("You're in · owner")).not.toBeInTheDocument();
});

test("marked owner on the brief, the welcome comes at the next poll; unmarked, it goes", async () => {
  useFakePolling();
  const { server } = joinPhoneApi(JOINED_PHONE);
  render(<Phone />);
  await wait(0);
  expect(screen.getByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();

  server.state = { ...JOINED_PHONE, owner: true };
  await wait(1000);
  expect(screen.getByRole("heading", { name: "Hi Ana. Today you go last." })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Read the story" }));
  expect(screen.getByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();

  server.state = { ...JOINED_PHONE, owner: false };
  await wait(1000);
  server.state = { ...JOINED_PHONE, owner: true };
  await wait(1000);
  expect(screen.getByRole("heading", { name: "Hi Ana. Today you go last." })).toBeInTheDocument();
});

test("a refused join shows why and keeps the form", async () => {
  joinPhoneApi(null);
  render(<Phone />);

  await userEvent.type(await screen.findByLabelText("Code"), "ZZZZZZ");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("No press day has that code.");
  expect(screen.getByLabelText("Your name")).toHaveValue("Ana");
});

test("a phone that has joined comes back to its place, with no join form", async () => {
  joinPhoneApi({ ...JOINED_PHONE, phase: phase("08") });
  visit("/join/?code=abc234");
  render(<Phone />);

  expect(await screen.findByRole("heading", { name: "The correction" })).toBeInTheDocument();
  expect(screen.getByText("Phase 08")).toBeInTheDocument();
  expect(screen.getByText("Joined as Ana")).toBeInTheDocument();
  expect(screen.queryByLabelText("Your name")).not.toBeInTheDocument();
});

test("a removed phone says so, and can join another press day", async () => {
  joinPhoneApi({ removed: true });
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
  joinPhoneApi({ removed: true });
  render(<Phone />);
  await wait(0);

  fireEvent.change(screen.getByLabelText("Code"), { target: { value: "XYZ789" } });
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ana" } });
  fireEvent.click(screen.getByRole("button", { name: "Join" }));
  await wait(0);

  expect(screen.getByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
});

test("a phone with a place in one press day can join another without a link", async () => {
  joinPhoneApi({ ...JOINED_PHONE, phase: phase("10") });
  render(<Phone />);

  await userEvent.click(await screen.findByRole("button", { name: "Join a different press day" }));
  await userEvent.type(screen.getByLabelText("Code"), "XYZ789");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
});

test("a phone with a place in one press day can follow a link to another", async () => {
  joinPhoneApi(JOINED_PHONE);
  visit("/join/?code=XYZ789");
  render(<Phone />);

  expect(await screen.findByLabelText("Code")).toHaveValue("XYZ789");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
});

test("the phone follows an advance within a second", async () => {
  useFakePolling();
  const { server } = joinPhoneApi(JOINED_PHONE);
  render(<Phone />);
  await wait(0);
  expect(screen.getByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();

  server.state = { ...JOINED_PHONE, phase: phase("08") };
  await wait(1000);

  expect(screen.getByRole("heading", { name: "The correction" })).toBeInTheDocument();
});

test("the phone learns it was removed within a second", async () => {
  useFakePolling();
  const { server } = joinPhoneApi(JOINED_PHONE);
  render(<Phone />);
  await wait(0);

  server.state = { removed: true };
  await wait(1000);

  expect(screen.getByText("The facilitator removed you from this press day.")).toBeInTheDocument();
});

test("the phone shows its rejoin code in every phase", async () => {
  useFakePolling();
  const { server } = joinPhoneApi(JOINED_PHONE);
  render(<Phone />);
  await wait(0);
  expect(screen.getByText("Rejoin code: K7M4QZ")).toBeInTheDocument();

  server.state = { ...JOINED_PHONE, phase: phase("08") };
  await wait(1000);
  expect(screen.getByRole("heading", { name: "The correction" })).toBeInTheDocument();
  expect(screen.getByText("Rejoin code: K7M4QZ")).toBeInTheDocument();
});

test("after 5 seconds of failed requests the phone says how to rejoin, until one succeeds", async () => {
  useFakePolling();
  const { server } = joinPhoneApi(JOINED_PHONE);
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

  joinPhoneApi(server.state);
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
      if (rejoin_code === "K7M4QZ") return Response.json({ ...JOINED_PHONE, rejoin_code: "N3W2CD", phase: phase("04") });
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
  joinPhoneApi(null);
  render(<Phone />);

  await userEvent.type(await screen.findByLabelText("Code"), "ZZZZZZ");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.queryByLabelText("Rejoin code")).not.toBeInTheDocument();
});

test("a phone whose place was taken on another device says so and offers the join form", async () => {
  useFakePolling();
  const { server } = joinPhoneApi(JOINED_PHONE);
  render(<Phone />);
  await wait(0);

  server.state = { moved: true };
  await wait(1000);

  expect(screen.getByRole("status")).toHaveTextContent("You rejoined on another device");
  expect(screen.getByLabelText("Your name")).toBeInTheDocument();
  expect(screen.queryByText(/Rejoin code: K7M4QZ/)).not.toBeInTheDocument();
});

// Confidence, the headline and off the record

test.each(["02", "04"])("in %s the phone has none of 03's lines", async (code) => {
  joinPhoneApi({ ...JOINED_PHONE, phase: phase(code), seconds_left: 300 });
  render(<Phone />);

  expect(await screen.findByText(/Joined as Ana|You're in, Ana/)).toBeInTheDocument();
  expect(screen.queryByText("Thursday, April 1, 2027")).not.toBeInTheDocument();
  expect(screen.queryByText("03 · The headline")).not.toBeInTheDocument();
  expect(screen.queryByText(STANDBY)).not.toBeInTheDocument();
  expect(screen.queryByText("Useful pieces are")).not.toBeInTheDocument();
});

// The tab title

test("a joined phone's tab names the decision, and the join form keeps the tab's own title", async () => {
  joinPhoneApi(null);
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
  const { server } = joinPhoneApi({ ...JOINED_PHONE, decision_name: "Q3 pricing", seconds_left: 300 });
  render(<Phone />);
  await wait(0);
  expect(document.title).toBe("Q3 pricing");

  server.state = { ...JOINED_PHONE, decision_name: "Q3 pricing", seconds_left: 200, phase: phase("04") };
  await wait(1000);
  expect(document.title).toBe("Q3 pricing");

  server.state = { removed: true };
  await wait(1000);
  expect(screen.getByText("The facilitator removed you from this press day.")).toBeInTheDocument();
  expect(document.title).toBe("Premortem Panel");
});

test("a phone moved to another device gets the tab's own title back", async () => {
  useFakePolling();
  const { server } = joinPhoneApi(JOINED_PHONE);
  render(<Phone />);
  await wait(0);
  expect(document.title).toBe("Launch in April");

  server.state = { moved: true };
  await wait(1000);
  expect(screen.getByRole("status")).toHaveTextContent("You rejoined on another device");
  expect(document.title).toBe("Premortem Panel");
});

test("a phone that loads removed keeps the tab's own title", async () => {
  joinPhoneApi({ removed: true });
  render(<Phone />);

  expect(await screen.findByText("The facilitator removed you from this press day.")).toBeInTheDocument();
  expect(document.title).toBe("Premortem Panel");
});

/** Ana's phone once the edition has printed: the codes and her answers are gone. */
const PRINTED: JoinedPhoneState = {
  ...JOINED_PHONE,
  join_code: null,
  rejoin_code: null,
  phase: phase("10"),
  confidence_sealed: null,
  correction: {
    working: null,
    items: [{ id: 31, title: "Hiring", pieces: [], fix: "Hire in January", accepted: false, owner: "Ben", sign: "No offers", missing: [] }],
    watch: [],
  },
  closing: {
    printed: true,
    call: "modify",
    owner_name: "Ana",
    totals: { confidence: null, said_everything: null },
    ask_confidence: null,
    confidence_sealed: null,
    said_sealed: null,
    call_made: null,
  },
};

test("a printed phone shows the edition and no rejoin code, whatever code its link holds", async () => {
  visit("/join/?code=XYZ789");
  joinPhoneApi(PRINTED);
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
  joinPhoneApi(PRINTED);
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
  call: "proceed",
  totals: {
    confidence: { before: "71", after: "52", scale: 100, of: 5, shift: -19 },
    said_everything: { average: "3.8", yes: null, of: 5, asked: 6 },
  },
  items: [{ id: 41, title: "Nobody owned onboarding", fix: "Name an owner", accepted: false, owner: "Cy", sign: "No plan by May" }],
};

const OFFICE: PastEdition = {
  ...HIRING,
  decision_name: "Move office",
  edition_date: "2026-10-05",
  printed_at: "2026-10-05T11:00:00+00:00",
  call: "reconsider",
  items: [{ id: 42, title: "The lease ran late", fix: "Sign by June", accepted: true, owner: "Dev", sign: "No lease" }],
};

const editionsCalls = (calls: { method: string; url: string }[]) =>
  calls.filter((c) => c.url === "/api/phone/editions/").length;

test("a live phone with no past editions has no editions button", async () => {
  const { calls } = joinPhoneApi(JOINED_PHONE);
  render(<Phone />);
  await screen.findByRole("heading", { name: "You're in, Ana" });
  await waitFor(() => expect(editionsCalls(calls)).toBe(1));
  expect(screen.queryByRole("button", { name: /Your editions/ })).not.toBeInTheDocument();
});

test("a live phone lists its past editions, opens one and goes back, without votes", async () => {
  const { calls } = joinPhoneApi(JOINED_PHONE, [HIRING, OFFICE]);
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
  const { server, calls } = joinPhoneApi(JOINED_PHONE);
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
  ...JOINED_PHONE,
  name: "Jo",
  joined_late: true,
  phase: phase("03"),
  confidence_sealed: false,
};

test("a late joiner waiting to be let in is told so and has nothing to write in", async () => {
  joinPhoneApi({ ...LATE, waiting: true });
  render(<Phone />);

  expect(await screen.findByRole("heading", { name: "You're on the list, Jo." })).toBeInTheDocument();
  expect(screen.getByText("The facilitator will let you in.")).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "I'm caught up" })).not.toBeInTheDocument();
  expect(screen.queryByText(/Standby/)).not.toBeInTheDocument();
});

test("let in, the waiting phone turns into the catch-up at the next poll", async () => {
  useFakePolling();
  const { server } = joinPhoneApi({ ...LATE, waiting: true });
  render(<Phone />);
  await wait(0);
  expect(screen.getByRole("heading", { name: "You're on the list, Jo." })).toBeInTheDocument();

  server.state = LATE;
  await wait(1000);

  expect(screen.getByRole("heading", { name: "You're in, Jo." })).toBeInTheDocument();
});

test("in 03 a late joiner gets the catch-up: the story, the headline, the missed confidence and what's next", async () => {
  joinPhoneApi(LATE);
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
  joinPhoneApi(LATE);
  render(<Phone />);
  await screen.findByRole("heading", { name: "You're in, Jo." });
  expect(screen.queryByText("We ship on the first.")).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Read" }));

  expect(screen.getByText("We ship on the first.")).toBeInTheDocument();
});

test("I'm caught up shows the phase's own screen", async () => {
  joinPhoneApi(LATE);
  render(<Phone />);

  await userEvent.click(await screen.findByRole("button", { name: "I'm caught up" }));

  expect(screen.getByText("Standby · off the record next")).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "You're in, Jo." })).not.toBeInTheDocument();
});

test("in 04 with writing time left the catch-up says Off the record has started", async () => {
  joinPhoneApi({ ...LATE, phase: phase("04"), seconds_left: 200 });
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
  joinPhoneApi(state);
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
        return Response.json({ ...JOINED_PHONE, phase: phase("03"), confidence_sealed: true });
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
