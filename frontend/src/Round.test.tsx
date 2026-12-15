import { fireEvent, render, screen, within } from "@testing-library/react";

import { PressDayConsole } from "./Console";
import { PERSON, blocked, consoleApi, consoleServer, phase, consoleRound, shown, useFakePolling, wait } from "./testApi";

test("until an owner is marked the console shows a Needed and can't leave 04", async () => {
  useFakePolling();
  const { calls } = consoleApi(
    {
      phase: phase("04"),
      seconds_left: 0,
      contributors: [{ id: 1, name: "Ana", owner: false, ...PERSON }],
      advance: blocked("Mark the owner first"),
    },
    {
      "POST /api/press-days/7/owner/": () => ({
        contributors: [{ id: 1, name: "Ana", owner: true, ...PERSON }],
        advance: { allowed: true, blocked_by: [] },
      }),
    },
  );
  render(<PressDayConsole id={7} />);
  await wait(0);

  expect(await shown(() => screen.getByText("Needed"))).toHaveClass(
    "ae-chip-needed",
  );
  expect(
    await shown(() => screen.getByText(/Mark the owner$/)),
  ).toBeInTheDocument();
  expect(
    await shown(() =>
      screen.getByRole("button", { name: "Go on the record" }),
    ),
  ).toBeDisabled();

  fireEvent.click(
    await shown(() =>
      screen.getByRole("button", { name: "Mark Ana as the owner" }),
    ),
  );
  await wait(0);
  expect(calls.find((c) => c.url === "/api/press-days/7/owner/")?.body).toEqual(
    { contributor: 1 },
  );
  expect(
    await shown(() =>
      screen.getByRole("button", { name: "Go on the record" }),
    ),
  ).toBeEnabled();
  expect(screen.queryByText("Needed")).not.toBeInTheDocument();
  expect(await shown(() => screen.getByText("· Owner"))).toBeInTheDocument();
});

test("from 05 the owner can't be changed from the console", async () => {
  useFakePolling();
  const contributors = [
    { id: 1, name: "Ana", owner: true, ...PERSON },
    { id: 2, name: "Ben", owner: false, ...PERSON },
  ];
  consoleApi({ phase: phase("05"), round: consoleRound([]), contributors });
  render(<PressDayConsole id={7} />);
  await wait(0);

  await shown(() => screen.getByRole("region", { name: "Speaking: Ben" }));
  expect(
    screen.queryByRole("button", { name: /as the owner/ }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Needed")).not.toBeInTheDocument();
});

test("a phase over its budget is an L3 Note that can't move on while the round runs", async () => {
  useFakePolling();
  consoleApi({
    phase: phase("05"),
    round: consoleRound([]),
    over_time: { phase: phase("05"), minutes: 2, correction_minutes: null },
    advance: blocked("The sharing round isn't over"),
  });
  render(<PressDayConsole id={7} />);
  await wait(0);

  const banner = await shown(() =>
    screen.getByRole("region", { name: "Live checks" }),
  );
  expect(within(banner).getByText("Note")).toHaveClass("ae-chip-note");
  expect(within(banner).getByText("L3")).toBeInTheDocument();
  expect(
    within(banner).getByText("On the record is 2 minutes over"),
  ).toBeInTheDocument();
  expect(
    within(banner).getByText("The sharing round isn't over"),
  ).toBeInTheDocument();
  expect(within(banner).queryByRole("button", { name: "Move on" })).not.toBeInTheDocument();
});

test("in 03, where the server allows moving on, L3 still has no Move on", async () => {
  useFakePolling();
  consoleApi({
    phase: phase("03"),
    contributors: [{ id: 1, name: "Ana", owner: true, ...PERSON }],
    over_time: { phase: phase("03"), minutes: 1, correction_minutes: null },
  });
  render(<PressDayConsole id={7} />);
  await wait(0);

  const banner = await shown(() =>
    screen.getByRole("region", { name: "Live checks" }),
  );
  expect(within(banner).getByText("L3")).toBeInTheDocument();
  expect(within(banner).queryByRole("button")).not.toBeInTheDocument();
});

test("once the round is over, L3's Move on advances as Advance does", async () => {
  useFakePolling();
  const { calls } = consoleApi(
    {
      phase: phase("05"),
      round: consoleRound([], { speaker: null, over: true }),
      over_time: { phase: phase("05"), minutes: 1, correction_minutes: null },
    },
    {
      "POST /api/press-days/7/advance/": () => ({
        phase: phase("06b"),
        over_time: null,
      }),
    },
  );
  render(<PressDayConsole id={7} />);
  await wait(0);

  const banner = await shown(() =>
    screen.getByRole("region", { name: "Live checks" }),
  );
  expect(
    within(banner).getByText("On the record is 1 minute over"),
  ).toBeInTheDocument();
  const moveOn = within(banner).getByRole("button", { name: "Move on" });
  expect(moveOn).toHaveClass("ae-btn-solid");
  fireEvent.click(moveOn);
  await wait(0);

  expect(
    calls.find((c) => c.url === "/api/press-days/7/advance/")?.body,
  ).toEqual({ phase: "05" });
});

test("while the round is on, L3's Close round ends it after this pass", async () => {
  useFakePolling();
  const { calls } = consoleApi(
    {
      phase: phase("05"),
      round: consoleRound([]),
      over_time: { phase: phase("05"), minutes: 2, correction_minutes: null },
      advance: blocked("The sharing round isn't over"),
    },
    { "POST /api/press-days/7/round/close/": () => ({ round: consoleRound([], { last_pass: true }) }) },
  );
  render(<PressDayConsole id={7} />);
  await wait(0);

  const banner = await shown(() => screen.getByRole("region", { name: "Live checks" }));
  fireEvent.click(within(banner).getByRole("button", { name: "Close round" }));
  await wait(0);

  expect(calls.filter((c) => c.url === "/api/press-days/7/round/close/").map((c) => c.method)).toEqual(["POST"]);
  const after = screen.getByRole("region", { name: "Live checks" });
  expect(within(after).getByText(/Round closes after this pass\./)).toBeInTheDocument();
  expect(within(after).queryByRole("button", { name: "Close round" })).not.toBeInTheDocument();
});

test("before 08, L3 says how much of the correction is left; from 08, it doesn't", async () => {
  useFakePolling();
  const line = "The correction has 9 of 15 minutes left if you close now.";
  const { server } = consoleServer({
    phase: phase("03"),
    contributors: [{ id: 1, name: "Ana", owner: true, ...PERSON }],
    over_time: { phase: phase("03"), minutes: 6, correction_minutes: { left: 9, of: 15 } },
  });
  render(<PressDayConsole id={7} />);
  const banner = await shown(() => screen.getByRole("region", { name: "Live checks" }));
  expect(within(banner).getByText(line)).toBeInTheDocument();

  server.state = { ...server.state, phase: phase("08"), over_time: { phase: phase("08"), minutes: 1, correction_minutes: null } };
  await wait(1000);
  expect(screen.getByText("The correction is 1 minute over")).toBeInTheDocument();
  expect(screen.queryByText(/minutes left if you close now/)).not.toBeInTheDocument();
});
