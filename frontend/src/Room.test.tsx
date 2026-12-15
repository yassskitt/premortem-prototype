import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { goTo } from "./navigate";
import { estimate } from "./roomChecks";
import { OWNED, stubApi, visit } from "./testApi";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));

const ME = { username: "dana@example.com", name: "Dana Ortiz", facilitator: false };
const SAM = { id: 11, name: "Sam Lee", team: "Sales Ops", relationship: "reports" };
const PRIYA = { id: 12, name: "Priya Raman", team: "Billing Eng", relationship: "reports" };
const EMPTY = { members: [], hold_reason: "", saved_at: null };
const TWO = { ...EMPTY, members: [SAM, PRIYA] };

const crowd = (k: number, relationship = "other") =>
  Array.from({ length: k }, (_, i) => ({ id: 100 + i, name: `Person ${i}`, team: "", relationship }));

beforeEach(() => {
  vi.mocked(goTo).mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderRoom(room: object = TWO, routes: Parameters<typeof stubApi>[0] = {}) {
  visit("/pre-mortems/42/room/");
  const calls = stubApi({
    "GET /api/auth/me/": () => Response.json(ME),
    "GET /api/pre-mortems/42/": () => Response.json({ pre_mortem: OWNED }),
    "GET /api/pre-mortems/42/room/": () => Response.json(room),
    "GET /api/csrf/": () => Response.json({ ok: true }),
    ...routes,
  });
  return { ...render(<App />), user: userEvent.setup(), calls };
}

const heading = () => screen.findByRole("heading", { level: 1 });
const checks = () => within(screen.getByRole("complementary", { name: "Before we go to print" }));
const check = (id: string) => checks().getByText(id).closest(".ae-check") as HTMLElement;
const level = (id: string) =>
  [...check(id).classList].find((c) => /^ae-check-(needed|hold|acked|note|clear)$/.test(c))?.slice(9);
const continueButton = () => screen.getByRole("button", { name: /Continue to roles/ });
const people = () => screen.getByRole("heading", { level: 2, name: /^Contributors · / });

async function add(user: ReturnType<typeof userEvent.setup>, name: string, team = "") {
  await user.type(screen.getByLabelText("Name"), name);
  if (team) await user.type(screen.getByLabelText("Role or team"), team);
  await user.click(screen.getByRole("button", { name: "+ Add" }));
}

test("the page shows the design's copy, the owner and the people saved", async () => {
  renderRoom();
  expect(await heading()).toHaveTextContent("Who holds a piece of this?");
  expect(within(screen.getByRole("banner")).getByText("· The contributors · Step 4 of 11")).toBeInTheDocument();
  const track = within(screen.getByRole("navigation", { name: "Your journey" })).getAllByRole("listitem");
  expect(track[3]).toHaveAttribute("aria-current", "step");
  expect(track[3]).toHaveTextContent("Room");
  expect(screen.getByText("Test the room · CTA 2")).toBeInTheDocument();
  expect(
    screen.getByText(
      "People who know the plan well enough to see how it fails. 4–6 works best. They join with a code on the day; no accounts.",
    ),
  ).toBeInTheDocument();
  expect(people()).toHaveTextContent("Contributors · 3");
  expect(screen.getByText("Relationship only feeds the checks. Nobody else sees it.")).toBeInTheDocument();
  expect(screen.getByText("Dana Ortiz (you)")).toBeInTheDocument();
  expect(screen.getByText("Owner · goes last")).toBeInTheDocument();

  expect(screen.getByText("Sam Lee")).toBeInTheDocument();
  expect(screen.getByText("Sales Ops")).toBeInTheDocument();
  const sam = screen.getByRole("radiogroup", { name: "Relationship to you: Sam Lee" });
  expect(within(sam).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Reports to me", "Peer", "Other team"]);
  expect(within(sam).getByRole("radio", { name: "Reports to me" })).toHaveAttribute("aria-checked", "true");
  expect(screen.getByRole("button", { name: "Remove Priya Raman" })).toHaveTextContent("×");

  expect(checks().getByRole("heading", { name: "Before we go to print" })).toBeInTheDocument();
  expect(checks().getByText("Criterion 4")).toBeInTheDocument();
  expect(checks().getByText("Estimated session")).toBeInTheDocument();
  expect(checks().getByText("Each contributor adds a turn on the record")).toBeInTheDocument();
});

test("+ Add and Enter each add a person as Other team; a blank name adds nobody", async () => {
  const { user } = renderRoom();
  await heading();
  await add(user, "Marcus Bell", "Finance");
  expect(screen.getByText("Marcus Bell")).toBeInTheDocument();
  expect(screen.getByText("Finance")).toBeInTheDocument();
  const marcus = screen.getByRole("radiogroup", { name: "Relationship to you: Marcus Bell" });
  expect(within(marcus).getByRole("radio", { name: "Other team" })).toHaveAttribute("aria-checked", "true");
  expect(screen.getByLabelText("Name")).toHaveValue("");
  expect(screen.getByLabelText("Role or team")).toHaveValue("");

  await user.type(screen.getByLabelText("Name"), "Ana Ruiz{Enter}");
  expect(screen.getByText("Ana Ruiz")).toBeInTheDocument();
  expect(people()).toHaveTextContent("Contributors · 5");

  await user.type(screen.getByLabelText("Name"), "   {Enter}");
  expect(people()).toHaveTextContent("Contributors · 5");
});

test("removing a person and changing a relationship", async () => {
  const { user } = renderRoom();
  await heading();
  await user.click(screen.getByRole("button", { name: "Remove Sam Lee" }));
  expect(screen.queryByText("Sam Lee")).not.toBeInTheDocument();
  expect(people()).toHaveTextContent("Contributors · 2");

  const priya = screen.getByRole("radiogroup", { name: "Relationship to you: Priya Raman" });
  await user.click(within(priya).getByRole("radio", { name: "Peer" }));
  expect(within(priya).getByRole("radio", { name: "Peer" })).toHaveAttribute("aria-checked", "true");
  expect(within(priya).getByRole("radio", { name: "Reports to me" })).toHaveAttribute("aria-checked", "false");
});

test("C1 is Needed under 4 people and the gate says what's needed", async () => {
  const { user, container } = renderRoom();
  await heading();
  expect(level("C1")).toBe("needed");
  expect(check("C1")).toHaveTextContent("Only 3 people");
  expect(check("C1")).toHaveTextContent("Totals need 4 or more answers. Add 1 more.");
  expect(continueButton()).toBeDisabled();
  expect(screen.getByText("Add what’s needed to continue.")).toBeInTheDocument();

  await add(user, "Marcus Bell");
  expect(level("C1")).toBe("clear");
  expect(check("C1")).toHaveTextContent("At least 4 people");
  expect(continueButton()).toBeEnabled();
  expect(screen.getByText("The room looks right. Next, name the facilitator, skeptic and outsider.")).toBeInTheDocument();
  expect(container.querySelectorAll(".ae-btn-primary")).toHaveLength(1);
  expect(continueButton()).toHaveClass("ae-btn-primary");
});

test.each([
  [5, "clear", "Fits in an hour"],
  [6, "note", "7 people"],
  [7, "note", "8 people"],
  [8, "clear", "Fits in an hour"],
])("C2 with %i listed is %s", async (listed, expected, title) => {
  renderRoom({ ...EMPTY, members: crowd(listed) });
  await heading();
  expect(level("C2")).toBe(expected);
  expect(check("C2")).toHaveTextContent(title);
  if (expected === "note") expect(check("C2")).toHaveTextContent("Likely past 60 minutes. Book 75.");
});

test.each([
  [3, 47],
  [5, 55],
])("the estimate for %i listed is %i minutes", async (listed, minutes) => {
  renderRoom({ ...EMPTY, members: crowd(listed) });
  await heading();
  expect(estimate(listed + 1)).toBe(minutes);
  expect(checks().getByText(String(minutes))).toHaveTextContent(`${minutes} min`);
});

test.each([
  ["exactly half", ["reports", "reports", "peer", "other"], "clear", "A mix of people"],
  ["just over half", ["reports", "reports", "reports", "peer", "other"], "note", "Mostly your reports"],
])("C4 at %s", async (_case, relationships, expected, title) => {
  const members = relationships.map((relationship, i) => ({ ...crowd(1)[0], id: i + 1, name: `P ${i}`, relationship }));
  renderRoom({ ...EMPTY, members });
  await heading();
  expect(level("C4")).toBe(expected);
  expect(check("C4")).toHaveTextContent(title);
  if (expected === "note")
    expect(check("C4")).toHaveTextContent("3 of 5 report to you. Add a peer or someone from another team.");
});

test("C3 holds at 9 until acknowledged with a reason of 3 characters", async () => {
  const { user } = renderRoom({ ...EMPTY, members: crowd(7) });
  await heading();
  expect(level("C3")).toBe("clear");
  expect(check("C3")).toHaveTextContent("Not too big");

  await add(user, "Ana Ruiz");
  expect(level("C3")).toBe("hold");
  expect(check("C3")).toHaveTextContent("9 people is too many");
  expect(continueButton()).toBeDisabled();
  expect(screen.getByText("Acknowledge the hold to continue.")).toBeInTheDocument();
  expect(screen.getByText("9 people won't fit in an hour.")).toBeInTheDocument();
  expect(
    screen.getByText(
      "Going on the record alone takes about 25 minutes, and quieter people get less time. Estimated session: 67 minutes.",
    ),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Split into two sessions/)).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: /Keep 9, book 90 minutes/ }));
  expect(screen.getByText("Give a reason. Scheduling will require 90.")).toBeInTheDocument();
  await user.type(screen.getByLabelText("Why keep everyone?"), " ok ");
  expect(screen.getByRole("button", { name: "Acknowledge" })).toBeDisabled();
  await user.type(screen.getByLabelText("Why keep everyone?"), "ay");
  await user.click(screen.getByRole("button", { name: "Acknowledge" }));

  expect(level("C3")).toBe("acked");
  expect(check("C3")).toHaveTextContent("ok ay");
  expect(screen.queryByLabelText("Why keep everyone?")).not.toBeInTheDocument();
  expect(continueButton()).toBeEnabled();

  await add(user, "Jo Kim");
  expect(level("C3")).toBe("acked");
  expect(check("C3")).toHaveTextContent("10 people is too many");

  await user.click(screen.getByRole("button", { name: "Remove Jo Kim" }));
  await user.click(screen.getByRole("button", { name: "Remove Ana Ruiz" }));
  expect(level("C3")).toBe("clear");
  await add(user, "Ana Ruiz");
  expect(level("C3")).toBe("hold");
  expect(continueButton()).toBeDisabled();
});

test("a saved Hold comes back acknowledged with its reason", async () => {
  renderRoom({ members: crowd(9), hold_reason: "Every region lead", saved_at: "2026-12-01T10:00:00+00:00" });
  await heading();
  expect(level("C3")).toBe("acked");
  expect(check("C3")).toHaveTextContent("Every region lead");
  expect(continueButton()).toBeEnabled();
});

test("Continue saves the list, keeping ids, and goes back to the pre-mortem", async () => {
  const { user, calls } = renderRoom(TWO, {
    "PUT /api/pre-mortems/42/room/": () => Response.json(TWO),
  });
  document.cookie = "csrftoken=tok";
  await heading();
  await add(user, "Marcus Bell", "Finance");
  const priya = screen.getByRole("radiogroup", { name: "Relationship to you: Priya Raman" });
  await user.click(within(priya).getByRole("radio", { name: "Peer" }));
  await user.click(continueButton());

  await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("/pre-mortems/42/roles/"));
  const put = calls.find((c) => c.method === "PUT");
  expect(put?.csrf).toBe("tok");
  expect(put?.body).toEqual({
    members: [SAM, { ...PRIYA, relationship: "peer" }, { id: null, name: "Marcus Bell", team: "Finance", relationship: "other" }],
    hold_reason: "",
  });
  expect(calls.map((c) => `${c.method} ${c.url}`).slice(-2)).toEqual(["GET /api/csrf/", "PUT /api/pre-mortems/42/room/"]);
});

test("an acknowledged Hold is sent with its reason", async () => {
  const room = { members: crowd(9), hold_reason: "Every region lead", saved_at: "2026-12-01T10:00:00+00:00" };
  const { user, calls } = renderRoom(room, { "PUT /api/pre-mortems/42/room/": () => Response.json(room) });
  await heading();
  await user.click(continueButton());
  await vi.waitFor(() => expect(goTo).toHaveBeenCalled());
  expect((calls.find((c) => c.method === "PUT")?.body as { hold_reason: string }).hold_reason).toBe("Every region lead");
});

test("a refused save shows the server's message and keeps the page", async () => {
  const { user } = renderRoom(TWO, {
    "PUT /api/pre-mortems/42/room/": () =>
      Response.json({ error: "Sam Lee is in the room twice." }, { status: 400 }),
  });
  await heading();
  await add(user, "Sam Lee");
  await user.click(continueButton());
  expect(await screen.findByRole("alert")).toHaveTextContent("Sam Lee is in the room twice.");
  expect(goTo).not.toHaveBeenCalled();
  expect(continueButton()).toBeEnabled();
  expect(people()).toHaveTextContent("Contributors · 4");
});

test("signed out, the room goes to sign-in", async () => {
  renderRoom(TWO, {
    "GET /api/auth/me/": () => Response.json({ username: null, name: null, facilitator: false }),
    "GET /api/pre-mortems/42/room/": () => Response.json({ error: "sign in first" }, { status: 401 }),
  });
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("/sign-in/"));
});

test("another account's room is not found, with a way home", async () => {
  renderRoom(TWO, {
    "GET /api/pre-mortems/42/room/": () => Response.json({ error: "not found" }, { status: 404 }),
  });
  expect(await screen.findByRole("alert")).toHaveTextContent("not found");
  expect(screen.getByRole("link", { name: "Go to your pre-mortems" })).toHaveAttribute("href", "/home/");
});

test("once press day opens, the room is read-only", async () => {
  renderRoom(TWO, {
    "GET /api/pre-mortems/42/": () => Response.json({ pre_mortem: { ...OWNED, press_day: { printed: true } } }),
  });
  expect(await screen.findByRole("status")).toHaveTextContent("Press day has started; the story is locked.");
  const controls = screen.getByRole("group").querySelectorAll("input, select, textarea, button");
  expect(controls.length).toBeGreaterThan(1);
  for (const control of controls) expect(control).toBeDisabled();
  expect(screen.getByRole("button", { name: /Continue to roles/ })).toBeDisabled();
});
