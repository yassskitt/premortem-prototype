import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { stubApi, visit } from "./testApi";

const URL = "/api/invites/tok123/";
const PUBLIC = {
  name: "Usage-based pricing launch",
  owner_first_name: "Dana",
  sign_in: "kitt@example.com",
  state: "invited",
  expires_at: "2026-10-30T17:00:00+00:00",
};
const HIDDEN = {
  pre_mortem_id: null,
  facilitator_name: null,
  decision: null,
  success: null,
  commitment_date: null,
  edition_date: null,
  n: null,
  estimate_minutes: null,
  room: null,
  skeptic: null,
  outsider: null,
  pledged: null,
  holds: null,
};
const FULL = {
  pre_mortem_id: 42,
  facilitator_name: "Kitt Morgan",
  decision: "Move all new and renewing accounts to usage-based pricing on Jan 15, 2027",
  success: "live for all new and renewing accounts, with churn at or below today's levels.",
  commitment_date: "2027-01-15",
  edition_date: "2027-04-01",
  n: 6,
  estimate_minutes: 55,
  room: ["Sam Lee", "Marcus Bell", "Priya Raman", "Ade Obi", "Jo Park"],
  skeptic: "Marcus Bell",
  outsider: "Ade Obi",
  pledged: true,
  holds: [],
};
const SIGNED_OUT = { ...PUBLIC, ...HIDDEN };
const AS_KITT = { ...PUBLIC, ...FULL };
const nobody = { username: null, name: null, facilitator: false };
const kitt = { username: "kitt@example.com", name: "Kitt Morgan", facilitator: false };

function renderInvite(routes: Parameters<typeof stubApi>[0]) {
  visit("/invites/tok123/");
  const calls = stubApi({ "GET /api/csrf/": () => Response.json({ ok: true }), ...routes });
  return { ...render(<App />), user: userEvent.setup(), calls };
}

const title = () => screen.findByRole("heading", { level: 1 });
const answer = () => within(screen.getByRole("heading", { name: "Sign in to accept" }).parentElement as HTMLElement);

test("signed out, the link shows who asks, the plan and the job, and a form to sign in", async () => {
  renderInvite({ [`GET ${URL}`]: () => Response.json(SIGNED_OUT), "GET /api/auth/me/": () => Response.json(nobody) });
  expect(await title()).toHaveTextContent("Dana asked you to facilitate a pre-mortem.");
  expect(screen.getByText("· Facilitator invite")).toBeInTheDocument();
  expect(screen.getByText("For kitt@example.com · expires Oct 30")).toBeInTheDocument();
  expect(screen.getByText("Usage-based pricing launch")).toBeInTheDocument();
  expect(screen.queryByText("The Advance Edition · the story")).not.toBeInTheDocument();
  expect(screen.queryByText("The room")).not.toBeInTheDocument();

  const job = within(screen.getByRole("region", { name: "Your job" }));
  expect(job.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "Pick the date with Dana",
    "Keep time through each phase",
    "Hold the rules when it gets uncomfortable",
    "Put the pieces together",
    "Make sure each top risk gets an owner",
    "Write reasons or take a turn",
    "Vote or rate confidence",
    "See anyone’s private answers",
    "Count in any result",
  ]);

  expect(answer().getByText("You'll only see pre-mortems you're invited to.")).toBeInTheDocument();
  expect(answer().getByLabelText("Sign-in")).toHaveValue("kitt@example.com");
  expect(answer().getByText("Set by Dana's invite. We never send email.")).toBeInTheDocument();
  expect(answer().getByLabelText("Password")).toHaveValue("");
  expect(answer().getByRole("button", { name: /Sign in and accept/ })).toBeInTheDocument();
  expect(answer().getByText("No account yet? Ask whoever runs Pre-Mortem to add one for this sign-in.")).toBeInTheDocument();
  expect(answer().getByRole("button", { name: "Decline" }).parentElement).toHaveTextContent("Can't do it? Decline; Dana sees it on their home.");
});

test("the invited account sees the story, the room and the holds", async () => {
  renderInvite({ [`GET ${URL}`]: () => Response.json(AS_KITT), "GET /api/auth/me/": () => Response.json(kitt) });
  await title();
  expect(screen.getByText("For Kitt · expires Oct 30")).toBeInTheDocument();
  const brief = within(screen.getByRole("figure", { name: /The Advance Edition · the story/ }));
  expect(brief.getByText("Thursday, April 1, 2027")).toBeInTheDocument();
  expect(brief.getByText("Usage-based pricing launch fails")).toBeInTheDocument();
  expect(brief.getByText("Move all new and renewing accounts to usage-based pricing on Jan 15, 2027.")).toBeInTheDocument();
  expect(brief.getByText("Success:").parentElement).toHaveTextContent(`Success: ${FULL.success}`);
  expect(brief.getByText("Commitment").nextSibling).toHaveTextContent("Jan 15, 2027");
  expect(brief.getByText("Edition date").nextSibling).toHaveTextContent("Apr 1, 2027");
  expect(brief.getByText("The room").nextSibling).toHaveTextContent("6 people · ~55 min");
  expect(brief.getByText("Dana · owner")).toBeInTheDocument();
  expect(brief.getByText("Marcus · skeptic")).toBeInTheDocument();
  expect(brief.getByText("Ade · outsider")).toBeInTheDocument();
  expect(brief.getByText("Sam · Priya · Jo")).toBeInTheDocument();
  expect(brief.getByText("No acknowledged holds. Dana has agreed to go last and not rebut.")).toBeInTheDocument();
  expect(answer().getByRole("button", { name: /^Accept/ })).toBeInTheDocument();
  expect(answer().queryByLabelText("Password")).not.toBeInTheDocument();
});

test("the holds line lists each kept hold, and leaves out the pledge until it is agreed", async () => {
  const invite = { ...AS_KITT, pledged: false, outsider: null, holds: [{ id: "R4", reason: "Nobody outside knows billing" }] };
  renderInvite({ [`GET ${URL}`]: () => Response.json(invite), "GET /api/auth/me/": () => Response.json(kitt) });
  await title();
  expect(screen.getByText("Acknowledged holds: R4 No outsider. Nobody outside knows billing.")).toBeInTheDocument();
  expect(screen.getByText("Sam · Priya · Ade · Jo")).toBeInTheDocument();
});

test("another account is told who the invite is for and can sign out", async () => {
  const { user, calls } = renderInvite({
    [`GET ${URL}`]: () => Response.json(SIGNED_OUT),
    "GET /api/auth/me/": () => Response.json({ ...kitt, username: "jo@example.com" }),
    "POST /api/auth/sign-out/": () => Response.json({ username: null }),
  });
  await title();
  expect(answer().getByText(/This invite is for kitt@example.com\./)).toBeInTheDocument();
  expect(answer().queryByLabelText("Password")).not.toBeInTheDocument();
  await user.click(answer().getByRole("button", { name: "Sign out" }));
  expect(await answer().findByLabelText("Password")).toBeInTheDocument();
  expect(calls.map((c) => `${c.method} ${c.url}`)).toContain("POST /api/auth/sign-out/");
});

test("a wrong password says so and clears the password", async () => {
  const { user, calls } = renderInvite({
    [`GET ${URL}`]: () => Response.json(SIGNED_OUT),
    "GET /api/auth/me/": () => Response.json(nobody),
    "POST /api/auth/sign-in/": () => Response.json({ error: "Username or password is wrong." }, { status: 401 }),
  });
  await title();
  await user.type(answer().getByLabelText("Password"), "wrong");
  await user.click(answer().getByRole("button", { name: /Sign in and accept/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is wrong.");
  expect(answer().getByLabelText("Password")).toHaveValue("");
  expect(calls.some((c) => c.url.endsWith("/accept/"))).toBe(false);
});

test("signing in sends the sign-in as typed, then accepts", async () => {
  const { user, calls } = renderInvite({
    [`GET ${URL}`]: () => Response.json(SIGNED_OUT),
    "GET /api/auth/me/": () => Response.json(nobody),
    "POST /api/auth/sign-in/": () => Response.json({ username: "Kitt" }),
    [`POST ${URL}accept/`]: () => Response.json({ ...AS_KITT, state: "accepted" }),
  });
  await title();
  const field = answer().getByLabelText("Sign-in");
  await user.clear(field);
  await user.type(field, " Kitt ");
  await user.type(answer().getByLabelText("Password"), "secret");
  await user.click(answer().getByRole("button", { name: /Sign in and accept/ }));
  expect(await screen.findByText("✓ Accepted. Dana can see it on their home.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Start the practice run/ })).toHaveAttribute("href", "/facilitating/42/practice/");
  const signIn = calls.find((c) => c.url === "/api/auth/sign-in/");
  expect(signIn?.body).toEqual({ username: " Kitt ", password: "secret" });
  expect(calls.find((c) => c.url === `${URL}accept/`)?.csrf).not.toBeNull();
  expect(screen.getByText("Usage-based pricing launch fails")).toBeInTheDocument();
});

test("signing in as an account the invite isn't for shows the refusal", async () => {
  let me: { username: string | null; name: string | null; facilitator: boolean } = nobody;
  const { user } = renderInvite({
    [`GET ${URL}`]: () => Response.json(SIGNED_OUT),
    "GET /api/auth/me/": () => Response.json(me),
    "POST /api/auth/sign-in/": () => {
      me = { ...kitt, username: "jo@example.com" };
      return Response.json({ username: "jo@example.com" });
    },
    [`POST ${URL}accept/`]: () => Response.json({ error: "This invite is for another account." }, { status: 403 }),
  });
  await title();
  await user.type(answer().getByLabelText("Password"), "secret");
  await user.click(answer().getByRole("button", { name: /Sign in and accept/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent("This invite is for another account.");
  expect(answer().getByText(/This invite is for kitt@example.com\./)).toBeInTheDocument();
});

test("the invited account, signed in, accepts with one click", async () => {
  const { user } = renderInvite({
    [`GET ${URL}`]: () => Response.json(AS_KITT),
    "GET /api/auth/me/": () => Response.json(kitt),
    [`POST ${URL}accept/`]: () => Response.json({ ...AS_KITT, state: "accepted" }),
  });
  await title();
  await user.click(answer().getByRole("button", { name: /^Accept/ }));
  expect(await screen.findByText("✓ Accepted. Dana can see it on their home.")).toBeInTheDocument();
});

test("declining says the owner sees it", async () => {
  const { user, calls } = renderInvite({
    [`GET ${URL}`]: () => Response.json(SIGNED_OUT),
    "GET /api/auth/me/": () => Response.json(nobody),
    [`POST ${URL}decline/`]: () => Response.json({ ...SIGNED_OUT, state: "declined" }),
  });
  await title();
  await user.click(answer().getByRole("button", { name: "Decline" }));
  expect(await screen.findByText("Declined. Dana sees it on their home.")).toBeInTheDocument();
  expect(answer().queryByLabelText("Password")).not.toBeInTheDocument();
  expect(calls.find((c) => c.url === `${URL}decline/`)?.csrf).not.toBeNull();
});

test("an accepted invite opened again says so", async () => {
  renderInvite({ [`GET ${URL}`]: () => Response.json({ ...AS_KITT, state: "accepted" }), "GET /api/auth/me/": () => Response.json(kitt) });
  expect(await screen.findByText("✓ Accepted. Dana can see it on their home.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Decline" })).not.toBeInTheDocument();
});

test("an expired or replaced invite shows the error", async () => {
  renderInvite({
    [`GET ${URL}`]: () => Response.json({ error: "This invite has expired or was replaced." }, { status: 404 }),
    "GET /api/auth/me/": () => Response.json(nobody),
  });
  expect(await screen.findByRole("alert")).toHaveTextContent("This invite has expired or was replaced.");
  expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
});
