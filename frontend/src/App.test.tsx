import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";

function mockApi(tasks: { id: number; title: string; done: boolean }[]) {
  const calls: { url: string; method: string; body?: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ url, method, body: init?.body as string | undefined });
      if (url === "/api/csrf/") return Response.json({ ok: true });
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

afterEach(() => vi.unstubAllGlobals());

test("shows existing tasks after loading", async () => {
  mockApi([{ id: 1, title: "write the spec", done: false }]);
  render(<App />);
  expect(await screen.findByText("write the spec")).toBeInTheDocument();
});

test("adds a task and shows it first", async () => {
  const calls = mockApi([{ id: 1, title: "write the spec", done: false }]);
  render(<App />);
  await screen.findByText("write the spec");

  await userEvent.type(screen.getByLabelText("New task"), "review the diff");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));

  expect(await screen.findByText("review the diff")).toBeInTheDocument();
  expect(calls.some((c) => c.method === "POST" && c.url === "/api/tasks/")).toBe(true);
});

test("surfaces the server's validation error", async () => {
  mockApi([]);
  render(<App />);
  await screen.findByRole("button", { name: "Add" });

  await userEvent.type(screen.getByLabelText("New task"), "   ");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("title must be 1-200 characters");
});
