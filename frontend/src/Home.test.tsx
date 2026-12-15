import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { CheckInsProgress, FollowUps, PreMortem } from "./api";
import { App } from "./App";
import { goTo } from "./navigate";
import { subtractDays } from "./storyDraft";
import { stubApi, visit } from "./testApi";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));

const NO_PROGRESS = { room: null, roles: null, invite: null, schedule: null };
const PRICING = {
  id: 42,
  name: "Usage-based pricing launch",
  decision: "Move all new and renewing accounts to usage-based pricing on Jan 15, 2027",
  success: "Usage-based pricing live, with churn at or below today's levels.",
  commitment_date: "2027-01-15",
  edition_date: "2027-04-01",
  status: "approved",
  committed_reason: "",
  pledged_at: "2026-10-16T15:00:00+00:00" as string | null,
  created_at: "2026-10-16T09:00:00+00:00",
  progress: NO_PROGRESS,
  press_day: null as PreMortem["press_day"],
};
const HIRING = {
  ...PRICING,
  id: 7,
  name: "Hiring plan",
  decision: "Hire two engineers in Q1.",
  pledged_at: null,
  created_at: "2026-10-01T09:00:00+00:00",
};
const ME = { username: "dana@example.com", name: "Dana Ortiz", facilitator: false };

beforeEach(() => {
  vi.mocked(goTo).mockClear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 16, 12));
});

function renderHome(
  path = "/home/",
  preMortems: object[] = [PRICING, HIRING],
  routes: Parameters<typeof stubApi>[0] = {},
) {
  visit(path);
  const calls = stubApi({
    "GET /api/auth/me/": () => Response.json(ME),
    "GET /api/pre-mortems/": () => Response.json({ pre_mortems: preMortems }),
    "GET /api/facilitating/": () => Response.json({ pre_mortems: [] }),
    "GET /api/csrf/": () => Response.json({ ok: true }),
    ...routes,
  });
  return { ...render(<App />), user: userEvent.setup(), calls };
}

const heading = () => screen.findByRole("heading", { level: 1 });
const list = () => within(screen.getByRole("navigation", { name: "Your pre-mortems" }));
const byStep = () => screen.getByRole("heading", { name: "Before we go to print · by step" }).parentElement as HTMLElement;
const stepRow = (n: string) => within(byStep()).getByText(n).closest("li") as HTMLElement;
const timeline = () => screen.getByRole("heading", { name: "Timeline" }).parentElement as HTMLElement;
const next = () => within(screen.getByRole("region", { name: "Next" }));
const track = () => within(screen.getByRole("navigation", { name: "Journey" })).getAllByRole("listitem");

test("/home/ shows the newest pre-mortem, pledged, with the design's copy", async () => {
  renderHome();
  expect(await heading()).toHaveTextContent("Usage-based pricing launch");

  const bar = within(screen.getByRole("banner"));
  expect(bar.getByText("· Home")).toBeInTheDocument();
  expect(bar.getByText("Dana Ortiz")).toBeInTheDocument();
  expect(bar.getByText("Owner")).toBeInTheDocument();
  expect(bar.getByRole("button", { name: "Sign out" })).toBeInTheDocument();

  expect(screen.getByText("✓ Story ready · ✓ Pledge agreed")).toBeInTheDocument();
  expect(screen.getByText("Move all new and renewing accounts to usage-based pricing on Jan 15, 2027.")).toBeInTheDocument();

  expect(track().map((li) => li.className)).toEqual([
    "ae-step ae-step-done",
    "ae-step ae-step-done",
    "ae-step ae-step-done",
    "ae-step ae-step-now",
    ...Array(7).fill("ae-step ae-step-later"),
  ]);
  expect(track()[3]).toHaveTextContent("Room");

  expect(next().getByText("Next · CTA 2 · The contributors")).toBeInTheDocument();
  expect(next().getByText("4–6 people who know the plan, with at least one likely to disagree.")).toBeInTheDocument();
  expect(next().getByRole("link", { name: /Test the room/ })).toHaveAttribute("href", "/pre-mortems/42/room/");
  expect(next().queryByText("Not open yet in the alpha.")).not.toBeInTheDocument();

  expect(byStep()).toHaveTextContent("Acknowledged holds: none.");

  const story = within(screen.getByRole("heading", { name: "The story" }).closest("section") as HTMLElement);
  expect(story.getByRole("link", { name: "Edit" })).toHaveAttribute("href", "/pre-mortems/42/edit/");
  expect(story.getByText("Success looks like")).toBeInTheDocument();
  expect(story.getByText(PRICING.success)).toBeInTheDocument();
  const facts = story.getAllByRole("definition").map((dd) => dd.textContent);
  expect(story.getAllByRole("term").map((dt) => dt.textContent)).toEqual(["Commitment", "Edition date", "Status"]);
  expect(facts).toEqual(["Jan 15, 2027", "Apr 1, 2027", "Approved"]);
});

test("the side lists every pre-mortem with its step, marks the current one and starts a new one", async () => {
  renderHome();
  await heading();
  const items = list().getAllByRole("listitem");
  expect(items.map((li) => li.textContent)).toEqual([
    "Usage-based pricing launchStep 4 of 11 · The room",
    "Hiring planStep 3 of 11 · Owner pledge",
  ]);
  expect(list().getByRole("link", { name: "Usage-based pricing launch" })).toHaveAttribute("aria-current", "page");
  expect(list().getByRole("link", { name: "Usage-based pricing launch" })).toHaveAttribute("href", "/pre-mortems/42/");
  expect(list().getByRole("link", { name: "Hiring plan" })).not.toHaveAttribute("aria-current");
  expect(list().getByRole("link", { name: "Step 3 of 11 · Owner pledge" })).toHaveAttribute("href", "/pre-mortems/7/pledge/");
  expect(list().queryByRole("link", { name: "Step 4 of 11 · The room" })).not.toBeInTheDocument();
  expect(list().getByRole("link", { name: "+ New pre-mortem" })).toHaveAttribute("href", "/story/");
});

test("/pre-mortems/<id>/ shows that one; not yet pledged, the pledge is next", async () => {
  const { container } = renderHome("/pre-mortems/7/");
  expect(await heading()).toHaveTextContent("Hiring plan");
  expect(list().getByRole("link", { name: "Hiring plan" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByText("✓ Story ready")).toBeInTheDocument();
  expect(screen.queryByText(/Pledge agreed/)).not.toBeInTheDocument();

  expect(track()[2]).toHaveAttribute("aria-current", "step");
  expect(track()[2]).toHaveTextContent("Account");
  expect(track()[1]).toHaveClass("ae-step-done");

  expect(next().getByText("Next · Owner pledge")).toBeInTheDocument();
  expect(next().getByRole("link", { name: /Agree to the pledge/ })).toHaveAttribute("href", "/pre-mortems/7/pledge/");
  expect(next().queryByText("Test the room")).not.toBeInTheDocument();
  expect(container.querySelectorAll(".ae-btn-primary")).toHaveLength(1);

  expect(stepRow("03")).toHaveTextContent("Not agreed");
  expect(within(stepRow("03")).getByText("Needed")).toBeInTheDocument();
  const nextChips = within(byStep()).getAllByText("Next");
  expect(nextChips).toHaveLength(1);
  expect(stepRow("03")).toContainElement(nextChips[0] as HTMLElement);
  expect(within(stepRow("04")).getByText("Later")).toBeInTheDocument();
});

test("pledged, the room is the one step marked Next and there is one accent control", async () => {
  const { container } = renderHome();
  await heading();
  const rows = within(byStep()).getAllByRole("listitem").map((li) => li.textContent);
  expect(rows).toEqual([
    "02Decision8 of 8✓",
    "03Account + pledgeAgreed Oct 16✓",
    "04The roomNot startedNext",
    "05RolesNot startedLater",
    "06FacilitatorNot invitedLater",
    "07ScheduleNot setLater",
  ]);
  expect(container.querySelectorAll(".ae-btn-primary")).toHaveLength(1);
});

test("the timeline runs from today to the edition date, with press day 14 days before committing", async () => {
  renderHome();
  await heading();
  const marks = within(timeline()).getAllByRole("listitem").map((li) => li.textContent);
  expect(marks).toEqual([
    "Oct 16, 2026Today91 days to commitment",
    "By Jan 1, 2027Press dayAt least 14 days before you commit",
    "Jan 15, 2027CommitmentWhen it becomes hard to undo",
    "Apr 1, 2027Edition dateThe date the story is printed for",
  ]);
});

test("days are subtracted across months and years", () => {
  expect(subtractDays("2027-01-15", 14)).toBe("2027-01-01");
  expect(subtractDays("2027-03-10", 14)).toBe("2027-02-24");
  expect(subtractDays("2027-01-05", 14)).toBe("2026-12-22");
  expect(subtractDays("2028-03-01", 1)).toBe("2028-02-29");
});

test("a commitment under 14 days away puts press day in the past and a Note on the decision", async () => {
  vi.setSystemTime(new Date(2027, 0, 5, 12));
  renderHome();
  await heading();
  const marks = within(timeline()).getAllByRole("listitem").map((li) => li.textContent);
  expect(marks[0]).toBe("Jan 5, 2027Today10 days to commitment");
  expect(marks[1]).toContain("By Jan 1, 2027");
  expect(stepRow("02")).toHaveTextContent("8 of 8");
  expect(within(stepRow("02")).getByText("Note")).toBeInTheDocument();
  expect(within(stepRow("02")).queryByText("✓")).not.toBeInTheDocument();
});

test.each([
  ["on the commitment date", new Date(2027, 0, 15, 9)],
  ["after it", new Date(2027, 1, 1, 9)],
])("%s the timeline says it passed and the decision row needs an edit", async (_when, now) => {
  vi.setSystemTime(now);
  renderHome();
  await heading();
  expect(within(timeline()).getAllByRole("listitem")[0]).toHaveTextContent("Commitment date passed");
  expect(stepRow("02")).toHaveTextContent("6 of 8");
  const needed = within(stepRow("02")).getByText("Needed");
  expect(needed.closest("a")).toHaveAttribute("href", "/pre-mortems/42/edit/");
  expect(screen.getByText("✓ Pledge agreed")).toBeInTheDocument();
  expect(screen.queryByText(/Story ready/)).not.toBeInTheDocument();
});

test.each([
  ["UTC", "Agreed Oct 16"],
  ["America/Los_Angeles", "Agreed Oct 15"],
])("Agreed is the day the pledge fell on in the browser's time zone (%s)", async (zone, agreed) => {
  vi.stubEnv("TZ", zone);
  renderHome("/home/", [{ ...PRICING, pledged_at: "2026-10-16T05:30:00+00:00" }]);
  await heading();
  expect(stepRow("03")).toHaveTextContent(agreed);
});

test("a committed decision lists its acknowledged hold with the reason", async () => {
  renderHome("/home/", [{ ...PRICING, status: "committed", committed_reason: "Board signed off" }]);
  await heading();
  expect(byStep()).toHaveTextContent("Acknowledged holds: D6 Already committed. Board signed off");
  expect(screen.getByText("✓ Story ready · ✓ Pledge agreed")).toBeInTheDocument();
});

test.each([
  [true, 1],
  [false, 0],
])("a facilitator (%s) gets a Console link in the bar", async (facilitator, links) => {
  renderHome("/home/", [PRICING], { "GET /api/auth/me/": () => Response.json({ ...ME, facilitator }) });
  await heading();
  const console = within(screen.getByRole("banner")).queryAllByRole("link", { name: "Console" });
  expect(console).toHaveLength(links);
  if (links) expect(console[0]).toHaveAttribute("href", "/console/");
});

test("an owner with no name is shown by their username", async () => {
  renderHome("/home/", [PRICING], { "GET /api/auth/me/": () => Response.json({ ...ME, name: null }) });
  await heading();
  expect(within(screen.getByRole("banner")).getByText("dana@example.com")).toBeInTheDocument();
});

test("sign out ends the session and goes to the pitch", async () => {
  const { user, calls } = renderHome("/home/", [PRICING], {
    "POST /api/auth/sign-out/": () => Response.json({ username: null }),
  });
  await heading();
  await user.click(screen.getByRole("button", { name: "Sign out" }));
  expect(calls.map((c) => `${c.method} ${c.url}`).slice(-2)).toEqual(["GET /api/csrf/", "POST /api/auth/sign-out/"]);
  expect(goTo).toHaveBeenCalledWith("/");
});

test("signed out, home goes to sign-in", async () => {
  renderHome("/home/", [], {
    "GET /api/auth/me/": () => Response.json({ username: null, name: null, facilitator: false }),
    "GET /api/pre-mortems/": () => Response.json({ error: "sign in first" }, { status: 401 }),
  });
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("/sign-in/"));
});

test("an account with no pre-mortems goes from home to the story form", async () => {
  renderHome("/home/", []);
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("/story/"));
});

test("another account's pre-mortem is not found, with a way home", async () => {
  renderHome("/pre-mortems/99/");
  expect(await screen.findByRole("alert")).toHaveTextContent("not found");
  expect(screen.getByRole("link", { name: "Go to your pre-mortems" })).toHaveAttribute("href", "/home/");
  expect(goTo).not.toHaveBeenCalled();
});

const room = (n: number, hold_reason = "") => ({
  ...NO_PROGRESS,
  room: { n, saved_at: "2026-10-16T16:00:00+00:00", hold_reason },
});

test("pledged with the room saved, roles are next everywhere", async () => {
  const { container } = renderHome("/home/", [{ ...PRICING, progress: room(6) }, HIRING]);
  await heading();
  expect(list().getAllByRole("listitem")[0]).toHaveTextContent("Step 5 of 11 · Roles");
  expect(track()[4]).toHaveAttribute("aria-current", "step");
  expect(track()[4]).toHaveTextContent("Roles");
  expect(track()[3]).toHaveClass("ae-step-done");

  expect(next().getByText("Next · Roles")).toBeInTheDocument();
  expect(next().getByRole("link", { name: /Assign roles/ })).toHaveAttribute("href", "/pre-mortems/42/roles/");
  expect(next().queryByText("Not open yet in the alpha.")).not.toBeInTheDocument();
  expect(next().queryByText("Test the room")).not.toBeInTheDocument();

  const rows = within(byStep()).getAllByRole("listitem").map((li) => li.textContent);
  expect(rows.slice(2, 4)).toEqual(["04The room6 peopleEdit the room Done", "05RolesNot startedNext"]);
  expect(within(stepRow("04")).getByRole("link", { name: "Edit the room" })).toHaveAttribute(
    "href",
    "/pre-mortems/42/room/",
  );
  expect(within(byStep()).getAllByText("Next")).toHaveLength(1);
  expect(byStep()).toHaveTextContent("Acknowledged holds: none.");
  expect(container.querySelectorAll(".ae-btn-primary")).toHaveLength(1);
});

test("a room saved before the pledge shows its count, while the pledge stays next", async () => {
  renderHome("/pre-mortems/7/", [PRICING, { ...HIRING, progress: room(5) }]);
  await heading();
  expect(list().getAllByRole("listitem")[1]).toHaveTextContent("Step 3 of 11 · Owner pledge");
  expect(track()[2]).toHaveAttribute("aria-current", "step");
  expect(next().getByText("Next · Owner pledge")).toBeInTheDocument();
  expect(stepRow("04")).toHaveTextContent("5 people");
  expect(within(stepRow("04")).getByText("Done")).toBeInTheDocument();
  expect(within(stepRow("05")).getByText("Later")).toBeInTheDocument();
  expect(within(byStep()).getAllByText("Next")).toHaveLength(1);
  expect(stepRow("03")).toContainElement(within(byStep()).getByText("Next"));
});

test("a room of nine or more shows a Hold chip and lists its acknowledged hold after D6", async () => {
  const preMortem = {
    ...PRICING,
    status: "committed",
    committed_reason: "Board signed off",
    progress: room(10, "Every region lead has to hear this"),
  };
  renderHome("/home/", [preMortem]);
  await heading();
  expect(stepRow("04")).toHaveTextContent("10 people");
  expect(within(stepRow("04")).getByText("Hold")).toBeInTheDocument();
  expect(within(stepRow("04")).queryByText("Done")).not.toBeInTheDocument();
  expect(byStep()).toHaveTextContent(
    "Acknowledged holds: D6 Already committed. Board signed off · C3 Room of 10. Every region lead has to hear this",
  );
});

const ROLES = {
  facilitator: "Kitt Morgan",
  skeptic: "Sam Lee",
  outsider: "Priya Raman",
  skeptic_reason: "",
  outsider_reason: "",
  needed: [] as string[],
};
const INVITE = {
  state: "invited",
  created_at: "2026-10-16T17:00:00+00:00",
  accepted_at: null,
  expires_at: "2026-10-30T17:00:00+00:00",
};
const withRoles = (roles: object = {}, invite: object = {}) => ({
  ...room(6),
  roles: { ...ROLES, ...roles },
  invite: { ...INVITE, ...invite },
});
const ROOM_READ = {
  members: [
    { id: 1, name: "Sam Lee", team: "Sales Ops", relationship: "reports" },
    { id: 2, name: "Priya Raman", team: "", relationship: "peer" },
  ],
  hold_reason: "",
  saved_at: "2026-10-16T16:00:00+00:00",
};
const ROLES_READ = {
  facilitator: {
    name: "Kitt Morgan",
    sign_in: "kitt@example.com",
    state: "invited",
    invite_url: "/invites/tok123/",
    created_at: INVITE.created_at,
    expires_at: INVITE.expires_at,
    accepted_at: null,
  },
  skeptic_id: 1,
  outsider_id: 2,
  skeptic_reason: "",
  outsider_reason: "",
};
const WAITING_ROUTES = {
  "GET /api/pre-mortems/42/roles/": () => Response.json(ROLES_READ),
  "GET /api/pre-mortems/42/room/": () => Response.json(ROOM_READ),
};
const theRoom = () => screen.getByRole("heading", { name: /^The room ·/ }).parentElement?.parentElement as HTMLElement;

test("waiting for the facilitator to accept: F1, the invite to copy again and the room", async () => {
  const { container, user } = renderHome("/home/", [{ ...PRICING, progress: withRoles() }, HIRING], WAITING_ROUTES);
  await heading();
  expect(list().getAllByRole("listitem")[0]).toHaveTextContent("Step 6 of 11 · Facilitator");
  expect(track()[5]).toHaveAttribute("aria-current", "step");
  expect(track()[5]).toHaveTextContent("Facilitator");
  expect(track()[4]).toHaveClass("ae-step-done");

  expect(next().getByText("Step 6 · waiting")).toBeInTheDocument();
  expect(next().getByText("Waiting for Kitt to accept.")).toBeInTheDocument();
  expect(
    next().getByText("Invite created Oct 16 · expires Oct 30. Scheduling opens once Kitt accepts and confirms the story."),
  ).toBeInTheDocument();
  const f1 = next().getByText("Facilitator hasn't accepted yet").closest(".ae-check") as HTMLElement;
  expect(within(f1).getByText("Needed")).toBeInTheDocument();
  expect(within(f1).getByText("F1")).toBeInTheDocument();
  expect(next().getByRole("link", { name: "Choose someone else" })).toHaveAttribute("href", "/pre-mortems/42/roles/");
  expect(next().getByRole("button", { name: /Schedule press day/ })).toBeDisabled();
  expect(next().getByText("Opens when Kitt accepts.")).toBeInTheDocument();

  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  await user.click(next().getByRole("button", { name: "Copy invite again" }));
  expect(writeText).toHaveBeenCalledWith(
    `Hi Kitt, would you facilitate a pre-mortem on our usage-based pricing launch? About an hour, before Jan 1. Accept here: ${window.location.origin}/invites/tok123/`,
  );

  const rows = within(byStep()).getAllByRole("listitem").map((li) => li.textContent);
  expect(rows.slice(3, 5)).toEqual(["05RolesFacilitator, skeptic, outsider✓", "06FacilitatorWaitingNeeded Next"]);
  expect(within(byStep()).getAllByText("Next")).toHaveLength(1);
  expect(byStep()).toHaveTextContent("Acknowledged holds: none.");

  expect(within(theRoom()).getByText("The room · 6 contributors + facilitator")).toBeInTheDocument();
  expect(within(theRoom()).getByRole("link", { name: "Edit the room" })).toHaveAttribute("href", "/pre-mortems/42/room/");
  expect(within(theRoom()).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "SLSam LeeSales Ops",
    "PRPriya Raman",
    "KMKitt MorganFacilitator · pending",
  ]);
  expect(container.querySelectorAll(".ae-btn-primary")).toHaveLength(1);
});

test.each([
  ["declined", "Kitt declined", "Declined"],
  ["expired", "The invite expired", "Expired"],
])("a %s invite shows F1 with a way to choose someone else", async (state, f1, detail) => {
  renderHome("/home/", [{ ...PRICING, progress: withRoles({}, { state }) }], WAITING_ROUTES);
  await heading();
  expect(next().getByText(f1)).toBeInTheDocument();
  expect(next().getByRole("link", { name: "Choose someone else" })).toBeInTheDocument();
  expect(next().queryByText("Waiting for Kitt to accept.")).not.toBeInTheDocument();
  expect(next().queryByRole("button", { name: "Copy invite again" })).not.toBeInTheDocument();
  expect(stepRow("06")).toHaveTextContent(`06Facilitator${detail}Needed Next`);
});

test("an accepted invite ticks the facilitator's row and waits on their confirmation", async () => {
  const progress = withRoles({}, { state: "accepted", accepted_at: "2026-10-18T10:00:00+00:00" });
  renderHome("/home/", [{ ...PRICING, progress }], WAITING_ROUTES);
  await heading();
  expect(stepRow("06")).toHaveTextContent("06FacilitatorAccepted Oct 18✓");
  expect(next().getByText("Step 6 · waiting")).toBeInTheDocument();
  expect(next().getByText("Waiting for Kitt to confirm the story.")).toBeInTheDocument();
  expect(next().queryByText("F1")).not.toBeInTheDocument();
  expect(next().getByText("Opens when Kitt confirms the story.")).toBeInTheDocument();
  expect(within(theRoom()).getAllByRole("listitem")[2]).toHaveTextContent("Kitt MorganFacilitator");
  expect(within(theRoom()).queryByText("Facilitator · pending")).not.toBeInTheDocument();
});

test("missing tags show a Hold each and list their acknowledged reasons", async () => {
  const progress = withRoles({
    skeptic: null,
    outsider: null,
    skeptic_reason: "Everyone doubts it",
    outsider_reason: "Nobody outside knows billing",
  });
  renderHome("/home/", [{ ...PRICING, progress }], WAITING_ROUTES);
  await heading();
  expect(within(stepRow("05")).getAllByText("Hold")).toHaveLength(2);
  expect(byStep()).toHaveTextContent(
    "Acknowledged holds: R3 No skeptic. Everyone doubts it · R4 No outsider. Nobody outside knows billing",
  );
});

test("a skeptic taken out of the room is a Hold with no reason listed", async () => {
  renderHome("/home/", [{ ...PRICING, progress: withRoles({ skeptic: null }) }], WAITING_ROUTES);
  await heading();
  expect(within(stepRow("05")).getAllByText("Hold")).toHaveLength(1);
  expect(byStep()).toHaveTextContent("Acknowledged holds: none.");
});

test("a facilitator who is now in the room shows Needed on the roles row", async () => {
  renderHome("/home/", [{ ...PRICING, progress: withRoles({ needed: ["R2"], skeptic: null }) }], WAITING_ROUTES);
  await heading();
  expect(within(stepRow("05")).getByText("Needed")).toBeInTheDocument();
  expect(within(stepRow("05")).queryByText("Hold")).not.toBeInTheDocument();
});

test("roles saved before the pledge leave the pledge next", async () => {
  renderHome("/home/", [{ ...PRICING, pledged_at: null, progress: withRoles() }]);
  await heading();
  expect(list().getAllByRole("listitem")[0]).toHaveTextContent("Step 3 of 11 · Owner pledge");
  expect(within(stepRow("06")).getByText("Later")).toBeInTheDocument();
  expect(stepRow("03")).toContainElement(within(byStep()).getByText("Next"));
});

const SCHEDULE = {
  confirmed_at: "2026-10-18T10:00:00+00:00",
  practice: "done",
  date: null,
  start: null,
  minutes: null,
  gap_reason: "",
  length_reason: "",
  open: [],
};
const withSchedule = (schedule: object = {}) => ({
  ...withRoles({}, { state: "accepted", accepted_at: "2026-10-18T10:00:00+00:00" }),
  schedule: { ...SCHEDULE, ...schedule },
});
const LOCKED = { date: "2026-12-03", start: "10:00", minutes: 60 };

test("once the facilitator confirms, scheduling is next and open", async () => {
  renderHome("/home/", [{ ...PRICING, progress: withSchedule() }], WAITING_ROUTES);
  await heading();
  expect(list().getAllByRole("listitem")[0]).toHaveTextContent("Step 7 of 11 · Schedule");
  expect(track()[6]).toHaveAttribute("aria-current", "step");
  expect(track()[6]).toHaveTextContent("Schedule");
  expect(next().getByRole("link", { name: /Schedule press day/ })).toHaveAttribute("href", "/pre-mortems/42/schedule/");
  expect(stepRow("07")).toHaveTextContent("07ScheduleNot setNext");
});

test("practice alone, before confirming, leaves scheduling shut", async () => {
  renderHome("/home/", [{ ...PRICING, progress: withSchedule({ confirmed_at: null }) }], WAITING_ROUTES);
  await heading();
  expect(next().getByRole("button", { name: /Schedule press day/ })).toBeDisabled();
  expect(list().getAllByRole("listitem")[0]).toHaveTextContent("Step 6 of 11 · Facilitator");
});

test("a locked press day moves the owner on to the proofs", async () => {
  renderHome("/home/", [{ ...PRICING, progress: withSchedule(LOCKED) }], WAITING_ROUTES);
  await heading();
  expect(list().getAllByRole("listitem")[0]).toHaveTextContent("Step 8 of 11 · Proofs");
  expect(track()[7]).toHaveAttribute("aria-current", "step");
  expect(track()[7]).toHaveTextContent("Proofs");
  expect(stepRow("07")).toHaveTextContent("07ScheduleThu, Dec 3 · 10:00–11:00am✓");
  expect(next().getByText("Press day locked")).toBeInTheDocument();
  expect(next().getByText("Thu, Dec 3 · 10:00–11:00am")).toBeInTheDocument();
  expect(next().getByRole("link", { name: "Move the date" })).toHaveAttribute("href", "/pre-mortems/42/schedule/");
});

test("S1 open shows Needed on the schedule row, and S2 or S3 a Hold", async () => {
  const progress = withSchedule({ ...LOCKED, open: ["S1", "S3"] });
  renderHome("/home/", [{ ...PRICING, progress }], WAITING_ROUTES);
  await heading();
  expect(within(stepRow("07")).getByText("Needed")).toBeInTheDocument();
  expect(within(stepRow("07")).getAllByText("Hold")).toHaveLength(1);
  expect(within(stepRow("07")).queryByText("✓")).not.toBeInTheDocument();
});

test("the holds list S2 and S3 with their reasons, and F2 as a Note when practice was skipped", async () => {
  const progress = withSchedule({ ...LOCKED, practice: "skipped", gap_reason: "Board moved", length_reason: "Top 3 only" });
  renderHome("/home/", [{ ...PRICING, progress }], WAITING_ROUTES);
  await heading();
  expect(byStep()).toHaveTextContent(
    "Acknowledged holds: S2 Under two weeks before commitment. Board moved · S3 Short slot. Top 3 only Note: F2 Facilitator skipped practice.",
  );
});

test.each([
  [[], 0],
  [[{ id: 9 }], 1],
])("an owner who facilitates gets a Facilitating link", async (sessions, links) => {
  renderHome("/home/", [PRICING], { "GET /api/facilitating/": () => Response.json({ pre_mortems: sessions }) });
  await heading();
  const link = within(screen.getByRole("banner")).queryAllByRole("link", { name: "Facilitating" });
  expect(link).toHaveLength(links);
  if (links) expect(link[0]).toHaveAttribute("href", "/facilitating/");
});

test("a facilitator replaced after locking: the date stays, and the home waits on the new one", async () => {
  const progress = { ...withSchedule({ ...LOCKED, confirmed_at: null, practice: "" }), invite: { ...INVITE } };
  renderHome("/home/", [{ ...PRICING, progress }], WAITING_ROUTES);
  await heading();
  expect(list().getAllByRole("listitem")[0]).toHaveTextContent("Step 6 of 11 · Facilitator");
  expect(next().queryByText("Press day locked")).not.toBeInTheDocument();
  expect(next().getByText("Waiting for Kitt to accept.")).toBeInTheDocument();
  expect(next().getByRole("button", { name: /Schedule press day/ })).toBeDisabled();
});

const ON_PRESS_DAY = { ...PRICING, progress: withSchedule(LOCKED), press_day: { printed: false, follow_ups: null } };
const PRESS_DAY_COPY = [
  "Kitt runs press day. You join on your phone with the same code as everyone else, write your own pieces, and go last.",
  "What changes for you today",
  "Join from your phone",
  "The code appears on the shared screen when Kitt opens the room.",
  "Your laptop goes quiet",
  "You can't see the facilitator's console or anyone's progress during press day.",
  "Your answers are private too",
  "Your confidence and “Said everything?” answers count in the room totals like anyone's. Nobody sees yours.",
  "Your pledge, agreed Oct 16",
  "I'll go last. I won't rebut until the round ends.",
  "Your contributors saw this on their phones before press day. Kitt will hold you to it, kindly.",
  "After press day",
  "Your private debrief opens here as soon as Kitt closes press day.",
  "Debrief · locked until close",
];
const whereThisPlanIs = () => within(screen.getByRole("navigation", { name: "Where this plan is" })).getAllByRole("listitem");

test.each(["/home/", "/pre-mortems/42/"])("%s on press day: the laptop goes quiet, with the design's copy", async (path) => {
  renderHome(path, [ON_PRESS_DAY, HIRING], WAITING_ROUTES);
  expect(await heading()).toHaveTextContent("Today you're one of the contributors.");

  expect(within(screen.getByRole("banner")).getByText("· Press day · today 10:00 AM")).toBeInTheDocument();
  for (const line of PRESS_DAY_COPY) expect(screen.getByText(line)).toBeInTheDocument();
  expect(screen.getByText("Usage-based pricing launch", { selector: ".ae-kicker" })).toBeInTheDocument();
  expect(whereThisPlanIs()[8]).toHaveAttribute("aria-current", "step");
  expect(whereThisPlanIs()[8]).toHaveTextContent("Press day");
  expect(list().getAllByRole("listitem")[0]).toHaveTextContent("Step 9 of 11 · Press day");

  // Nothing to change, and nothing of the press day's progress.
  expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Move the date" })).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Next" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Before we go to print · by step" })).not.toBeInTheDocument();
});

test("a pre-mortem without a press day keeps its home", async () => {
  renderHome("/home/", [{ ...ON_PRESS_DAY, press_day: null }], WAITING_ROUTES);
  expect(await heading()).toHaveTextContent("Usage-based pricing launch");
  expect(within(screen.getByRole("banner")).getByText("· Home")).toBeInTheDocument();
  expect(screen.queryByText("Today you're one of the contributors.")).not.toBeInTheDocument();
});

test("the press day's start reads in the afternoon too", async () => {
  renderHome("/home/", [{ ...ON_PRESS_DAY, progress: withSchedule({ ...LOCKED, start: "13:30" }) }], WAITING_ROUTES);
  await heading();
  expect(within(screen.getByRole("banner")).getByText("· Press day · today 1:30 PM")).toBeInTheDocument();
});

const FOLLOW_UPS: FollowUps = { sent_at: null, late: false, follow_up_edition: "2026-12-17" };
const CHECK_INS: CheckInsProgress = {
  follow_up_edition: "2026-12-17",
  follow_up_saved_at: null,
  go_no_go: "2027-01-01",
  gonogo_saved_at: null,
  gonogo_call: null,
  gonogo_late: false,
  edition_day: "2027-04-01",
  closed_at: null,
};
const printedWith = (followUps: FollowUps, checkIns: Partial<CheckInsProgress> = {}) => ({
  ...ON_PRESS_DAY,
  press_day: { printed: true as const, follow_ups: followUps, check_ins: { ...CHECK_INS, ...checkIns } },
});

test("once printed, the home's next step is follow-ups, with the way to the debrief", async () => {
  renderHome("/home/", [printedWith(FOLLOW_UPS)], WAITING_ROUTES);
  expect(await heading()).toHaveTextContent("Usage-based pricing launch");

  expect(within(screen.getByRole("banner")).getByText("· Press day")).toBeInTheDocument();
  const next = screen.getByRole("region", { name: "Next" });
  expect(within(next).getByText("Next · CTA 5 · Send follow-ups")).toBeInTheDocument();
  expect(within(next).getByRole("link", { name: "Send follow-ups" })).toHaveAttribute(
    "href",
    `/pre-mortems/${ON_PRESS_DAY.id}/follow-ups/`,
  );
  expect(within(next).getByRole("link", { name: "Your debrief" })).toHaveAttribute(
    "href",
    `/pre-mortems/${ON_PRESS_DAY.id}/debrief/`,
  );
  expect(screen.getByText("Step 10 of 11 · Send follow-ups")).toBeInTheDocument();
  expect(screen.queryByText("Today you're one of the contributors.")).not.toBeInTheDocument();
  expect(screen.queryByText("Debrief · locked until close")).not.toBeInTheDocument();
  expect(whereThisPlanIs()[9]).toHaveAttribute("aria-current", "step");
});

const sendRow = () => screen.getByText("Send follow-ups", { selector: ".home-step-name" }).closest("li") as HTMLElement;

test("before follow-ups are sent, the step-10 row says so and there is no K1 Note", async () => {
  renderHome("/home/", [printedWith(FOLLOW_UPS)], WAITING_ROUTES);
  await heading();
  expect(sendRow()).toHaveTextContent("10Send follow-upsNot sentNext");
  expect(screen.queryByText("Follow-ups not sent yet")).not.toBeInTheDocument();
});

test("follow-ups overdue show a K1 Note on the home", async () => {
  renderHome("/home/", [printedWith({ ...FOLLOW_UPS, late: true })], WAITING_ROUTES);
  await heading();
  const note = screen.getByText("Follow-ups not sent yet").closest("p") as HTMLElement;
  expect(note).toHaveTextContent("Note K1 Follow-ups not sent yet");
});

test("once sent, the step-10 row reads the day with a tick, and next is the follow-up edition", async () => {
  renderHome("/home/", [printedWith({ ...FOLLOW_UPS, sent_at: "2026-12-04T15:00:00+00:00" })], WAITING_ROUTES);
  await heading();
  expect(sendRow()).toHaveTextContent("10Send follow-upsSent Dec 4✓");
  expect(next().getByText("Next · Follow-up edition · Dec 17")).toBeInTheDocument();
  expect(next().queryByRole("link", { name: "Send follow-ups" })).not.toBeInTheDocument();
  expect(screen.queryByText("Follow-ups not sent yet")).not.toBeInTheDocument();
  expect(screen.getByText("Step 11 of 11 · Next editions")).toBeInTheDocument();
  expect(whereThisPlanIs()[10]).toHaveAttribute("aria-current", "step");
});

const SENT = { ...FOLLOW_UPS, sent_at: "2026-12-04T15:00:00+00:00" };
const checkInRow = (name: string) => screen.getByRole("link", { name }).closest("li") as HTMLElement;

test("the step-11 rows say when each check-in is due and link to it", async () => {
  renderHome("/home/", [printedWith(FOLLOW_UPS)], WAITING_ROUTES);
  await heading();
  expect(checkInRow("Follow-up edition")).toHaveTextContent(/^11Follow-up editionDue Dec 17$/);
  expect(checkInRow("Go/no-go")).toHaveTextContent(/^11Go\/no-goDue Jan 1$/);
  expect(screen.getByRole("link", { name: "Follow-up edition" })).toHaveAttribute(
    "href",
    `/pre-mortems/${ON_PRESS_DAY.id}/follow-up-edition/`,
  );
  expect(screen.getByRole("link", { name: "Go/no-go" })).toHaveAttribute(
    "href",
    `/pre-mortems/${ON_PRESS_DAY.id}/go-no-go/`,
  );
});

test("once the follow-up edition is saved, its row reads the day and next is go/no-go", async () => {
  renderHome("/home/", [printedWith(SENT, { follow_up_saved_at: "2026-12-17T15:00:00+00:00" })], WAITING_ROUTES);
  await heading();
  expect(checkInRow("Follow-up edition")).toHaveTextContent(/^11Follow-up editionSaved Dec 17✓$/);
  expect(checkInRow("Go/no-go")).toHaveTextContent(/^11Go\/no-goDue Jan 1Next$/);
  expect(next().getByText("Next · Go/no-go · Jan 1")).toBeInTheDocument();
});

test("next points at whichever check-in is due first and unsaved", async () => {
  renderHome("/home/", [printedWith(SENT, { go_no_go: "2026-12-10" })], WAITING_ROUTES);
  await heading();
  expect(next().getByText("Next · Go/no-go · Dec 10")).toBeInTheDocument();
  expect(checkInRow("Go/no-go")).toHaveTextContent(/Next$/);
  expect(checkInRow("Follow-up edition")).toHaveTextContent(/Due Dec 17$/);
});

test("a saved go/no-go reads its call, and with both saved next is edition day", async () => {
  const both = { follow_up_saved_at: "2026-12-17T15:00:00+00:00", gonogo_saved_at: "2027-01-01T15:00:00+00:00" };
  renderHome("/home/", [printedWith(SENT, { ...both, gonogo_call: "pause" })], WAITING_ROUTES);
  await heading();
  expect(checkInRow("Go/no-go")).toHaveTextContent(/^11Go\/no-goPause✓$/);
  expect(next().getByText("Next · Edition day · Apr 1")).toBeInTheDocument();
});

test("go/no-go past its day unsaved shows as late", async () => {
  renderHome("/home/", [printedWith(SENT, { follow_up_saved_at: "2026-12-17T15:00:00+00:00", gonogo_late: true })], WAITING_ROUTES);
  await heading();
  expect(checkInRow("Go/no-go")).toHaveTextContent(/^11Go\/no-goDue Jan 1LateNext$/);
});

test("the edition day row links to it, and is next once both check-ins are saved", async () => {
  const both = { follow_up_saved_at: "2026-12-17T15:00:00+00:00", gonogo_saved_at: "2027-01-01T15:00:00+00:00" };
  renderHome("/home/", [printedWith(SENT, both)], WAITING_ROUTES);
  await heading();
  expect(checkInRow("Edition day")).toHaveTextContent(/^11Edition dayDue Apr 1Next$/);
  expect(screen.getByRole("link", { name: "Edition day" })).toHaveAttribute("href", `/pre-mortems/${ON_PRESS_DAY.id}/edition-day/`);
});

test("a closed story reads its day in the side list and on its row, with every step done", async () => {
  const closed = {
    follow_up_saved_at: "2026-12-17T15:00:00+00:00",
    gonogo_saved_at: "2027-01-01T15:00:00+00:00",
    closed_at: "2027-04-01T16:00:00+00:00",
  };
  renderHome("/home/", [printedWith(SENT, closed)], WAITING_ROUTES);
  await heading();
  expect(list().getAllByRole("listitem")[0]).toHaveTextContent("Closed Apr 1");
  expect(list().queryByText("Step 11 of 11 · Next editions")).not.toBeInTheDocument();
  expect(checkInRow("Edition day")).toHaveTextContent(/^11Edition dayClosed Apr 1✓$/);
  expect(next().getByText("Closed Apr 1")).toBeInTheDocument();
  const steps = whereThisPlanIs();
  expect(steps.every((s) => s.textContent?.startsWith("✓"))).toBe(true);
  expect(steps.some((s) => s.hasAttribute("aria-current"))).toBe(false);
});

test("a story closed before the follow-ups were sent reads closed, not send follow-ups", async () => {
  renderHome("/home/", [printedWith({ ...FOLLOW_UPS, late: true }, { closed_at: "2027-04-01T16:00:00+00:00" })], WAITING_ROUTES);
  await heading();
  expect(next().getByText("Closed Apr 1")).toBeInTheDocument();
  expect(next().queryByRole("link", { name: "Send follow-ups" })).not.toBeInTheDocument();
  expect(screen.queryByText("Follow-ups not sent yet")).not.toBeInTheDocument();
});
