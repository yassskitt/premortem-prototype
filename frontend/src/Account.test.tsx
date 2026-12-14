import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { goTo } from "./navigate";
import { DRAFT_KEY, type Draft, EMPTY_DRAFT } from "./storyDraft";
import { stubApi, visit } from "./testApi";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));

const READY: Draft = {
  ...EMPTY_DRAFT,
  name: "Usage-based pricing launch",
  stmt: "Move all new and renewing accounts to usage-based pricing on Jan 15, 2027",
  success: "Usage-based pricing live, with churn at or below today's levels.",
  commit: "2027-01-15",
  horizon: "2027-04-01",
  status: "approved",
};

const CREATED = {
  username: "dana@example.com",
  name: "Dana Ortiz",
  pre_mortem: { id: 42 },
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 16, 12));
  window.localStorage.clear();
  vi.mocked(goTo).mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderAccount(draft: Draft | null, routes: Parameters<typeof stubApi>[0] = {}) {
  if (draft) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  visit("/account/");
  const calls = stubApi({ "GET /api/csrf/": () => Response.json({ ok: true }), ...routes });
  return { ...render(<App />), user: userEvent.setup(), calls };
}

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
  await user.type(field("Your name"), "Dana Ortiz");
  await user.type(field("Work email"), "dana@example.com");
  await user.type(field("Password"), "correct horse");
  await user.click(screen.getByRole("button", { name: /Create account/ }));
}

// Without a ready draft

test.each([
  ["no draft", null],
  ["a Needed item", { ...READY, success: "  " }],
  ["an unacknowledged Hold", { ...READY, status: "committed", reason: "Testing", acked: false }],
] as [string, Draft | null][])("with %s, the browser goes back to the story", (_, draft) => {
  const { container } = renderAccount(draft);
  expect(goTo).toHaveBeenCalledWith("/story/");
  expect(container).toBeEmptyDOMElement();
});

test("an acknowledged Hold is ready", () => {
  renderAccount({ ...READY, status: "committed", reason: "Testing", acked: true });
  expect(goTo).not.toHaveBeenCalled();
  expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
});

// The page

test("the site bar, the track and the heading", () => {
  renderAccount(READY);
  const bar = within(screen.getByRole("banner"));
  expect(bar.getByRole("link", { name: "Pre-Mortem · Step 3 of 11" })).toHaveAttribute("href", "/");
  expect(bar.getByText("Have an account?")).toBeInTheDocument();
  expect(bar.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in/");
  const track = within(screen.getByRole("navigation", { name: "Your journey" })).getAllByRole("listitem");
  expect(track).toHaveLength(11);
  expect(track[0]).toHaveClass("ae-step-done");
  expect(track[1]).toHaveClass("ae-step-done");
  expect(track[2]).toHaveAttribute("aria-current", "step");
  expect(track[2]).toHaveTextContent("Account");
  expect(screen.getByText("✓ Ready to print · 8 of 8")).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your story is ready. Save it to keep going.");
  expect(
    screen.getByText("Only you and your facilitator need accounts. Contributors join with a code."),
  ).toBeInTheDocument();
});

test("the draft card shows the story from the draft", () => {
  renderAccount(READY);
  const card = within(screen.getByRole("article", { name: "Your draft" }));
  expect(card.getByText("The Advance Edition · draft")).toBeInTheDocument();
  expect(card.getByText("Thursday, April 1, 2027")).toBeInTheDocument();
  expect(card.getByRole("heading", { name: "Usage-based pricing launch fails" })).toBeInTheDocument();
  expect(
    card.getByText("Move all new and renewing accounts to usage-based pricing on Jan 15, 2027."),
  ).toBeInTheDocument();
  expect(card.getByText("Success looks like")).toBeInTheDocument();
  expect(card.getByText("Usage-based pricing live, with churn at or below today's levels.")).toBeInTheDocument();
  const facts = card.getAllByRole("term").map((t) => `${t.textContent}: ${t.nextElementSibling?.textContent}`);
  expect(facts).toEqual(["Commitment: Jan 15, 2027", "Edition date: Apr 1, 2027", "Status: Approved"]);
  const later = within(card.getByRole("region", { name: "Still to be written" }));
  for (const text of [
    "Still to be written · press day",
    "On the record",
    "Shared reasons, by name",
    "The correction",
    "Fix, owner, sign to watch",
    "Your call",
    "Proceed",
    "Modify",
    "Reconsider",
    "On the record, last",
  ])
    expect(later.getByText(text)).toBeInTheDocument();
  expect(card.getByRole("link", { name: "Edit the story" })).toHaveAttribute("href", "/story/");
});

test("the form's copy, and Create account is the only accent-filled control", () => {
  const { container } = renderAccount(READY);
  const form = within(screen.getByRole("form", { name: "Create your account" }));
  expect(form.getByText("Shown to contributors as the owner.")).toBeInTheDocument();
  expect(form.getByText("Your sign-in. We never send email.")).toBeInTheDocument();
  expect(form.getByText("At least 8 characters.")).toBeInTheDocument();
  expect(field("Password")).toHaveAttribute("type", "password");
  expect(form.getByText("Next: your owner pledge.")).toBeInTheDocument();
  const primary = container.querySelectorAll(".ae-btn-primary");
  expect(primary).toHaveLength(1);
  expect(primary[0]).toHaveTextContent("Create account");
});

// Submitting

test("creating the account sends the story, clears the draft and goes to the pledge", async () => {
  const { user, calls } = renderAccount(
    { ...READY, reason: "left from before" },
    { "POST /api/owners/": () => Response.json(CREATED, { status: 201 }) },
  );
  await fillAndSubmit(user);
  await waitFor(() => expect(goTo).toHaveBeenCalledWith("/pre-mortems/42/pledge/"));
  const post = calls.find((c) => c.url === "/api/owners/");
  expect(post?.body).toEqual({
    name: "Dana Ortiz",
    email: "dana@example.com",
    password: "correct horse",
    story: {
      name: READY.name,
      decision: READY.stmt,
      success: READY.success,
      commitment_date: "2027-01-15",
      edition_date: "2027-04-01",
      status: "approved",
      committed_reason: "",
    },
  });
  const csrfAt = calls.findIndex((c) => c.url === "/api/csrf/");
  expect(csrfAt).toBeGreaterThanOrEqual(0);
  expect(csrfAt).toBeLessThan(calls.indexOf(post!));
  expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull();
});

test("a committed story carries its reason", async () => {
  const { user, calls } = renderAccount(
    { ...READY, status: "committed", reason: "Testing the rollout", acked: true },
    { "POST /api/owners/": () => Response.json(CREATED, { status: 201 }) },
  );
  await fillAndSubmit(user);
  await waitFor(() => expect(goTo).toHaveBeenCalled());
  const story = (calls.find((c) => c.url === "/api/owners/")?.body as { story: Record<string, string> }).story;
  expect(story.status).toBe("committed");
  expect(story.committed_reason).toBe("Testing the rollout");
});

test("a refusal shows the error, keeps name, email and the draft, and clears the password", async () => {
  const { user } = renderAccount(READY, {
    "POST /api/owners/": () =>
      Response.json({ error: "An account with this email already exists. Sign in instead." }, { status: 400 }),
  });
  await fillAndSubmit(user);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "An account with this email already exists. Sign in instead.",
  );
  expect(field("Your name").value).toBe("Dana Ortiz");
  expect(field("Work email").value).toBe("dana@example.com");
  expect(field("Password").value).toBe("");
  expect(JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? "null")).toEqual(READY);
  expect(goTo).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: /Create account/ })).toBeEnabled();
});

test("the button is disabled while the request runs", async () => {
  let answer: (r: Response) => void = () => {};
  const { user } = renderAccount(READY, {
    "POST /api/owners/": () => new Promise<Response>((resolve) => (answer = resolve)),
  });
  await fillAndSubmit(user);
  await waitFor(() => expect(screen.getByRole("button", { name: /Create account/ })).toBeDisabled());
  answer(Response.json(CREATED, { status: 201 }));
  await waitFor(() => expect(goTo).toHaveBeenCalled());
});
