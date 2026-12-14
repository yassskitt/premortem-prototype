import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { goTo } from "./navigate";
import { stubApi, visit } from "./testApi";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));

const PRE_MORTEM = {
  id: 42,
  name: "Usage-based pricing launch",
  decision:
    "Move all new and renewing accounts to usage-based pricing on Jan 15, 2027",
  success: "Usage-based pricing live, with churn at or below today's levels.",
  commitment_date: "2027-01-15",
  edition_date: "2027-04-01",
  status: "approved",
  committed_reason: "",
  pledged_at: null as string | null,
  created_at: "2026-12-01T09:00:00+00:00",
};
const AGREED = { ...PRE_MORTEM, pledged_at: "2026-12-01T09:30:00+00:00" };
const ME = { username: "dana@example.com", name: "Dana Ortiz" };

beforeEach(() => {
  vi.mocked(goTo).mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderPledge(
  routes: Parameters<typeof stubApi>[0] = {},
  preMortem = PRE_MORTEM,
) {
  visit("/pre-mortems/42/pledge/");
  const calls = stubApi({
    "GET /api/auth/me/": () => Response.json(ME),
    "GET /api/pre-mortems/42/": () => Response.json({ pre_mortem: preMortem }),
    "GET /api/csrf/": () => Response.json({ ok: true }),
    ...routes,
  });
  return { ...render(<App />), user: userEvent.setup(), calls };
}

const promise = (name: RegExp) => screen.getByRole("checkbox", { name });
const goOn = () =>
  screen.getByRole("button", { name: /Go to your pre-mortem/ });
const preview = () =>
  within(
    screen.getByRole("complementary", { name: "Contributors will see this" }),
  );

test("the site bar, the heading, the promises and the preview", async () => {
  renderPledge();
  const bar = within(await screen.findByRole("banner"));
  expect(bar.getByText("· Step 3 of 11 · Owner pledge")).toBeInTheDocument();
  expect(bar.getByText("Pre-Mortem", { exact: false })).toBeInTheDocument();
  expect(await bar.findByText("Dana Ortiz")).toBeInTheDocument();
  expect(bar.getByText("DO")).toHaveClass("ae-monogram");
  expect(screen.getByText("Before the room")).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "Two promises, because you own the plan.",
  );
  expect(promise(/I’ll go last\./)).toHaveAccessibleName(
    "I’ll go last. I hear everyone else’s pieces before I give mine. When the senior voice goes first, everyone anchors to it.",
  );
  expect(promise(/I won’t rebut\./)).toHaveAccessibleName(
    "I won’t rebut. While others are on the record, I listen. No defending, no “actually…”. One rebuttal shows the room what happens to disagreement.",
  );
  expect(preview().getByText("The Advance Edition")).toBeInTheDocument();
  expect(
    preview().getByText("Usage-based pricing launch fails"),
  ).toBeInTheDocument();
  expect(preview().getByText("Dana Ortiz · owner")).toBeInTheDocument();
  expect(
    preview().getByText("On every phone, before the headline."),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      "People tend to speak up more when they know the owner agreed to hear them out.",
    ),
  ).toBeInTheDocument();
});

test("with neither promise ticked, both are needed and the button is off", async () => {
  renderPledge();
  expect(
    await screen.findByText("Agree to both to continue."),
  ).toBeInTheDocument();
  expect(screen.getByText("Needed")).toHaveClass("ae-chip-needed");
  expect(screen.getByText("A1")).toBeInTheDocument();
  expect(preview().getByText("Hasn’t agreed yet.")).toBeInTheDocument();
  expect(goOn()).toBeDisabled();
});

test("with one ticked, one promise is left and the button stays off", async () => {
  const { user } = renderPledge();
  await user.click(
    await screen.findByRole("checkbox", { name: /I won’t rebut\./ }),
  );
  expect(screen.getByText("One promise left.")).toBeInTheDocument();
  expect(
    screen.queryByText("Agree to both to continue."),
  ).not.toBeInTheDocument();
  expect(preview().getByText("Hasn’t agreed yet.")).toBeInTheDocument();
  expect(goOn()).toBeDisabled();
});

test("with both ticked, the preview says so and the only accent button goes on", async () => {
  const { user, container } = renderPledge();
  await user.click(
    await screen.findByRole("checkbox", { name: /I’ll go last\./ }),
  );
  await user.click(promise(/I won’t rebut\./));
  expect(
    preview().getByText("Has agreed to go last and not to rebut."),
  ).toBeInTheDocument();
  expect(screen.queryByText("Needed")).not.toBeInTheDocument();
  expect(screen.queryByText("One promise left.")).not.toBeInTheDocument();
  expect(goOn()).toBeEnabled();
  expect(container.querySelectorAll(".ae-btn-primary")).toEqual(
    expect.objectContaining({ length: 1, 0: goOn() }),
  );
});

test("going on records the pledge with a CSRF token, then goes home", async () => {
  document.cookie = "csrftoken=abc";
  const { user, calls } = renderPledge({
    "POST /api/pre-mortems/42/pledge/": () =>
      Response.json({ pre_mortem: AGREED }),
  });
  await user.click(
    await screen.findByRole("checkbox", { name: /I’ll go last\./ }),
  );
  await user.click(promise(/I won’t rebut\./));
  await user.click(goOn());
  const post = calls.find((c) => c.method === "POST");
  expect(post).toEqual(
    expect.objectContaining({
      url: "/api/pre-mortems/42/pledge/",
      body: { go_last: true, no_rebuttal: true },
      csrf: "abc",
    }),
  );
  expect(goTo).toHaveBeenCalledWith("/home/");
});

test("a refused pledge shows the API's message and keeps both ticks", async () => {
  const { user } = renderPledge({
    "POST /api/pre-mortems/42/pledge/": () =>
      Response.json({ error: "agree to both promises" }, { status: 400 }),
  });
  await user.click(
    await screen.findByRole("checkbox", { name: /I’ll go last\./ }),
  );
  await user.click(promise(/I won’t rebut\./));
  await user.click(goOn());
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "agree to both promises",
  );
  expect(promise(/I’ll go last\./)).toBeChecked();
  expect(promise(/I won’t rebut\./)).toBeChecked();
  expect(goOn()).toBeEnabled();
  expect(goTo).not.toHaveBeenCalled();
});

test("an already agreed pre-mortem opens with both ticked and the button on", async () => {
  renderPledge({}, AGREED);
  expect(
    await screen.findByRole("checkbox", { name: /I’ll go last\./ }),
  ).toBeChecked();
  expect(promise(/I won’t rebut\./)).toBeChecked();
  expect(promise(/I’ll go last\./)).toBeDisabled();
  expect(promise(/I won’t rebut\./)).toBeDisabled();
  expect(goOn()).toBeEnabled();
  expect(
    preview().getByText("Has agreed to go last and not to rebut."),
  ).toBeInTheDocument();
});

test("signed out, the page goes to sign in", async () => {
  renderPledge({
    "GET /api/auth/me/": () => Response.json({ username: null, name: null }),
    "GET /api/pre-mortems/42/": () =>
      Response.json({ error: "sign in first" }, { status: 401 }),
  });
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("/sign-in/"));
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
});

test("another account's pre-mortem is not found, with a way home", async () => {
  renderPledge({
    "GET /api/pre-mortems/42/": () =>
      Response.json({ error: "not found" }, { status: 404 }),
  });
  expect(await screen.findByText("not found")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /pre-mortem/ })).toHaveAttribute(
    "href",
    "/home/",
  );
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(goTo).not.toHaveBeenCalled();
});
