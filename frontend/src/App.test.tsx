import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { consoleData, stubApi, visit } from "./testApi";

const PASSWORD = "correct horse battery";

/** A facilitator API: `signedIn` is who /api/auth/me/ reports at first. */
function facilitatorApi(signedIn: string | null) {
  let username = signedIn;
  return stubApi({
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/auth/me/": () => Response.json({ username }),
    "POST /api/auth/sign-in/": (body) => {
      const sent = body as { username: string; password: string };
      if (sent.username !== "editor" || sent.password !== PASSWORD) {
        return Response.json({ error: "Username or password is wrong." }, { status: 401 });
      }
      username = "editor";
      // The server rotates the CSRF token when someone signs in.
      document.cookie = "csrftoken=rotated";
      return Response.json({ username });
    },
    "POST /api/auth/sign-out/": () => {
      username = null;
      return Response.json({ username });
    },
    "GET /api/press-days/": () =>
      Response.json({
        press_days: [{ id: 7, decision_name: "Launch in April", edition_date: "2027-04-01", phase: consoleData().phase }],
      }),
    "POST /api/press-days/": () => Response.json(consoleData({ id: 8 }), { status: 201 }),
    "GET /api/press-days/7/": () => Response.json(consoleData()),
    "GET /api/press-days/8/": () => Response.json(consoleData({ id: 8 })),
  });
}

beforeEach(() => {
  document.title = "Premortem Panel";
  document.cookie = "csrftoken=first";
  visit("/console/");
});

afterEach(() => vi.unstubAllGlobals());

async function signInAs(username: string, password: string) {
  await userEvent.type(await screen.findByLabelText("Username"), username);
  await userEvent.type(screen.getByLabelText("Password"), password);
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

test("signed out, the page shows only the sign-in form", async () => {
  const calls = facilitatorApi(null);
  const { container } = render(<App />);

  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  expect(screen.getByText("The Advance Edition")).toBeInTheDocument();
  expect(screen.getByLabelText("Username")).toBeInTheDocument();
  expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
  expect(screen.getAllByRole("button")).toHaveLength(1);
  expect(container.querySelectorAll(".ae-btn-primary")).toHaveLength(1);
  expect(calls.some((c) => c.url.startsWith("/api/press-days/"))).toBe(false);
});

test("signing in shows the console with the name and your press days", async () => {
  facilitatorApi(null);
  render(<App />);

  await signInAs("editor", PASSWORD);

  expect(await screen.findByText("Signed in as editor")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  expect(await screen.findByText("Launch in April")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();
});

test("wrong details show the error, keep the username and clear the password", async () => {
  facilitatorApi(null);
  render(<App />);

  await signInAs("editor", "not the password");

  expect(await screen.findByRole("alert")).toHaveTextContent("Username or password is wrong.");
  expect(screen.getByLabelText("Username")).toHaveValue("editor");
  expect(screen.getByLabelText("Password")).toHaveValue("");
  expect(screen.queryByText(/Signed in as/)).not.toBeInTheDocument();
});

test("loading while signed in opens the console directly", async () => {
  facilitatorApi("editor");
  render(<App />);

  expect(await screen.findByText("Signed in as editor")).toBeInTheDocument();
  expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
});

test("signing out returns to the sign-in form", async () => {
  const calls = facilitatorApi("editor");
  render(<App />);

  await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));

  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  expect(screen.queryByText(/Signed in as/)).not.toBeInTheDocument();
  expect(calls.some((c) => c.url === "/api/auth/sign-out/" && c.method === "POST")).toBe(true);
});

test("a write after signing in sends the rotated CSRF token", async () => {
  const calls = facilitatorApi(null);
  render(<App />);

  await signInAs("editor", PASSWORD);
  await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
  await screen.findByRole("heading", { name: "Sign in" });

  expect(calls.find((c) => c.url === "/api/auth/sign-in/")?.csrf).toBe("first");
  expect(calls.find((c) => c.url === "/api/auth/sign-out/")?.csrf).toBe("rotated");
});

test("creating a press day opens its console at its own address", async () => {
  const calls = facilitatorApi("editor");
  render(<App />);

  await userEvent.type(await screen.findByLabelText("The decision's name"), "Launch in April");
  await userEvent.type(screen.getByLabelText("Edition date"), "2027-04-01");
  await userEvent.type(screen.getByLabelText("The story"), "We ship on the first.");
  await userEvent.click(screen.getByRole("button", { name: "Create press day" }));

  expect(await screen.findByText("ABC234")).toBeInTheDocument();
  expect(window.location.pathname).toBe("/press-days/8/");
  expect(calls.find((c) => c.method === "POST" && c.url === "/api/press-days/")?.body).toEqual({
    decision_name: "Launch in April",
    edition_date: "2027-04-01",
    story: "We ship on the first.",
    success: "",
  });
});

test("loading a press day's address opens its console", async () => {
  facilitatorApi("editor");
  visit("/press-days/7/");
  render(<App />);

  expect(await screen.findByText("ABC234")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "All press days" }));
  expect(window.location.pathname).toBe("/console/");
  expect(await screen.findByRole("heading", { name: "Set the story" })).toBeInTheDocument();
});

test("the phone and the screen have their own addresses and need no sign-in", async () => {
  const calls = stubApi({
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/phone/": () => Response.json({ error: "not joined" }, { status: 404 }),
    "GET /api/screen/tok/": () => Response.json({ error: "No press day here." }, { status: 404 }),
  });
  visit("/join/");
  const phone = render(<App />);
  expect(await screen.findByRole("heading", { name: "Join the press day" })).toBeInTheDocument();
  phone.unmount();

  visit("/screen/tok/");
  render(<App />);
  expect(await screen.findByText("There's no press day here.")).toBeInTheDocument();
  expect(calls.some((c) => c.url.startsWith("/api/auth/"))).toBe(false);
});

// The tab title

test("the sign-in form and the press-day list keep the tab's own title", async () => {
  facilitatorApi(null);
  render(<App />);
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  expect(document.title).toBe("Premortem Panel");

  await signInAs("editor", PASSWORD);

  expect(await screen.findByText("Launch in April")).toBeInTheDocument();
  expect(document.title).toBe("Premortem Panel");
});

test("going back to all press days gives the tab its own title back", async () => {
  facilitatorApi("editor");
  visit("/press-days/7/");
  render(<App />);
  await waitFor(() => expect(document.title).toBe("Console · Before we start · Launch in April"));

  await userEvent.click(screen.getByRole("button", { name: "All press days" }));

  expect(await screen.findByRole("heading", { name: "Set the story" })).toBeInTheDocument();
  expect(document.title).toBe("Premortem Panel");
});

test("signing out from an open press day gives the tab its own title back", async () => {
  facilitatorApi("editor");
  visit("/press-days/7/");
  render(<App />);
  await waitFor(() => expect(document.title).toBe("Console · Before we start · Launch in April"));

  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  expect(document.title).toBe("Premortem Panel");
});
