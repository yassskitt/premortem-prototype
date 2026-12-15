import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { Phone } from "../../Phone";
import { JOINED_PHONE, joinPhoneApi, stubApi, visit } from "../../testApi";

beforeEach(() => {
  visit("/join/");
});

test("in 02 the brief names the decision in its kicker and shows what success looks like", async () => {
  joinPhoneApi({ ...JOINED_PHONE, success: "Every checkout on the new provider by March." });
  render(<Phone />);

  expect(await screen.findByText("02 · The story · Launch in April")).toBeInTheDocument();
  const title = screen.getByRole("heading", { name: "You're in, Ana" });
  expect(screen.getByText("02 · The story · Launch in April").compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const kicker = screen.getByText("Success looks like");
  expect(kicker).toHaveClass("ae-kicker-dim");
  const story = screen.getByText("We ship on the first.");
  const success = screen.getByText("Every checkout on the new provider by March.");
  expect(story.compareDocumentPosition(kicker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(kicker.compareDocumentPosition(success) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("in 02 with no success line the brief shows no kicker for it", async () => {
  joinPhoneApi(JOINED_PHONE);
  render(<Phone />);

  await screen.findByText("We ship on the first.");
  expect(screen.queryByText("Success looks like")).not.toBeInTheDocument();
});

test.each([
  [132, "0:48"],
  [220, "0:00"],
])("in 02 the phone's clock above the story shows time left, stopping at 0:00 (%i s spent)", async (spent, shown) => {
  joinPhoneApi({ ...JOINED_PHONE, phase_clock: { budget_seconds: 180, elapsed_seconds: spent } });
  render(<Phone />);

  const timer = await screen.findByRole("timer", { name: "Time left" });
  expect(timer).toHaveTextContent(shown);
  expect(timer).not.toHaveClass("ae-timer-over");
  expect(timer.querySelector(".ae-timer-bar")).not.toBeNull();
  const story = screen.getByText("We ship on the first.");
  expect(timer.compareDocumentPosition(story) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("in 02 the confidence question is marked off the record, only you see this", async () => {
  joinPhoneApi(JOINED_PHONE);
  render(<Phone />);

  const slider = await screen.findByRole("slider", { name: "How confident are you that this plan will succeed?" });
  const kicker = screen.getByText("Off the record");
  expect(kicker).toHaveClass("ae-kicker");
  const hint = screen.getByText("Only you see this");
  expect(hint).toHaveClass("hint");
  expect(kicker.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(hint.compareDocumentPosition(slider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(hint.nextElementSibling).toBe(slider.closest("form"));
});

const SAVED_PRIVACY = "Nobody sees your number. The room sees only the total shift at the end.";

test("in 02 the phone asks for confidence on a 0-100% slider and saves it once", async () => {
  const server = { state: { ...JOINED_PHONE, confidence_count: { in: 2, of: 6 } } };
  const calls = stubApi({
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/phone/": () => Response.json(server.state),
    "POST /api/phone/confidence/": () => {
      server.state = { ...server.state, confidence_sealed: true, confidence_count: { in: 3, of: 6 } };
      return Response.json(server.state, { status: 201 });
    },
  });
  render(<Phone />);

  const slider = await screen.findByRole("slider", { name: "How confident are you that this plan will succeed?" });
  expect(slider).toHaveAttribute("min", "0");
  expect(slider).toHaveAttribute("max", "100");
  expect(slider).toHaveAttribute("step", "5");
  expect(slider).toHaveValue("50");
  expect(slider).toHaveAttribute("aria-valuetext", "50 percent, Toss-up");
  expect(document.querySelector(".ae-confidence-figure")).toHaveTextContent("50%");
  for (const end of ["Very unlikely", "Near certain"]) expect(screen.getByText(end)).toBeInTheDocument();
  expect(screen.getAllByText("Toss-up")).toHaveLength(2);
  expect(screen.getByText(SAVED_PRIVACY)).toBeInTheDocument();
  // There is no earlier answer to anchor on at the start.
  expect(screen.queryByText("Your earlier answer isn't shown, so it can't anchor you.")).not.toBeInTheDocument();

  fireEvent.change(slider, { target: { value: "70" } });
  expect(slider).toHaveAttribute("aria-valuetext", "70 percent, Likely");
  expect(document.querySelector(".ae-confidence-figure")).toHaveTextContent("70%");
  await userEvent.click(screen.getByRole("button", { name: "Save my rating" }));

  const saved = await screen.findByRole("status");
  expect(saved).toHaveTextContent("✓ Rating saved, off the record.");
  expect(saved).toHaveTextContent(SAVED_PRIVACY);
  expect(saved).toHaveTextContent("3 of 6 saved");
  expect(screen.getByText("Next: the facilitator reads the headline.")).toBeInTheDocument();
  expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  expect(screen.queryByText(/70/)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Change rating" })).not.toBeInTheDocument();
  expect(calls.find((c) => c.url === "/api/phone/confidence/")?.body).toEqual({ confidence: 70 });
});

test.each([
  [0, "Very unlikely"],
  [20, "Very unlikely"],
  [25, "Doubtful"],
  [40, "Doubtful"],
  [45, "Toss-up"],
  [60, "Toss-up"],
  [65, "Likely"],
  [80, "Likely"],
  [85, "Near certain"],
  [100, "Near certain"],
])("a confidence of %i%% reads %s", async (value, word) => {
  joinPhoneApi(JOINED_PHONE);
  render(<Phone />);

  const slider = await screen.findByRole("slider");
  fireEvent.change(slider, { target: { value: String(value) } });
  expect(slider).toHaveAttribute("aria-valuetext", `${value} percent, ${word}`);
  expect(document.querySelector(".ae-confidence-word")).toHaveTextContent(word);
});

test("a phone whose confidence is saved shows it saved after a reload, not the question", async () => {
  joinPhoneApi({ ...JOINED_PHONE, confidence_sealed: true, confidence_count: { in: 5, of: 6 } });
  render(<Phone />);

  expect(await screen.findByText("✓ Rating saved, off the record.")).toBeInTheDocument();
  expect(screen.getByText("5 of 6 saved")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Save my rating" })).not.toBeInTheDocument();
});

test("in 02 the brief names the owner and the facilitator under what success looks like", async () => {
  joinPhoneApi({
    ...JOINED_PHONE,
    success: "Every checkout on the new provider by March.",
    plan_owner_name: "Dana Ortiz",
    facilitator_name: "Kitt",
  });
  render(<Phone />);

  const row = (await screen.findByText("Dana Ortiz")).closest("p")!;
  expect(row).toHaveTextContent("Owner Dana OrtizFacilitator Kitt");
  const success = screen.getByText("Every checkout on the new provider by March.");
  expect(success.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByText("Has agreed to go last and not to rebut.")).not.toBeInTheDocument();
});

test("in 02 the brief says the owner agreed to the pledge, below the row", async () => {
  joinPhoneApi({ ...JOINED_PHONE, plan_owner_name: "Dana Ortiz", facilitator_name: "Kitt", owner_pledged: true });
  render(<Phone />);

  const row = (await screen.findByText("Dana Ortiz")).closest("p")!;
  const pledge = screen.getByText("Has agreed to go last and not to rebut.");
  expect(row.compareDocumentPosition(pledge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("in 02 a press day made by hand shows no owner row in the brief", async () => {
  joinPhoneApi(JOINED_PHONE);
  render(<Phone />);

  await screen.findByText("We ship on the first.");
  expect(screen.queryByText(/Facilitator/)).not.toBeInTheDocument();
  expect(screen.queryByText(/^Owner/)).not.toBeInTheDocument();
});
