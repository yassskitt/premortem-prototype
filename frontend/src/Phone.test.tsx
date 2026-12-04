import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { PhoneState } from "./api";
import { Phone } from "./Phone";
import { phase, stubApi, useFakePolling, visit, wait } from "./testApi";

const JOINED: Extract<PhoneState, { removed: false }> = {
  removed: false,
  join_code: "ABC234",
  name: "Ana",
  decision_name: "Launch in April",
  story: "We ship on the first.",
  phase: phase("02"),
};

/** A server where this browser has joined as `state`, or not at all when it is null. */
function phoneApi(state: PhoneState | null) {
  const server = { state };
  const calls = stubApi({
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/phone/": () =>
      server.state ? Response.json(server.state) : Response.json({ error: "not joined" }, { status: 404 }),
    "POST /api/join/": (body) => {
      const { code, name } = body as { code: string; name: string };
      if (!["ABC234", "XYZ789"].includes(code)) {
        return Response.json({ error: "No press day has that code." }, { status: 404 });
      }
      server.state = { ...JOINED, join_code: code, name };
      return Response.json(server.state, { status: 201 });
    },
  });
  return { server, calls };
}

beforeEach(() => visit("/join/"));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("a new phone joins with the code from its link and sees the story", async () => {
  const { calls } = phoneApi(null);
  visit("/join/?code=ABC234");
  render(<Phone />);

  expect(await screen.findByLabelText("Join code")).toHaveValue("ABC234");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
  expect(screen.getByText("We ship on the first.")).toBeInTheDocument();
  expect(screen.getByText("Waiting for the facilitator.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Join a different press day" })).toBeInTheDocument();
  expect(calls.find((c) => c.url === "/api/join/")?.body).toEqual({ code: "ABC234", name: "Ana" });
});

test("a refused join shows why and keeps the form", async () => {
  phoneApi(null);
  render(<Phone />);

  await userEvent.type(await screen.findByLabelText("Join code"), "ZZZZZZ");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("No press day has that code.");
  expect(screen.getByLabelText("Your name")).toHaveValue("Ana");
});

test("a phone that has joined comes back to its place, with no join form", async () => {
  phoneApi({ ...JOINED, phase: phase("04") });
  visit("/join/?code=abc234");
  render(<Phone />);

  expect(await screen.findByRole("heading", { name: "Off the record" })).toBeInTheDocument();
  expect(screen.getByText("Phase 04")).toBeInTheDocument();
  expect(screen.getByText("Joined as Ana")).toBeInTheDocument();
  expect(screen.queryByLabelText("Your name")).not.toBeInTheDocument();
});

test("a removed phone says so, and can join another press day", async () => {
  phoneApi({ removed: true });
  render(<Phone />);

  expect(await screen.findByText("The facilitator removed you from this press day.")).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Join code"), "XYZ789");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
  expect(screen.queryByText("The facilitator removed you from this press day.")).not.toBeInTheDocument();
});

test("a press day joined after a removal shows at once, not after the next poll", async () => {
  useFakePolling();
  phoneApi({ removed: true });
  render(<Phone />);
  await wait(0);

  fireEvent.change(screen.getByLabelText("Join code"), { target: { value: "XYZ789" } });
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ana" } });
  fireEvent.click(screen.getByRole("button", { name: "Join" }));
  await wait(0);

  expect(screen.getByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
});

test("a phone with a place in one press day can join another without a link", async () => {
  phoneApi({ ...JOINED, phase: phase("10") });
  render(<Phone />);

  await userEvent.click(await screen.findByRole("button", { name: "Join a different press day" }));
  await userEvent.type(screen.getByLabelText("Join code"), "XYZ789");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
});

test("a phone with a place in one press day can follow a link to another", async () => {
  phoneApi(JOINED);
  visit("/join/?code=XYZ789");
  render(<Phone />);

  expect(await screen.findByLabelText("Join code")).toHaveValue("XYZ789");
  await userEvent.type(screen.getByLabelText("Your name"), "Ana");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(await screen.findByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();
});

test("the phone follows an advance within a second", async () => {
  useFakePolling();
  const { server } = phoneApi(JOINED);
  render(<Phone />);
  await wait(0);
  expect(screen.getByRole("heading", { name: "You're in, Ana" })).toBeInTheDocument();

  server.state = { ...JOINED, phase: phase("03") };
  await wait(1000);

  expect(screen.getByRole("heading", { name: "The headline" })).toBeInTheDocument();
});

test("the phone learns it was removed within a second", async () => {
  useFakePolling();
  const { server } = phoneApi(JOINED);
  render(<Phone />);
  await wait(0);

  server.state = { removed: true };
  await wait(1000);

  expect(screen.getByText("The facilitator removed you from this press day.")).toBeInTheDocument();
});
