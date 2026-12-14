import { render, screen, within } from "@testing-library/react";

import { Phone } from "../../Phone";
import { JOINED_PHONE, joinPhoneApi, phase, STANDBY, visit } from "../../testApi";

beforeEach(() => {
  visit("/join/");
  document.title = "Premortem Panel";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("in 03 the phone shows the date, the headline, the standby card and what makes a useful piece", async () => {
  joinPhoneApi({ ...JOINED_PHONE, phase: phase("03") });
  render(<Phone />);

  const headline = await screen.findByRole("heading", { name: "Launch in April fails" });
  expect(headline).toHaveClass("ae-headline-text");
  const main = screen.getByRole("main");
  const lines = Array.from(main.querySelectorAll("p, h1, li")).map((e) => e.textContent);
  expect(lines.slice(0, 11)).toEqual([
    "Thursday, April 1, 2027",
    "03 · The headline",
    "Launch in April fails",
    "It's April. It failed. Each of you may hold a piece of why.",
    "Standby · off the record next",
    STANDBY,
    "Useful pieces are",
    "Specific.",
    "About what we did. Or didn't do. Not just bad luck.",
    "Candid. Including decisions and how we made them.",
    "Joined as Ana",
  ]);
  expect(screen.getByText(STANDBY).closest(".ae-paper")).not.toBeNull();
  expect(within(screen.getByRole("list", { name: "Useful pieces are" })).getAllByRole("listitem")).toHaveLength(3);
  expect(screen.queryByText("Listen to the facilitator")).not.toBeInTheDocument();
  expect(main.querySelector(".ae-btn-primary")).toBeNull();
});

test("the phone's 03 shows the edition's own month and day, even on the 1st west of UTC", async () => {
  vi.stubEnv("TZ", "America/Los_Angeles");
  joinPhoneApi({ ...JOINED_PHONE, phase: phase("03"), edition_date: "2027-05-01" });
  render(<Phone />);

  expect(await screen.findByText("Saturday, May 1, 2027")).toBeInTheDocument();
  expect(screen.getByText("It's May. It failed. Each of you may hold a piece of why.")).toBeInTheDocument();
});
