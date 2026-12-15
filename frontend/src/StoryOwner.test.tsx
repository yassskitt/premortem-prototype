import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { goTo } from "./navigate";
import { DRAFT_KEY, type Draft, EMPTY_DRAFT } from "./storyDraft";
import { stubApi, visit } from "./testApi";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));

const ME = { username: "dana@example.com", name: "Dana Ortiz", facilitator: false };
const SIGNED_OUT = { username: null, name: null, facilitator: false };
const SAVED = {
  id: 42,
  name: "Usage-based pricing launch",
  decision: "Roll out usage-based pricing",
  success: "Churn flat",
  commitment_date: "2027-01-15",
  edition_date: "2027-04-01",
  status: "committed",
  committed_reason: "Board signed off",
  pledged_at: null,
  created_at: "2026-10-01T09:00:00+00:00",
  progress: { room: null, roles: null, invite: null, schedule: null },
  press_day: null as { printed: boolean } | null,
};
const READY: Draft = {
  ...EMPTY_DRAFT,
  name: "Usage pricing",
  stmt: "Launch usage pricing",
  success: "Churn under 2%",
  commit: "2027-01-15",
  horizon: "2027-04-15",
  status: "approved",
};
const STORY_SENT = {
  name: "Usage pricing",
  decision: "Launch usage pricing",
  success: "Churn under 2%",
  commitment_date: "2027-01-15",
  edition_date: "2027-04-15",
  status: "approved",
  committed_reason: "",
};

beforeEach(() => {
  vi.mocked(goTo).mockClear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 16, 12));
  window.localStorage.clear();
});

function renderAt(path: string, routes: Parameters<typeof stubApi>[0] = {}, draft?: Draft) {
  if (draft) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  visit(path);
  const calls = stubApi({
    "GET /api/auth/me/": () => Response.json(ME),
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/pre-mortems/42/": () => Response.json({ pre_mortem: SAVED }),
    ...routes,
  });
  return { ...render(<App />), user: userEvent.setup(), calls };
}

const panel = () => within(screen.getByRole("complementary", { name: "Before we go to print" }));
const save = () => panel().getByRole("button", { name: /Save the story/ });
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const owner = () => screen.findByText("Dana Ortiz");
const writes = (calls: { method: string; url: string }[]) =>
  calls.filter((c) => c.method !== "GET").map((c) => `${c.method} ${c.url}`);

test("signed in, /story/ shows the owner's bar and copy, not the invitation to sign in", async () => {
  renderAt("/story/", {}, READY);
  await owner();
  const bar = within(screen.getByRole("banner"));
  expect(bar.getByText("Owner")).toBeInTheDocument();
  expect(bar.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  expect(bar.getByText("· The story · Step 2 of 11")).toBeInTheDocument();
  expect(bar.queryByText("No account yet")).not.toBeInTheDocument();
  expect(bar.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  expect(screen.getByText("Test your decision · CTA 1")).toBeInTheDocument();
  expect(panel().getByText("Ready. Save it to your pre-mortems.")).toBeInTheDocument();
  expect(panel().queryByText("Ready. Next, save it to an account.")).not.toBeInTheDocument();
  expect(panel().queryByText("Your answers stay in this browser until you save.")).not.toBeInTheDocument();
});

test("signed out, /story/ stays as it is", async () => {
  const { calls } = renderAt("/story/", { "GET /api/auth/me/": () => Response.json(SIGNED_OUT) }, READY);
  await vi.waitFor(() => expect(calls.map((c) => c.url)).toContain("/api/auth/me/"));
  expect(within(screen.getByRole("banner")).getByText("No account yet")).toBeInTheDocument();
  expect(panel().getByText("Ready. Next, save it to an account.")).toBeInTheDocument();
  expect(panel().getByText("Your answers stay in this browser until you save.")).toBeInTheDocument();
  expect(panel().getByRole("link", { name: /Save the story/ })).toHaveAttribute("href", "/account/");
});

test("+ New pre-mortem opens the draft this browser kept", async () => {
  renderAt("/story/", {}, READY);
  await owner();
  expect(field("What does your team call it?").value).toBe("Usage pricing");
  expect(field("The decision, in one sentence").value).toBe("Launch usage pricing");
});

test("signed in, saving a new story posts it, clears the draft and goes to its pledge", async () => {
  const { user, calls } = renderAt(
    "/story/",
    { "POST /api/pre-mortems/": () => Response.json({ pre_mortem: { ...SAVED, id: 51 } }, { status: 201 }) },
    READY,
  );
  await owner();
  await user.click(save());
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("/pre-mortems/51/pledge/"));
  expect(writes(calls)).toEqual(["POST /api/pre-mortems/"]);
  const post = calls.find((c) => c.method === "POST");
  expect(post?.body).toEqual({ story: STORY_SENT });
  expect(calls.findIndex((c) => c.url === "/api/csrf/")).toBeLessThan(calls.indexOf(post as never));
  expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull();
});

test("a refused save shows the server's message and keeps the form and the draft", async () => {
  const { user } = renderAt(
    "/story/",
    {
      "POST /api/pre-mortems/": () =>
        Response.json({ error: "The commitment date must be after today." }, { status: 400 }),
    },
    READY,
  );
  await owner();
  await user.click(save());
  expect(await screen.findByRole("alert")).toHaveTextContent("The commitment date must be after today.");
  expect(field("What does your team call it?").value).toBe("Usage pricing");
  expect(save()).toBeEnabled();
  expect(goTo).not.toHaveBeenCalled();
  expect(JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? "null")).toEqual(READY);
});

test("editing fills the form from the saved story, a committed one already acknowledged", async () => {
  renderAt("/pre-mortems/42/edit/");
  await owner();
  expect(field("What does your team call it?").value).toBe("Usage-based pricing launch");
  expect(field("The decision, in one sentence").value).toBe("Roll out usage-based pricing");
  expect(field("What does success look like?").value).toBe("Churn flat");
  expect(field("Commitment date").value).toBe("2027-01-15");
  expect(field("The edition date").value).toBe("2027-04-01");
  expect(screen.getByRole("radio", { name: /Committed/ })).toBeChecked();
  expect(screen.queryByText("Already committed.")).not.toBeInTheDocument();
  expect(panel().getByText("Your reason: Board signed off")).toBeInTheDocument();
  expect(panel().getByText("Ready. Save it to your pre-mortems.")).toBeInTheDocument();
});

test("editing hides the step and the kicker, puts the story and goes back to its page", async () => {
  const { user, calls } = renderAt("/pre-mortems/42/edit/", {
    "PUT /api/pre-mortems/42/": () => Response.json({ pre_mortem: { ...SAVED, name: "Pricing" } }),
  });
  await owner();
  const bar = within(screen.getByRole("banner"));
  expect(bar.getByText("· The story")).toBeInTheDocument();
  expect(screen.queryByText(/Step 2 of 11/)).not.toBeInTheDocument();
  expect(screen.queryByText("Test your decision · CTA 1")).not.toBeInTheDocument();

  await user.clear(field("What does your team call it?"));
  await user.type(field("What does your team call it?"), "Pricing");
  await user.click(save());
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("/pre-mortems/42/"));
  expect(writes(calls)).toEqual(["PUT /api/pre-mortems/42/"]);
  expect(calls.find((c) => c.method === "PUT")?.body).toEqual({
    story: {
      name: "Pricing",
      decision: "Roll out usage-based pricing",
      success: "Churn flat",
      commitment_date: "2027-01-15",
      edition_date: "2027-04-01",
      status: "committed",
      committed_reason: "Board signed off",
    },
  });
});

test("edits aren't written to the browser's new-story draft", async () => {
  const { user } = renderAt("/pre-mortems/42/edit/", {}, READY);
  await owner();
  await user.type(field("What does your team call it?"), " two");
  expect(JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? "null")).toEqual(READY);
});

test("a commitment date that has passed holds the edit until the date moves", async () => {
  vi.setSystemTime(new Date(2027, 0, 20, 12));
  renderAt("/pre-mortems/42/edit/");
  await owner();
  expect(save()).toBeDisabled();
  expect(panel().getByText("Commitment date has passed")).toBeInTheDocument();
});

test("editing signed out goes to sign-in", async () => {
  renderAt("/pre-mortems/42/edit/", {
    "GET /api/auth/me/": () => Response.json(SIGNED_OUT),
    "GET /api/pre-mortems/42/": () => Response.json({ error: "sign in first" }, { status: 401 }),
  });
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("/sign-in/"));
});

test("editing another account's pre-mortem is not found, with a way home", async () => {
  renderAt("/pre-mortems/42/edit/", {
    "GET /api/pre-mortems/42/": () => Response.json({ error: "not found" }, { status: 404 }),
  });
  expect(await screen.findByRole("alert")).toHaveTextContent("not found");
  expect(screen.getByRole("link", { name: "Go to your pre-mortems" })).toHaveAttribute("href", "/home/");
});

test("sign out from the story form ends the session and goes to the pitch", async () => {
  const { user, calls } = renderAt("/story/", { "POST /api/auth/sign-out/": () => Response.json(SIGNED_OUT) });
  await owner();
  await user.click(screen.getByRole("button", { name: "Sign out" }));
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("/"));
  expect(writes(calls)).toEqual(["POST /api/auth/sign-out/"]);
});

test("once press day opens, the story is read-only", async () => {
  renderAt("/pre-mortems/42/edit/", {
    "GET /api/pre-mortems/42/": () => Response.json({ pre_mortem: { ...SAVED, press_day: { printed: false } } }),
  });
  expect(await screen.findByRole("status")).toHaveTextContent("Press day has started; the story is locked.");
  const controls = screen.getByRole("group").querySelectorAll("input, select, textarea, button");
  expect(controls.length).toBeGreaterThan(1);
  for (const control of controls) expect(control).toBeDisabled();
  expect(field("What does your team call it?")).toHaveValue(SAVED.name);
});
