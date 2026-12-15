import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { goTo } from "./navigate";
import { stubApi, visit } from "./testApi";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));

const ME = { username: "dana@example.com", name: "Dana Ortiz", facilitator: false };
const PRICING = {
  id: 42,
  name: "Usage-based pricing launch",
  decision: "Move all new and renewing accounts to usage-based pricing on Jan 15, 2027",
  success: "",
  commitment_date: "2027-01-15",
  edition_date: "2027-04-01",
  status: "approved",
  committed_reason: "",
  pledged_at: "2026-10-16T15:00:00+00:00",
  created_at: "2026-10-16T09:00:00+00:00",
  progress: { room: null, roles: null, invite: null, schedule: null },
  press_day: null as { printed: boolean } | null,
};
const member = (id: number, name: string) => ({ id, name, team: "", relationship: "peer" });
const ROOM = {
  members: [member(11, "Sam Lee"), member(12, "Priya Raman"), member(13, "Marcus Bell"), member(14, "Jo Tanaka")],
  hold_reason: "",
  saved_at: "2026-12-01T10:00:00+00:00",
};
const NONE = { facilitator: null, skeptic_id: null, outsider_id: null, skeptic_reason: "", outsider_reason: "" };
const KITT = {
  name: "Kitt Morgan",
  sign_in: "kitt@example.com",
  state: "invited",
  invite_url: "/invites/tok123/",
  created_at: "2026-12-02T10:00:00+00:00",
  expires_at: "2026-12-16T10:00:00+00:00",
  accepted_at: null,
};
const SAVED = { ...NONE, facilitator: KITT, skeptic_id: 11, outsider_id: 12 };
const INVITE =
  "Hi Kitt, would you facilitate a pre-mortem on our usage-based pricing launch? About an hour, before Jan 1. Accept here: ";

beforeEach(() => {
  vi.mocked(goTo).mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderRoles(roles: object = NONE, routes: Parameters<typeof stubApi>[0] = {}) {
  visit("/pre-mortems/42/roles/");
  const calls = stubApi({
    "GET /api/auth/me/": () => Response.json(ME),
    "GET /api/pre-mortems/42/": () => Response.json({ pre_mortem: PRICING }),
    "GET /api/pre-mortems/42/room/": () => Response.json(ROOM),
    "GET /api/pre-mortems/42/roles/": () => Response.json(roles),
    "GET /api/csrf/": () => Response.json({ ok: true }),
    ...routes,
  });
  return { ...render(<App />), user: userEvent.setup(), calls };
}

type User = ReturnType<typeof userEvent.setup>;

const heading = () => screen.findByRole("heading", { level: 1 });
const checks = () => within(screen.getByRole("complementary", { name: "Before we go to print" }));
const check = (id: string) => checks().getByText(id).closest(".ae-check") as HTMLElement;
const level = (id: string) =>
  [...check(id).classList].find((c) => /^ae-check-(needed|hold|acked|clear)$/.test(c))?.slice(9);
const saveButton = () => screen.getByRole("button", { name: /Save roles/ });
const gateText = () => document.querySelector(".story-gate-text") as HTMLElement;
const facilitator = () => within(screen.getByRole("region", { name: "Facilitator" }));
const pick = (tag: string) => within(screen.getByRole("region", { name: tag }));

async function name(user: User, value: string, signIn = "kitt@example.com") {
  await user.clear(screen.getByLabelText("Name"));
  if (value) await user.type(screen.getByLabelText("Name"), value);
  await user.clear(screen.getByLabelText("Their sign-in"));
  if (signIn) await user.type(screen.getByLabelText("Their sign-in"), signIn);
}

async function acknowledge(user: User, tag: string, reason: string) {
  await user.type(screen.getByLabelText(`Reason to go without a ${tag}`), reason);
  await user.click(within(check(tag === "skeptic" ? "R3" : "R4")).getByRole("button", { name: "Acknowledge" }));
}

test("the page shows the design's copy with nothing saved yet", async () => {
  const { container } = renderRoles();
  expect(await heading()).toHaveTextContent("Three people make the room work.");
  const bar = within(screen.getByRole("banner"));
  expect(bar.getByText("· The contributors · Step 5 of 11")).toBeInTheDocument();
  expect(bar.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/pre-mortems/42/");
  const track = within(screen.getByRole("navigation", { name: "Your journey" })).getAllByRole("listitem");
  expect(track[4]).toHaveAttribute("aria-current", "step");
  expect(track[4]).toHaveTextContent("Roles");
  expect(screen.getByText("Assign roles")).toBeInTheDocument();
  expect(
    screen.getByText(
      "Someone neutral to run it, someone likely to disagree, and someone who sees it from outside your team.",
    ),
  ).toBeInTheDocument();
  expect(facilitator().getByText("Keeps time and holds the rules. Not you, not a contributor.")).toBeInTheDocument();
  expect(facilitator().getByLabelText("Name")).toHaveValue("");
  expect(facilitator().getByLabelText("Their sign-in")).toHaveValue("");
  expect(
    facilitator().getByText("The email or username they sign in with. Nothing is sent; you copy the invite yourself."),
  ).toBeInTheDocument();
  expect(screen.queryByText("Invite to copy")).not.toBeInTheDocument();

  expect(pick("Skeptic").getByText("Who is most likely to disagree with this plan?")).toBeInTheDocument();
  expect(pick("Outsider").getByText("Who knows the area but isn’t on the team doing it?")).toBeInTheDocument();
  expect(pick("Skeptic").getAllByRole("button").map((b) => b.textContent)).toEqual([
    "Sam Lee",
    "Priya Raman",
    "Marcus Bell",
    "Jo Tanaka",
  ]);
  expect(pick("Outsider").getByText("Pick one, or acknowledge going without.")).toBeInTheDocument();

  expect(checks().getByRole("heading", { name: "Before we go to print" })).toBeInTheDocument();
  expect(checks().getByText("Criteria 4 + 5")).toBeInTheDocument();
  expect(["R1", "R2", "R3", "R4"].map(level)).toEqual(["needed", "clear", "hold", "hold"]);
  expect(check("R1")).toHaveTextContent("No facilitator");
  expect(check("R1")).toHaveTextContent("Name someone neutral.");
  expect(check("R2")).toHaveTextContent("Facilitator isn’t a contributor");
  expect(check("R3")).toHaveTextContent("No skeptic named");
  expect(check("R3")).toHaveTextContent("A room of supporters finds fewer pieces.");
  expect(check("R4")).toHaveTextContent("Someone outside the team spots what you all assume.");
  expect(screen.getByLabelText("Reason to go without a outsider")).toHaveAttribute("placeholder", "Why go without?");

  expect(saveButton()).toBeDisabled();
  expect(gateText()).toHaveTextContent("Add what’s needed and acknowledge 2 holds to continue.");
  expect(screen.getByText("Skeptic and outsider tags are private to you and the facilitator.")).toBeInTheDocument();
  expect(container.querySelectorAll(".ae-btn-primary")).toHaveLength(1);
});

test("the gate counts holds alone, and opens once each is tagged or acknowledged", async () => {
  const { user } = renderRoles();
  await heading();
  await name(user, "Kitt Morgan");
  expect(level("R1")).toBe("clear");
  expect(check("R1")).toHaveTextContent("Facilitator isn’t the owner");
  expect(gateText()).toHaveTextContent("Acknowledge 2 holds to continue.");

  await user.click(pick("Skeptic").getByRole("button", { name: "Sam Lee" }));
  expect(pick("Skeptic").getByRole("button", { name: "Sam Lee" })).toHaveAttribute("aria-pressed", "true");
  expect(pick("Skeptic").getByText("Sam Lee is tagged skeptic for the facilitator.")).toBeInTheDocument();
  expect(level("R3")).toBe("clear");
  expect(check("R3")).toHaveTextContent("Skeptic: Sam Lee");
  expect(gateText()).toHaveTextContent("Acknowledge 1 hold to continue.");

  await user.type(screen.getByLabelText("Reason to go without a outsider"), "no");
  expect(within(check("R4")).getByRole("button", { name: "Acknowledge" })).toBeDisabled();
  await user.type(screen.getByLabelText("Reason to go without a outsider"), "t here");
  await user.click(within(check("R4")).getByRole("button", { name: "Acknowledge" }));
  expect(level("R4")).toBe("acked");
  expect(check("R4")).toHaveTextContent("No outsider · acknowledged");
  expect(check("R4")).toHaveTextContent("Your reason: not here");
  expect(saveButton()).toBeEnabled();

  await user.click(pick("Skeptic").getByRole("button", { name: "Sam Lee" }));
  expect(level("R3")).toBe("hold");
});

test.each([
  ["by name", "Dana Ortiz", "kitt@example.com"],
  ["by first word", "dana", "kitt@example.com"],
  ["by sign-in", "Kitt Morgan", "DANA@example.com"],
])("R1 is Needed for the owner %s, with the design's suggestions", async (_, typed, signIn) => {
  const { user } = renderRoles();
  await heading();
  await name(user, typed, signIn);
  expect(level("R1")).toBe("needed");
  expect(check("R1")).toHaveTextContent("You can’t facilitate your own plan");
  expect(check("R1")).toHaveTextContent("The room needs someone neutral holding the rules.");
  expect(facilitator().getByText("You can't facilitate your own plan.")).toBeInTheDocument();
  expect(
    facilitator().getByText(
      "The facilitator decides who speaks and when to move on. If that's the owner, every pause reads as a signal.",
    ),
  ).toBeInTheDocument();
  expect(facilitator().getByText("Who could do it?")).toBeInTheDocument();
  expect(facilitator().getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "A peer from another team",
    "Someone in ops, product or a PMO, unaffected by the outcome",
    "An outside facilitator. They only need an account.",
  ]);
  expect(screen.queryByText("Invite to copy")).not.toBeInTheDocument();
  expect(gateText()).toHaveTextContent("Add what’s needed and acknowledge 2 holds to continue.");
});

test("R2 is Needed for a contributor's whole name, and not for a shared first word", async () => {
  const { user } = renderRoles();
  await heading();
  await name(user, "Marcus");
  expect(level("R2")).toBe("clear");
  await name(user, " marcus BELL");
  expect(level("R2")).toBe("needed");
  expect(check("R2")).toHaveTextContent("Marcus Bell is a contributor");
  expect(check("R2")).toHaveTextContent(
    "Facilitators don’t write, vote or rate. Pick someone else, or remove them as a contributor.",
  );
  expect(facilitator().getByText("Marcus Bell is a contributor")).toBeInTheDocument();
  expect(
    facilitator().getByText("Facilitators don't write, vote or rate, so Marcus would lose their voice."),
  ).toBeInTheDocument();

  await user.click(facilitator().getByRole("button", { name: "Pick someone else" }));
  expect(facilitator().getByLabelText("Name")).toHaveValue("");
  expect(facilitator().getByLabelText("Their sign-in")).toHaveValue("");
  expect(level("R1")).toBe("needed");
});

test("removing the contributor clears R2 and is sent with the save", async () => {
  const { user, calls } = renderRoles(NONE, {
    "PUT /api/pre-mortems/42/roles/": () => Response.json({ ...SAVED, facilitator: { ...KITT, name: "Marcus Bell", sign_in: "marcus@example.com" } }),
  });
  await heading();
  await name(user, "Marcus Bell", "marcus@example.com");
  await user.click(facilitator().getByRole("button", { name: "Remove Marcus Bell as a contributor" }));
  expect(level("R2")).toBe("clear");
  expect(pick("Skeptic").queryByRole("button", { name: "Marcus Bell" })).not.toBeInTheDocument();
  await user.click(pick("Skeptic").getByRole("button", { name: "Sam Lee" }));
  await user.click(pick("Outsider").getByRole("button", { name: "Priya Raman" }));
  await user.click(saveButton());
  await vi.waitFor(() => expect(gateText()).toHaveTextContent("Don’t forget to copy the invite."));
  expect(calls.find((c) => c.method === "PUT")?.body).toEqual({
    facilitator: { name: "Marcus Bell", sign_in: "marcus@example.com" },
    skeptic_id: 11,
    outsider_id: 12,
    skeptic_reason: "",
    outsider_reason: "",
    remove_member_id: 13,
  });
});

test("a tagged contributor can't be removed from here", async () => {
  const { user } = renderRoles();
  await heading();
  await user.click(pick("Outsider").getByRole("button", { name: "Marcus Bell" }));
  await name(user, "Marcus Bell");
  expect(facilitator().getByRole("button", { name: "Pick someone else" })).toBeInTheDocument();
  expect(facilitator().queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
});

test("saving shows the invite with its link, and copying it changes the line under the button", async () => {
  document.cookie = "csrftoken=tok";
  const { user, calls } = renderRoles(NONE, { "PUT /api/pre-mortems/42/roles/": () => Response.json(SAVED) });
  await heading();
  await name(user, "Kitt Morgan");
  expect(screen.getByText("Invite to copy")).toBeInTheDocument();
  expect(screen.getByText("Save roles to make the link.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Copy invite" })).not.toBeInTheDocument();
  expect(screen.getByText("Works once, for Kitt only. Expires in 14 days.")).toBeInTheDocument();
  await user.click(pick("Skeptic").getByRole("button", { name: "Sam Lee" }));
  await acknowledge(user, "outsider", "Nobody outside knows billing");
  expect(gateText()).toBeEmptyDOMElement();

  await user.click(saveButton());
  const link = `${window.location.origin}/invites/tok123/`;
  expect(await screen.findByText(link)).toBeInTheDocument();
  expect(goTo).not.toHaveBeenCalled();
  const put = calls.find((c) => c.method === "PUT");
  expect(put?.csrf).toBe("tok");
  expect(put?.body).toEqual({
    facilitator: { name: "Kitt Morgan", sign_in: "kitt@example.com" },
    skeptic_id: 11,
    outsider_id: null,
    skeptic_reason: "",
    outsider_reason: "Nobody outside knows billing",
    remove_member_id: null,
  });
  expect(calls.map((c) => `${c.method} ${c.url}`).slice(-2)).toEqual(["GET /api/csrf/", "PUT /api/pre-mortems/42/roles/"]);
  expect(gateText()).toHaveTextContent("Don’t forget to copy the invite.");

  await user.click(screen.getByRole("button", { name: "Copy invite" }));
  expect(await navigator.clipboard.readText()).toBe(INVITE + link);
  expect(screen.getByRole("button", { name: "✓ Copied" })).toBeInTheDocument();
  expect(gateText()).toHaveTextContent("Invite copied. Send it however you usually reach Kitt.");
});

test("a save that makes a new link asks for it to be copied again", async () => {
  const JO = { ...KITT, name: "Jo Park", sign_in: "jo@example.com", invite_url: "/invites/tok456/" };
  const { user } = renderRoles(SAVED, {
    "PUT /api/pre-mortems/42/roles/": () => Response.json({ ...SAVED, facilitator: JO }),
  });
  await heading();
  await user.click(screen.getByRole("button", { name: "Copy invite" }));
  expect(gateText()).toHaveTextContent("Invite copied. Send it however you usually reach Kitt.");
  await name(user, "Jo Park", "jo@example.com");
  await user.click(saveButton());
  expect(await screen.findByText(`${window.location.origin}/invites/tok456/`)).toBeInTheDocument();
  expect(gateText()).toHaveTextContent("Don’t forget to copy the invite.");
  expect(screen.getByRole("button", { name: "Copy invite" })).toBeInTheDocument();
});

test("saved roles load prefilled, and the link goes once the facilitator changes", async () => {
  const { user } = renderRoles(SAVED);
  await heading();
  expect(facilitator().getByLabelText("Name")).toHaveValue("Kitt Morgan");
  expect(pick("Skeptic").getByRole("button", { name: "Sam Lee" })).toHaveAttribute("aria-pressed", "true");
  expect(pick("Outsider").getByRole("button", { name: "Priya Raman" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText(`${window.location.origin}/invites/tok123/`)).toBeInTheDocument();
  expect(saveButton()).toBeEnabled();
  await user.type(screen.getByLabelText("Name"), "s");
  expect(screen.getByText("Save roles to make the link.")).toBeInTheDocument();
  expect(screen.getByText("Works once, for Kitt only. Expires in 14 days.")).toBeInTheDocument();
});

test.each(["declined", "expired"])("a %s invite shows no link until saved again", async (state) => {
  renderRoles({ ...SAVED, facilitator: { ...KITT, state } });
  await heading();
  expect(screen.getByText("Save roles to make the link.")).toBeInTheDocument();
});

test("acknowledged holds load with their reasons", async () => {
  renderRoles({ ...SAVED, skeptic_id: null, skeptic_reason: "Everyone doubts it" });
  await heading();
  expect(level("R3")).toBe("acked");
  expect(check("R3")).toHaveTextContent("Your reason: Everyone doubts it");
});

test("a 400 shows the API's message and keeps the page", async () => {
  const { user } = renderRoles(SAVED, {
    "PUT /api/pre-mortems/42/roles/": () => Response.json({ error: "Skeptic must be someone in this room." }, { status: 400 }),
  });
  await heading();
  await user.click(saveButton());
  expect(await screen.findByRole("alert")).toHaveTextContent("Skeptic must be someone in this room.");
  expect(saveButton()).toBeEnabled();
});

test("another account's pre-mortem is not found", async () => {
  renderRoles(NONE, { "GET /api/pre-mortems/42/": () => Response.json({ error: "not found" }, { status: 404 }) });
  expect(await screen.findByRole("alert")).toHaveTextContent("not found");
});

test("signed out goes to sign in", async () => {
  renderRoles(NONE, { "GET /api/auth/me/": () => Response.json({ error: "sign in first" }, { status: 401 }) });
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("/sign-in/"));
});

test("once press day opens, the roles are read-only", async () => {
  renderRoles(NONE, {
    "GET /api/pre-mortems/42/": () => Response.json({ pre_mortem: { ...PRICING, press_day: { printed: false } } }),
  });
  expect(await screen.findByRole("status")).toHaveTextContent("Press day has started; the story is locked.");
  const controls = screen.getByRole("group").querySelectorAll("input, select, textarea, button");
  expect(controls.length).toBeGreaterThan(1);
  for (const control of controls) expect(control).toBeDisabled();
});
