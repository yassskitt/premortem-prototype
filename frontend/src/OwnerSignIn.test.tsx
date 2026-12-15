import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { goTo } from "./navigate";
import { stubApi, visit } from "./testApi";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));

const NOBODY = { username: null, name: null };
const ONE_PRE_MORTEM = { pre_mortems: [{ id: 42 }] };

beforeEach(() => {
  vi.mocked(goTo).mockClear();
});

type Routes = Parameters<typeof stubApi>[0];

function renderSignIn(routes: Routes = {}) {
  visit("/sign-in/");
  const calls = stubApi({
    "GET /api/auth/me/": () => Response.json(NOBODY),
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "POST /api/auth/sign-in/": () => Response.json({ username: "dana@example.com" }),
    "GET /api/pre-mortems/": () => Response.json(ONE_PRE_MORTEM),
    "GET /api/facilitating/": () => Response.json({ pre_mortems: [] }),
    ...routes,
  });
  return { ...render(<App />), user: userEvent.setup(), calls };
}

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

async function signIn(user: ReturnType<typeof userEvent.setup>, email: string, password = "correct horse") {
  await user.type(await screen.findByLabelText("Work email"), email);
  await user.type(field("Password"), password);
  await user.click(screen.getByRole("button", { name: /Sign in/ }));
}

// The page

test("/sign-in/ shows the sign-in page, not the pitch", async () => {
  renderSignIn();
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Welcome back.");
  expect(screen.queryByText("The plan failed.")).not.toBeInTheDocument();
});

test("the page's copy, fields and link", async () => {
  const { container } = renderSignIn();
  await screen.findByRole("heading", { level: 1 });
  expect(screen.getByText("The Advance Edition")).toBeInTheDocument();
  expect(
    screen.getByText("For owners and facilitators. Contributing to a session? Use your facilitator's code."),
  ).toBeInTheDocument();
  const email = field("Work email");
  expect(email).toHaveAttribute("type", "text");
  expect(email).toHaveAttribute("inputmode", "email");
  expect(email).toHaveAttribute("autocomplete", "username");
  const password = field("Password");
  expect(password).toHaveAttribute("type", "password");
  expect(password).toHaveAttribute("autocomplete", "current-password");
  expect(screen.getByRole("link", { name: "Test a decision first" })).toHaveAttribute("href", "/story/");
  expect(container.querySelector(".signin-new")).toHaveTextContent(
    "New here? Test a decision first. You'll create an account after.",
  );
  const accent = [...container.querySelectorAll(".ae-btn-primary")].map((el) => el.textContent);
  expect(accent).toEqual(["Sign in→"]);
});

test("none of the passkey copy is on the page", async () => {
  const { container } = renderSignIn();
  await screen.findByRole("heading", { level: 1 });
  for (const gone of [
    "Sign in with passkey",
    "Lost your device? Use a recovery code",
    "Recovery code",
    "XXXX-XXXX",
    "Each code works once",
    "Back to passkey",
    "passkey",
  ]) {
    expect(container.textContent).not.toContain(gone);
    expect(container.innerHTML).not.toContain(gone);
  }
});

// Signing in

test("primes CSRF, then signs in with the email trimmed and lowercased", async () => {
  const { user, calls } = renderSignIn();
  await signIn(user, "  Dana@Example.COM ");
  await waitFor(() => expect(goTo).toHaveBeenCalled());
  const order = calls.map((c) => `${c.method} ${c.url}`);
  expect(order.indexOf("GET /api/csrf/")).toBeGreaterThanOrEqual(0);
  expect(order.indexOf("GET /api/csrf/")).toBeLessThan(order.indexOf("POST /api/auth/sign-in/"));
  const post = calls.find((c) => c.method === "POST");
  expect(post?.body).toEqual({ username: "dana@example.com", password: "correct horse" });
});

test("a username without @ is sent as typed, only trimmed", async () => {
  const { user, calls } = renderSignIn();
  await signIn(user, " FacilitatorAnn ");
  await waitFor(() => expect(goTo).toHaveBeenCalled());
  expect(calls.find((c) => c.method === "POST")?.body).toEqual({
    username: "FacilitatorAnn",
    password: "correct horse",
  });
});

test("the button is disabled while the request runs", async () => {
  let answer: (r: Response) => void = () => {};
  const { user } = renderSignIn({
    "POST /api/auth/sign-in/": () => new Promise<Response>((resolve) => (answer = resolve)),
  });
  await signIn(user, "dana@example.com");
  await waitFor(() => expect(screen.getByRole("button", { name: /Sign in/ })).toBeDisabled());
  answer(Response.json({ error: "Username or password is wrong." }, { status: 401 }));
  await waitFor(() => expect(screen.getByRole("button", { name: /Sign in/ })).toBeEnabled());
});

test.each([
  [401, "Username or password is wrong."],
  [400, "username must be 1-150 characters"],
])("a %i says the email or password is wrong, keeps the email and clears the password", async (status, error) => {
  const { user } = renderSignIn({
    "POST /api/auth/sign-in/": () => Response.json({ error }, { status }),
  });
  await signIn(user, "dana@example.com");
  expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is wrong.");
  expect(field("Work email").value).toBe("dana@example.com");
  expect(field("Password").value).toBe("");
  expect(goTo).not.toHaveBeenCalled();
});

// Where it leads

test("an account with pre-mortems goes home", async () => {
  const { user } = renderSignIn();
  await signIn(user, "dana@example.com");
  await waitFor(() => expect(goTo).toHaveBeenCalledWith("/home/"));
});

test("an account without pre-mortems goes to the console", async () => {
  const { user } = renderSignIn({ "GET /api/pre-mortems/": () => Response.json({ pre_mortems: [] }) });
  await signIn(user, "ann");
  await waitFor(() => expect(goTo).toHaveBeenCalledWith("/console/"));
});

test("an account without pre-mortems that facilitates one goes to the sessions it facilitates", async () => {
  const { user } = renderSignIn({
    "GET /api/pre-mortems/": () => Response.json({ pre_mortems: [] }),
    "GET /api/facilitating/": () => Response.json({ pre_mortems: [{ id: 42 }] }),
  });
  await signIn(user, "kitt@example.com");
  await waitFor(() => expect(goTo).toHaveBeenCalledWith("/facilitating/"));
});

test("an account with pre-mortems goes home even when it also facilitates", async () => {
  const { user } = renderSignIn({ "GET /api/facilitating/": () => Response.json({ pre_mortems: [{ id: 42 }] }) });
  await signIn(user, "dana@example.com");
  await waitFor(() => expect(goTo).toHaveBeenCalledWith("/home/"));
  expect(goTo).not.toHaveBeenCalledWith("/facilitating/");
});

test("a failed list after signing in shows the error and stays", async () => {
  const { user } = renderSignIn({
    "GET /api/pre-mortems/": () => Response.json({ error: "server down" }, { status: 500 }),
  });
  await signIn(user, "dana@example.com");
  expect(await screen.findByRole("alert")).toHaveTextContent("server down");
  expect(goTo).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: /Sign in/ })).toBeEnabled();
});

test("already signed in, a failed list shows the error without the form", async () => {
  renderSignIn({
    "GET /api/auth/me/": () => Response.json({ username: "dana@example.com", name: "Dana" }),
    "GET /api/pre-mortems/": () => Response.json({ error: "server down" }, { status: 500 }),
  });
  expect(await screen.findByRole("alert")).toHaveTextContent("server down");
  expect(screen.queryByLabelText("Work email")).not.toBeInTheDocument();
  expect(goTo).not.toHaveBeenCalled();
});

test.each([
  ["with pre-mortems", ONE_PRE_MORTEM, "/home/"],
  ["without pre-mortems", { pre_mortems: [] }, "/console/"],
])("already signed in %s goes straight on", async (_, list, to) => {
  const { calls } = renderSignIn({
    "GET /api/auth/me/": () => Response.json({ username: "dana@example.com", name: "Dana" }),
    "GET /api/pre-mortems/": () => Response.json(list),
  });
  await waitFor(() => expect(goTo).toHaveBeenCalledWith(to));
  expect(screen.queryByLabelText("Work email")).not.toBeInTheDocument();
  expect(calls.some((c) => c.method === "POST")).toBe(false);
});
