import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";

type Call = { url: string; method: string; body?: string; csrf: string | null };

const PASSWORD = "correct horse battery";

function mockApi(tasks: { id: number; title: string; done: boolean }[], signedIn: string | null) {
  const calls: Call[] = [];
  let username = signedIn;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const csrf = new Headers(init?.headers).get("X-CSRFToken");
      calls.push({ url, method, body: init?.body as string | undefined, csrf });
      if (url === "/api/csrf/") return Response.json({ ok: true });
      if (url === "/api/auth/me/") return Response.json({ username });
      if (url === "/api/auth/sign-in/") {
        const sent = JSON.parse(init?.body as string) as { username: string; password: string };
        if (sent.username !== "editor" || sent.password !== PASSWORD) {
          return Response.json({ error: "Username or password is wrong." }, { status: 401 });
        }
        username = "editor";
        // The server rotates the CSRF token when someone signs in.
        document.cookie = "csrftoken=rotated";
        return Response.json({ username });
      }
      if (url === "/api/auth/sign-out/") {
        username = null;
        return Response.json({ username });
      }
      if (url === "/api/tasks/" && method === "GET") return Response.json({ tasks });
      if (url === "/api/tasks/" && method === "POST") {
        const { title } = JSON.parse(init?.body as string) as { title: string };
        if (!title.trim()) return Response.json({ error: "title must be 1-200 characters" }, { status: 400 });
        return Response.json({ id: 99, title, done: false }, { status: 201 });
      }
      return Response.json({ error: "unexpected" }, { status: 500 });
    }),
  );
  return calls;
}

beforeEach(() => {
  document.cookie = "csrftoken=first";
});

afterEach(() => vi.unstubAllGlobals());

async function signInAs(username: string, password: string) {
  await userEvent.type(await screen.findByLabelText("Username"), username);
  await userEvent.type(screen.getByLabelText("Password"), password);
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

test("signed out, the page shows only the sign-in form", async () => {
  const calls = mockApi([{ id: 1, title: "write the spec", done: false }], null);
  const { container } = render(<App />);

  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  expect(screen.getByText("The Advance Edition")).toBeInTheDocument();
  expect(screen.getByLabelText("Username")).toBeInTheDocument();
  expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
  expect(screen.getAllByRole("button")).toHaveLength(1);
  expect(container.querySelectorAll(".pill-primary")).toHaveLength(1);
  expect(screen.queryByText("write the spec")).not.toBeInTheDocument();
  expect(calls.some((c) => c.url === "/api/tasks/")).toBe(false);
});

test("signing in shows the console with the name and the tasks", async () => {
  mockApi([{ id: 1, title: "write the spec", done: false }], null);
  render(<App />);

  await signInAs("editor", PASSWORD);

  expect(await screen.findByText("Signed in as editor")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  expect(await screen.findByText("write the spec")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();
});

test("wrong details show the error, keep the username and clear the password", async () => {
  mockApi([], null);
  render(<App />);

  await signInAs("editor", "not the password");

  expect(await screen.findByRole("alert")).toHaveTextContent("Username or password is wrong.");
  expect(screen.getByLabelText("Username")).toHaveValue("editor");
  expect(screen.getByLabelText("Password")).toHaveValue("");
  expect(screen.queryByText(/Signed in as/)).not.toBeInTheDocument();
});

test("loading while signed in opens the console directly", async () => {
  mockApi([], "editor");
  render(<App />);

  expect(await screen.findByText("Signed in as editor")).toBeInTheDocument();
  expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
});

test("signing out returns to the sign-in form", async () => {
  const calls = mockApi([], "editor");
  render(<App />);

  await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));

  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  expect(screen.queryByText(/Signed in as/)).not.toBeInTheDocument();
  expect(calls.some((c) => c.url === "/api/auth/sign-out/" && c.method === "POST")).toBe(true);
});

test("a write after signing in sends the rotated CSRF token", async () => {
  const calls = mockApi([], null);
  render(<App />);

  await signInAs("editor", PASSWORD);
  await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
  await screen.findByRole("heading", { name: "Sign in" });

  expect(calls.find((c) => c.url === "/api/auth/sign-in/")?.csrf).toBe("first");
  expect(calls.find((c) => c.url === "/api/auth/sign-out/")?.csrf).toBe("rotated");
});

test("shows existing tasks after loading", async () => {
  mockApi([{ id: 1, title: "write the spec", done: false }], "editor");
  render(<App />);
  expect(await screen.findByText("write the spec")).toBeInTheDocument();
});

test("adds a task and shows it first", async () => {
  const calls = mockApi([{ id: 1, title: "write the spec", done: false }], "editor");
  render(<App />);
  await screen.findByText("write the spec");

  await userEvent.type(screen.getByLabelText("New task"), "review the diff");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));

  expect(await screen.findByText("review the diff")).toBeInTheDocument();
  expect(calls.some((c) => c.method === "POST" && c.url === "/api/tasks/")).toBe(true);
});

test("surfaces the server's validation error", async () => {
  mockApi([], "editor");
  render(<App />);
  await screen.findByRole("button", { name: "Add" });

  await userEvent.type(screen.getByLabelText("New task"), "   ");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("title must be 1-200 characters");
});
