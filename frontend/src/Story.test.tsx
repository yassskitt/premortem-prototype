import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { cssRules } from "./cssRules";
import { addMonths, checks, DRAFT_KEY, type Draft, EMPTY_DRAFT, gateText, passedCount, rollOut } from "./storyDraft";
import stylesCss from "./styles.css?raw";
import { visit } from "./testApi";

const TODAY = "2026-10-16";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 16, 12));
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function expectInOrder(text: string, strings: string[]) {
  let from = 0;
  for (const s of strings) {
    const at = text.indexOf(s, from);
    expect(at, `"${s}" after position ${from}`).toBeGreaterThanOrEqual(0);
    from = at + s.length;
  }
}

function renderStory(draft?: Partial<Draft>) {
  if (draft) window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...EMPTY_DRAFT, ...draft }));
  visit("/story/");
  vi.stubGlobal("fetch", vi.fn());
  const user = userEvent.setup();
  return { ...render(<App />), user };
}

const READY: Partial<Draft> = {
  name: "Usage pricing",
  stmt: "Launch usage pricing",
  success: "Churn under 2%",
  commit: "2027-01-15",
  horizon: "2027-04-15",
  status: "approved",
};

const panel = () => within(screen.getByRole("complementary", { name: "Before we go to print" }));
const row = (id: string) => panel().getByText(id).closest(".ae-check") as HTMLElement;
const chip = (id: string) => row(id).querySelector(".ae-chip")?.textContent;
const save = () => panel().getByRole("button", { name: /Save the story/ });
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const check = (draft: Partial<Draft>, id: string) =>
  checks({ ...EMPTY_DRAFT, ...draft }, TODAY).find((r) => r.id === id);

// Route and frame

test("/story/ shows the form under the story's site bar and the owner's track", () => {
  renderStory();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Which story do you want to prevent?");
  const bar = within(screen.getByRole("banner"));
  expect(bar.getByRole("link", { name: "Pre-Mortem · The story · Step 2 of 11" })).toHaveAttribute("href", "/");
  expect(bar.getByText("No account yet")).toBeInTheDocument();
  expect(bar.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in/");
  const track = within(screen.getByRole("navigation", { name: "Your journey" })).getAllByRole("listitem");
  expect(track).toHaveLength(11);
  expect(track[0]).toHaveClass("ae-step-done");
  expect(track[1]).toHaveAttribute("aria-current", "step");
  expect(track[1]).toHaveTextContent("Decision");
});

// Copy

const COPY = [
  "Pre-Mortem",
  "· The story · Step 2 of 11",
  "No account yet",
  "Sign in",
  "Test your decision · CTA 1",
  "Which story do you want to",
  "prevent?",
  "Start with what your team calls it. We check the first three criteria as you type.",
  "What does your team call it?",
  "Short. Used in headlines.",
  "The Advance Edition",
  "[name] fails",
  "Contributors see this before they write. Locked once the session starts.",
  "The decision, in one sentence",
  "What changes, for whom, and when.",
  "What does success look like?",
  "A number helps.",
  "Commitment date",
  "When it becomes hard to undo.",
  "The edition date",
  "The date the story is printed for.",
  "Use +3 months",
  "Where is the decision now?",
  "Before we go to print",
  "1 of 8",
  "Save the story",
  "Your answers stay in this browser until you save.",
];

test("the empty form shows the design's copy in order, its placeholders and no sample values", () => {
  const { container } = renderStory();
  const text = container.textContent ?? "";
  expectInOrder(text, COPY);
  for (const name of ["Your journey", "Criteria", "The front page contributors will see"]) {
    expect(container.querySelector(`[aria-label="${name}"]`), name).not.toBeNull();
  }
  expect(field("What does your team call it?")).toHaveAttribute("placeholder", "e.g. Usage-based pricing launch");
  expect(field("What does your team call it?")).toHaveValue("");
  expect(field("The decision, in one sentence")).toHaveAttribute("placeholder", "One sentence a stranger could picture");
  expect(field("What does success look like?")).toHaveAttribute(
    "placeholder",
    "On the edition date, if it worked, what would be true?",
  );
  for (const cut of ["Suggested edit · AI", "Use this wording", "Keep mine", "Usage-based pricing launch fails", "Already committed. Why go ahead?", "of 9"]) {
    expect(text, cut).not.toContain(cut);
  }
  expect(screen.getAllByRole("radio").filter((r) => r.getAttribute("aria-checked") === "true")).toEqual([]);
});

test("the fields keep to their limits", () => {
  renderStory();
  expect(field("What does your team call it?")).toHaveAttribute("maxlength", "40");
  expect(field("The decision, in one sentence")).toHaveAttribute("maxlength", "300");
  expect(field("What does success look like?")).toHaveAttribute("maxlength", "500");
  expect(screen.getByText("0 / 40")).toBeInTheDocument();
});

// Criteria strip

test("the criteria strip checks the first three here and leaves three for later", () => {
  renderStory();
  const items = within(screen.getByRole("list", { name: "Criteria" })).getAllByRole("listitem");
  expect(items.map((li) => li.textContent)).toEqual([
    "1Not committedChecked here",
    "2ConcreteChecked here",
    "3Time to actChecked here",
    "4Right roomLater",
    "5Neutral facilitatorLater",
    "6Owner goes lastLater",
  ]);
  expect(items.slice(0, 3).every((li) => li.classList.contains("story-criterion-here"))).toBe(true);
  expect(items.slice(3).every((li) => li.classList.contains("story-criterion-later"))).toBe(true);
  expect(cssRules(stylesCss).find((r) => r.selector === ".story-criterion-here .story-criterion-num")?.body).toContain(
    "color: var(--accent);",
  );
  expect(cssRules(stylesCss).find((r) => r.selector === ".story-criterion-later")?.body).toContain("opacity: 0.7;");
});

// Headline preview

test("the front page fills in as the owner types", async () => {
  const { user } = renderStory();
  const front = within(screen.getByRole("figure", { name: "The front page contributors will see" }));
  expect(front.getByText("[edition date]")).toBeInTheDocument();
  expect(front.getByText("[name] fails")).toBeInTheDocument();
  expect(front.getByText("[the decision, in one sentence]")).toBeInTheDocument();
  await user.type(field("What does your team call it?"), "  Usage pricing ");
  await user.type(field("The decision, in one sentence"), "Launch usage pricing..");
  fireEvent.change(field("The edition date"), { target: { value: "2027-04-01" } });
  expect(front.getByText("Usage pricing fails")).toBeInTheDocument();
  expect(front.getByText("Launch usage pricing.")).toHaveClass("story-front-stmt");
  expect(front.getByText("April 1, 2027")).toBeInTheDocument();
});

// Checks

test.each([
  ["D0", {}, "needed", "No name", "What does your team call it?"],
  ["D0", { name: "X" }, "clear", "Name fits the headline", ""],
  ["D0", { name: "   " }, "needed", "No name", "What does your team call it?"],
  ["D1", {}, "needed", "No decision sentence", "Say what you’re deciding in one sentence."],
  ["D1", { stmt: "Do it" }, "clear", "Decision stated", ""],
  ["D2", {}, "needed", "What success looks like", "Needed to call it a failure."],
  ["D2", { success: "More" }, "clear", "What success looks like", ""],
  ["D3", {}, "needed", "No edition date", "The headline needs a date."],
  ["D3", { horizon: "2027-01-01" }, "clear", "Edition date set", ""],
  ["D4", {}, "needed", "No commitment date", "Set when it becomes hard to undo."],
  ["D4", { commit: TODAY }, "needed", "Commitment date has passed", "Set when it becomes hard to undo."],
  ["D4", { commit: "2026-10-01" }, "needed", "Commitment date has passed", "Set when it becomes hard to undo."],
  ["D4", { commit: "2026-10-17" }, "clear", "Commitment date ahead", ""],
  ["D5", { commit: "2027-01-01" }, "wait", "Edition after commitment", "Needs both dates."],
  ["D5", { horizon: "2027-01-01" }, "wait", "Edition after commitment", "Needs both dates."],
  ["D5", { commit: "2027-01-01", horizon: "2027-01-02" }, "clear", "Edition after commitment", ""],
  ["D5", { commit: "2027-01-01", horizon: "2027-01-01" }, "needed", "Edition date is before commitment", "It can’t fail before you commit."],
  ["D5", { commit: "2027-01-01", horizon: "2026-12-01" }, "needed", "Edition date is before commitment", "It can’t fail before you commit."],
  ["D6", {}, "clear", "Not committed yet", ""],
  ["D6", { status: "drafted" }, "clear", "Not committed yet", ""],
  ["D6", { status: "committed" }, "hold", "Already committed", "People defend announced decisions."],
  ["D6", { status: "committed", acked: true, reason: " Board can reverse it " }, "acked", "Already committed", "Your reason: Board can reverse it"],
  ["D7", {}, "wait", "Time to act", "Needs a commitment date."],
  ["D7", { commit: "2026-10-01" }, "wait", "Time to act", "Needs a commitment date."],
  ["D7", { commit: "2026-10-29" }, "note", "Commitment in 13 days", "Tight. Schedule this week."],
  ["D7", { commit: "2026-10-30" }, "clear", "14 days to act", ""],
] as const)("%s for %o is %s", (id, draft, level, title, hint) => {
  expect(check(draft as Partial<Draft>, id)).toEqual({ id, level, title, hint });
});

test("the count takes clear, acknowledged and note rows, out of 8", () => {
  expect(passedCount(checks(EMPTY_DRAFT, TODAY))).toBe(1);
  const tight = { ...EMPTY_DRAFT, ...READY, commit: "2026-10-20", horizon: "2027-01-20" };
  expect(passedCount(checks(tight, TODAY))).toBe(8);
  const held = { ...tight, status: "committed" as const };
  expect(passedCount(checks(held, TODAY))).toBe(7);
  expect(passedCount(checks({ ...held, acked: true, reason: "Why not" }, TODAY))).toBe(8);
});

test("the panel shows each check's level, title, hint and id", () => {
  renderStory({ name: "Pricing", commit: "2026-10-20", status: "committed" });
  expect(panel().getByText("3 of 8")).toBeInTheDocument();
  expect(chip("D0")).toBe("✓");
  expect(chip("D1")).toBe("Needed");
  expect(chip("D5")).toBe("—");
  expect(chip("D6")).toBe("Hold");
  expect(chip("D7")).toBe("Note");
  expect(row("D7")).toHaveTextContent("Commitment in 4 days");
  expect(row("D7")).toHaveTextContent("Tight. Schedule this week.");
  const ids = [...screen.getByRole("complementary").querySelectorAll(".ae-check > .ae-check-id")];
  expect(ids.map((el) => el.textContent)).toEqual(["D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7"]);
});

// Gate

test.each([
  [{ ...READY }, null],
  [{ ...READY, name: "" }, "Add 1 needed item to continue."],
  [{ ...READY, name: "", stmt: "" }, "Add 2 needed items to continue."],
  [{ ...READY, status: "committed" }, "Acknowledge 1 hold to continue."],
  [{ ...READY, status: "committed", name: "" }, "Add 1 needed item and acknowledge 1 hold to continue."],
  [{ ...READY, status: "committed", name: "", stmt: "" }, "Add 2 needed items and acknowledge 1 hold to continue."],
] as const)("the gate for %o says %s", (draft, text) => {
  expect(gateText(checks({ ...EMPTY_DRAFT, ...(draft as Partial<Draft>) }, TODAY))).toBe(text);
});

test("Save is the only accent-filled control, closed until nothing is needed or held", () => {
  const { container } = renderStory({ ...READY, success: "" });
  expect([...container.querySelectorAll(".ae-btn-primary")].map((el) => el.textContent)).toEqual(["Save the story→"]);
  expect(save()).toBeDisabled();
  expect(panel().getByText("Add 1 needed item to continue.")).toHaveClass("story-gate-text");
  expect(cssRules(stylesCss).find((r) => r.selector === ".story-gate-text")?.body).toContain(
    "font-family: var(--font-display);",
  );
  expect(panel().getByText("Your answers stay in this browser until you save.")).toBeInTheDocument();
});

test("a ready story saves on to the account step", async () => {
  const { user } = renderStory({ ...READY, success: "" });
  await user.type(field("What does success look like?"), "Churn under 2%");
  const link = panel().getByRole("link", { name: /Save the story/ });
  expect(link).toHaveAttribute("href", "/account/");
  expect(link).toHaveClass("ae-btn-primary");
  expect(panel().getByText("Ready. Next, save it to an account.")).toBeInTheDocument();
});

// Edition date

test("+3 months clamps to the month's end and needs a commitment date", async () => {
  expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
  expect(addMonths("2027-11-30", 3)).toBe("2028-02-29");
  expect(addMonths("2026-10-31", 3)).toBe("2027-01-31");
  expect(addMonths("2026-12-15", 3)).toBe("2027-03-15");

  const { user } = renderStory({ horizon: "2027-01-01" });
  await user.click(screen.getByRole("button", { name: "Use +3 months" }));
  expect(field("The edition date")).toHaveValue("2027-01-01");
  fireEvent.change(field("Commitment date"), { target: { value: "2026-11-30" } });
  await user.click(screen.getByRole("button", { name: "Use +3 months" }));
  expect(field("The edition date")).toHaveValue("2027-02-28");
});

test("the commitment field counts the days to it", () => {
  renderStory({ commit: "2026-11-15" });
  expect(screen.getByText("When it becomes hard to undo. 30 days from today.")).toBeInTheDocument();
});

// The dates out of order

test("dates out of order show the D5 box, which can set the edition date or swap the dates", async () => {
  const { user } = renderStory({ commit: "2027-04-30", horizon: "2027-04-01" });
  const box = within(screen.getByText("The edition date is before you commit.").closest(".ae-check") as HTMLElement);
  expect(
    box.getByText(
      "The story would be dated April 1, but you won't have committed until April 30. Pick an edition date after that.",
    ),
  ).toBeInTheDocument();
  expect(box.getByText("Today")).toBeInTheDocument();
  expect(box.getByText("Edition Apr 1")).toBeInTheDocument();
  expect(box.getByText("Commit Apr 30")).toBeInTheDocument();
  expect(field("Commitment date")).toHaveAttribute("aria-invalid", "true");
  expect(field("The edition date")).toHaveAttribute("aria-invalid", "true");

  await user.click(box.getByRole("button", { name: "Swap the dates" }));
  expect(field("Commitment date")).toHaveValue("2027-04-01");
  expect(field("The edition date")).toHaveValue("2027-04-30");
  expect(screen.queryByText("The edition date is before you commit.")).toBeNull();

  fireEvent.change(field("The edition date"), { target: { value: "2027-03-01" } });
  await user.click(screen.getByRole("button", { name: "Set edition date to Jul 1, 2027" }));
  expect(field("The edition date")).toHaveValue("2027-07-01");
  expect(chip("D5")).toBe("✓");

  fireEvent.change(field("Commitment date"), { target: { value: "" } });
  expect(chip("D5")).toBe("—");
});

test("a commitment date already past says to choose Committed", () => {
  renderStory({ commit: "2026-10-01" });
  expect(
    screen.getByText("That date has passed. If you've already committed, choose Committed above."),
  ).toBeInTheDocument();
  expect(field("Commitment date")).toHaveAttribute("aria-invalid", "true");
});

// Already committed

test("statuses are a radio group with the main design's sub-labels", () => {
  renderStory();
  const group = screen.getByRole("radiogroup", { name: "Where is the decision now?" });
  expect(within(group).getAllByRole("radio").map((r) => r.textContent)).toEqual([
    "ExploringOptions still open",
    "DraftedWritten, not approved",
    "ApprovedNot started",
    "CommittedAnnounced or underway",
  ]);
});

test("committed: keeping it needs a reason of three characters, then the chip reads Ack’d", async () => {
  const { user } = renderStory({ ...READY });
  await user.click(screen.getByRole("radio", { name: /Committed/ }));
  expect(chip("D6")).toBe("Hold");
  expect(save()).toBeDisabled();
  expect(screen.getByText("People defend announced decisions. You can still test how you'll carry it out.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /Keep it as it is/ }));
  const reason = field("Why go ahead?");
  expect(reason).toHaveAttribute("placeholder", "e.g. Testing the rollout, not the decision");
  expect(screen.getByText("Saved with the draft and shown to your facilitator.")).toBeInTheDocument();
  const acknowledge = screen.getByRole("button", { name: "Acknowledge" });
  await user.type(reason, " ab ");
  expect(acknowledge).toBeDisabled();
  await user.type(reason, "c");
  expect(acknowledge).toBeEnabled();
  await user.click(acknowledge);
  expect(chip("D6")).toBe("Ack’d");
  expect(screen.queryByLabelText("Why go ahead?")).toBeNull();
  expect(screen.queryByText("Already committed.")).toBeNull();
  expect(row("D6")).toHaveTextContent("Your reason: ab c");
  expect(panel().getByRole("link", { name: /Save the story/ })).toBeInTheDocument();

  await user.click(screen.getByRole("radio", { name: /Approved/ }));
  await user.click(screen.getByRole("radio", { name: /Committed/ }));
  expect(chip("D6")).toBe("Hold");
});

test("committed: testing the rollout rewrites the sentence and acknowledges the hold", async () => {
  const { user } = renderStory({ ...READY, status: "committed" });
  await user.click(screen.getByRole("button", { name: /Test how you'll carry it out/ }));
  expect(field("The decision, in one sentence")).toHaveValue("Roll out launch usage pricing");
  expect(chip("D6")).toBe("Ack’d");
  expect(row("D6")).toHaveTextContent("Your reason: Testing how it's carried out.");
  expect(rollOut("Roll out the plan")).toBe("Roll out the plan");
  expect(rollOut("Move accounts")).toBe("Roll out move accounts");
});

// The draft in this browser

test("testing the rollout of a sentence at its limit keeps the draft readable after a reload", async () => {
  const long = `M${"a".repeat(299)}`;
  const { user, unmount } = renderStory({ ...READY, stmt: long, status: "committed" });
  await user.click(screen.getByRole("button", { name: /Test how you'll carry it out/ }));
  expect(field("The decision, in one sentence").value).toHaveLength(300);
  unmount();
  renderStory();
  expect(field("What does your team call it?")).toHaveValue("Usage pricing");
  expect(field("The decision, in one sentence").value).toMatch(/^Roll out ma+$/);
});

test("the draft is kept in this browser and comes back on reload", async () => {
  const { user, unmount } = renderStory();
  await user.type(field("What does your team call it?"), "Pricing");
  unmount();
  renderStory();
  expect(field("What does your team call it?")).toHaveValue("Pricing");
});

test.each([["not json"], ['{"name": 3}'], ['{"name":"x"}'], ["null"], ['{"name":"x","stmt":"","success":"","commit":"soon","horizon":"","status":null,"reason":"","acked":false}']])(
  "stored data that isn't a draft is ignored: %s",
  (stored) => {
    window.localStorage.setItem(DRAFT_KEY, stored);
    visit("/story/");
    render(<App />);
    expect(field("What does your team call it?")).toHaveValue("");
  },
);

// Touch sizes

test("every control is at least the touch minimum tall", () => {
  const { container } = renderStory({ commit: "2027-04-30", horizon: "2027-04-01", status: "committed" });
  for (const el of container.querySelectorAll("button, a")) {
    expect(el.matches(".ae-btn:not(.ae-btn-link), .story-plus, .story-option, .story-statuses button, .site-link"), el.textContent ?? "").toBe(true);
  }
  const rules = cssRules(stylesCss);
  expect(rules.find((r) => r.selector === ".story-plus")?.body).toContain("min-height: var(--touch-min);");
  expect(rules.find((r) => r.selector.includes(".story-option"))?.body).toContain("min-height: 60px;");
});
