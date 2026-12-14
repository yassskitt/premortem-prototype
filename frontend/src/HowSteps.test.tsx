import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { cssRules } from "./cssRules";
import stylesCss from "./styles.css?raw";
import { visit } from "./testApi";

afterEach(() => vi.unstubAllGlobals());

function expectInOrder(text: string, strings: string[]) {
  let from = 0;
  for (const s of strings) {
    const at = text.indexOf(s, from);
    expect(at, `"${s}" after position ${from}`).toBeGreaterThanOrEqual(0);
    from = at + s.length;
  }
}

function renderSteps() {
  visit("/how-it-works/steps/");
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const user = userEvent.setup();
  const result = render(<App />);
  return { ...result, fetch, user };
}

const chapters = () => within(screen.getByRole("list", { name: "Chapters" })).getAllByRole("button");
const footer = () => within(screen.getByRole("contentinfo"));
const next = () => footer().getByRole("button", { name: /→$/ });
const back = () => footer().getByRole("button", { name: /^←/ });

async function goTo(user: ReturnType<typeof userEvent.setup>, n: number) {
  await user.click(chapters()[n - 1] as HTMLElement);
}

const FRAME = [
  "Pre-Mortem",
  "· early alpha",
  "How it works",
  "Sign in",
  "Test your decision",
  "← Front page",
  "How it works",
  "1 of 6",
];

const CHAPTER_COPY: string[][] = [
  [
    "1 · The method",
    "Start from the headline.",
    "Then ask why.",
    "In a normal review, a doubt can sound like an attack. A pre-mortem says the plan already failed, so naming a cause is putting a piece in place.",
    "“What could go wrong?”",
    "“It failed. Why?”",
    "Try both. Based on Klein (2007).",
    "The Advance Edition",
    "Thursday, April 1, 2027",
    "Usage-based pricing launch fails",
    "It's April. It failed. Each of you may hold a piece of why.",
    "Locked, past tense. Built from your plan's name and edition date.",
  ],
  [
    "2 · Why it breaks by hand",
    "Four ways the pieces",
    "stay apart.",
    "Tap each one to see what the tool does about it.",
    "01",
    "The frame gets softened",
    "“What could go wrong?” instead of “it failed,” and the effect is gone.",
    "See the fix +",
    "02",
    "The senior voice goes first",
    "Everyone else anchors to it.",
    "03",
    "The owner gets defensive",
    "A rebuttal mid-share, and the room reads the signal.",
    "04",
    "The list gets shelved",
    "Made, admired, never acted on.",
    "0 of 4 opened",
  ],
  [
    "3 · Press day",
    "Under an hour.",
    "Everyone on their phones.",
    "A neutral facilitator keeps time on one shared screen. The tool holds the rules. Step through the session.",
    "01",
    "Off the record",
    "02",
    "On the record",
    "03",
    "Putting it together",
    "04",
    "Choosing the lead",
    "05",
    "The correction",
    "06",
    "Corrected edition",
    "Off the record",
    "Everyone writes alone, in silence, on their own phone.",
    "About 5 minutes",
    "The rule here",
    "No talking. Nobody sees anyone else’s notes.",
    "Protects independent judgment before anyone anchors.",
    "← Phase",
    "Phase →",
  ],
  [
    "4 · On and off the record",
    "What you share is named.",
    "What you don't is deleted.",
    "These are Priya's notes, written alone on her phone. Choose which she shares.",
    "Off the record · only Priya sees these",
    "“We launched before finance could forecast invoices.”",
    "✓ Shared",
    "“Metering numbers didn’t match what customers saw.”",
    "Share",
    "“The date feels political, and nobody will say so.”",
    "Share",
    "On the record · the room sees",
    "“We launched before finance could forecast invoices.”",
    "Priya Raman",
    "After the sharing round",
    "2 unshared notes are deleted. The room only learns that 2 notes stayed off the record.",
    "Unshared notes are deleted after the sharing round. Only the count is kept.",
    "The owner shares last. Confidence and “said everything?” only ever show as room totals, with 4 or more people.",
  ],
  [
    "5 · What you keep",
    "A correction,",
    "and a sign people could say it.",
    "Plan revised before launch",
    "Usage-based pricing launch fails",
    "The correction",
    "Top risks, each with a fix, an owner and a sign to watch.",
    "A watch list",
    "Everything below the top three.",
    "Your call",
    "Proceed, modify or reconsider, on the record.",
    "Next editions",
    "Follow-up at two weeks, go/no-go two weeks before you commit, and edition day.",
    "A CSV",
    "One row per shared reason.",
    "From the example session · totals only",
    "71 → 52",
    "Confidence, before and after",
    "The room took the headline seriously.",
    "3.8 / 5",
    "“Said everything?”",
    "And one person still answered low.",
    "5 of 5",
    "Raised a new piece",
    "Everyone raised something the owner hadn’t.",
    "Whether these numbers track what people felt is part of what the alpha is testing. Nothing is emailed; only you and your facilitator see your pre-mortems.",
  ],
  [
    "6 · Before we go to print",
    "Six things a pre-mortem needs.",
    "Is your decision ready?",
    "Tick what's already true. We check each one with you as you go.",
    "1 · Not committed yet",
    "Once it’s announced, people defend it instead of questioning it.",
    "Checked first, on your decision",
    "2 · Concrete enough to fail",
    "A name, one sentence on the decision, what success looks like, an edition date.",
    "Checked first, on your decision",
    "3 · Time left to act",
    "At least two weeks before you commit, so fixes can land.",
    "Checked first, on your decision",
    "4 · The right room",
    "4–6 people who know the plan, including one who’ll disagree.",
    "Checked when you test the room",
    "5 · A neutral facilitator",
    "Not you, and not a contributor. They keep time.",
    "Checked when you assign roles",
    "6 · An owner who goes last",
    "You hear every piece before you speak, and don’t rebut.",
    "You agree to it when you sign up",
    "Not sure yet? That’s what the test is for.",
    "Start with the first three. About five minutes, no account until you save.",
    "Test your decision",
  ],
];

const FOOT = ["Based on Klein (2007); Veinott, Klein & Wiggins (2010); Gandhi et al. (2021).", "Read it all on one page"];

test("each chapter shows its copy in order, between the chapter list and the footer", async () => {
  const { container, fetch, user } = renderSteps();
  expectInOrder(container.textContent ?? "", [...FRAME, ...(CHAPTER_COPY[0] ?? []), ...FOOT]);
  for (let n = 2; n <= 6; n++) {
    await user.click(next());
    expect(screen.getByText(`${n} of 6`)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName(
      new RegExp(`^${(CHAPTER_COPY[n - 1]?.[1] ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
    );
    expectInOrder(container.textContent ?? "", [...(CHAPTER_COPY[n - 1] ?? []), ...FOOT]);
  }
  expect(fetch).not.toHaveBeenCalled();
});

test("the chapter list marks the current chapter, and any chapter can be opened", async () => {
  const { user } = renderSteps();
  const list = chapters();
  expect(list.map((b) => b.textContent)).toEqual([
    "1The method",
    "2Why it breaks",
    "3Press day",
    "4On and off the record",
    "5What you keep",
    "6Before we go to print",
  ]);
  expect(list[0]).toHaveAttribute("aria-current", "step");
  expect(list.filter((b) => b.hasAttribute("aria-current"))).toHaveLength(1);
  await goTo(user, 4);
  expect(chapters()[3]).toHaveAttribute("aria-current", "step");
  expect(chapters()[0]).not.toHaveAttribute("aria-current");
  expect(screen.getByText("4 of 6")).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("What you share is named.");
});

test("the footer names the chapters either side, and Back does nothing on the first", async () => {
  const { container, user } = renderSteps();
  expect(back()).toHaveTextContent("← Back");
  expect(back()).toHaveAttribute("aria-disabled", "true");
  expect(next()).toHaveTextContent("Why it breaks →");
  await user.click(back());
  expect(screen.getByText("1 of 6")).toBeInTheDocument();

  await user.click(next());
  expect(back()).toHaveTextContent("← The method");
  expect(back()).toHaveAttribute("aria-disabled", "false");
  expect(next()).toHaveTextContent("Press day →");
  await user.click(back());
  expect(screen.getByText("1 of 6")).toBeInTheDocument();

  const dots = container.querySelectorAll(".steps-dots .steps-dot");
  expect(dots).toHaveLength(6);
  expect(dots[0]).toHaveClass("steps-dot-current");
});

test("Start over on the last chapter returns to the first, keeping every other choice", async () => {
  const { user } = renderSteps();
  await user.click(screen.getByRole("button", { name: "“What could go wrong?”" }));
  await goTo(user, 2);
  await user.click(screen.getByRole("button", { name: /The list gets shelved/ }));
  await goTo(user, 6);
  await user.click(screen.getByRole("checkbox", { name: /Time left to act/ }));
  expect(next()).toHaveTextContent("Start over →");
  expect(next()).not.toHaveClass("ae-btn-solid");
  await user.click(next());

  expect(screen.getByText("1 of 6")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "“What could go wrong?”" })).toHaveAttribute("aria-pressed", "true");
  await goTo(user, 2);
  expect(screen.getByText("1 of 4 opened")).toBeInTheDocument();
  await goTo(user, 6);
  expect(screen.getByText("1 of 6 already true.")).toBeInTheDocument();
});

test("the method starts on the failure frame and can be switched to a normal review and back", async () => {
  const { user } = renderSteps();
  const soft = screen.getByRole("button", { name: "“What could go wrong?”" });
  const fail = screen.getByRole("button", { name: "“It failed. Why?”" });
  expect(screen.getByRole("group", { name: "Try the frame" })).toContainElement(soft);
  expect(fail).toHaveAttribute("aria-pressed", "true");
  expect(soft).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByText("Usage-based pricing launch fails")).toHaveClass("ae-headline-text");
  expect(screen.queryByText("A normal review")).toBeNull();

  await user.click(soft);
  expect(soft).toHaveAttribute("aria-pressed", "true");
  expect(fail).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByText("A normal review")).toBeInTheDocument();
  expect(screen.getByText("Any risks we should think about?")).toBeInTheDocument();
  expect(
    screen.getByText("Hypothetical, future tense. Doubts arrive one at a time and sound like objections. Most stay unsaid."),
  ).toBeInTheDocument();
  expect(screen.queryByText("Usage-based pricing launch fails")).toBeNull();

  await user.click(fail);
  expect(screen.getByText("It's April. It failed. Each of you may hold a piece of why.")).toBeInTheDocument();
});

test("opening a break shows the tool's fix and counts it; closing it uncounts it", async () => {
  const { user } = renderSteps();
  await goTo(user, 2);
  const items = screen.getAllByRole("button", { expanded: false });
  expect(items).toHaveLength(4);
  expect(screen.getAllByText("See the fix +")).toHaveLength(4);
  expect(screen.queryByText("The tool")).toBeNull();

  await user.click(items[0] as HTMLElement);
  expect(items[0]).toHaveAttribute("aria-expanded", "true");
  expect(within(items[0] as HTMLElement).getByText("The tool")).toBeInTheDocument();
  expect(within(items[0] as HTMLElement).getByText("The headline is locked, past tense.")).toBeInTheDocument();
  expect(within(items[0] as HTMLElement).queryByText("See the fix +")).toBeNull();
  expect(screen.getByText("1 of 4 opened")).toBeInTheDocument();

  await user.click(items[2] as HTMLElement);
  expect(screen.getByText("Replies locked while others are on the record.")).toBeInTheDocument();
  expect(screen.getByText("2 of 4 opened")).toBeInTheDocument();
  await user.click(items[0] as HTMLElement);
  expect(screen.getByText("1 of 4 opened")).toBeInTheDocument();
  expect(screen.queryByText("The headline is locked, past tense.")).toBeNull();
});

test("any phase can be picked, and the phase buttons stop at either end", async () => {
  const { container, user } = renderSteps();
  await goTo(user, 3);
  const phases = within(screen.getByRole("list", { name: "Session phases" })).getAllByRole("button");
  expect(phases).toHaveLength(6);
  const prev = screen.getByRole("button", { name: "← Phase" });
  const nextPhase = screen.getByRole("button", { name: "Phase →" });
  const bar = () => (container.querySelector(".steps-phase-bar span") as HTMLElement).style.width;
  expect(prev).toHaveAttribute("aria-disabled", "true");
  expect(nextPhase).toHaveAttribute("aria-disabled", "false");
  expect(bar()).toBe("17%");

  await user.click(prev);
  expect(phases[0]).toHaveAttribute("aria-current", "step");

  await user.click(phases[4] as HTMLElement);
  expect(phases[4]).toHaveAttribute("aria-current", "step");
  expect(phases[0]).not.toHaveAttribute("aria-current");
  expect(screen.getByText("The top items each get a fix, an owner and a sign to watch.")).toBeInTheDocument();
  expect(screen.getByText("About 15 minutes")).toBeInTheDocument();
  expect(screen.getByText("No top item closes without an owner.")).toBeInTheDocument();
  expect(screen.getByText("The list leaves the room as work, not a document.")).toBeInTheDocument();
  expect(bar()).toBe("83%");

  await user.click(nextPhase);
  expect(phases[5]).toHaveAttribute("aria-current", "step");
  expect(nextPhase).toHaveAttribute("aria-disabled", "true");
  await user.click(nextPhase);
  expect(phases[5]).toHaveAttribute("aria-current", "step");
  expect(screen.getByText("Confidence shows only as a room total.")).toBeInTheDocument();

  await user.click(prev);
  expect(phases[4]).toHaveAttribute("aria-current", "step");
  await user.click(phases[1] as HTMLElement);
  expect(screen.getByText("Replies locked until the round ends.")).toBeInTheDocument();
  expect(screen.getByText("A fair hearing, even for the uncomfortable piece.")).toBeInTheDocument();
});

test("sharing Priya's notes moves them on the record, and the after-round line counts what is deleted", async () => {
  const { container, user } = renderSteps();
  await goTo(user, 4);
  const record = () => (container.querySelectorAll(".steps-column")[1] as HTMLElement).textContent ?? "";
  const toggles = screen.getAllByRole("button", { name: /Share/ });
  expect(toggles.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);

  await user.click(toggles[2] as HTMLElement);
  expect(toggles[2]).toHaveTextContent("✓ Shared");
  expect(
    screen.getByText("1 unshared note is deleted. The room only learns that 1 note stayed off the record."),
  ).toBeInTheDocument();
  expectInOrder(record(), [
    "We launched before finance could forecast invoices.",
    "The date feels political, and nobody will say so.",
  ]);

  await user.click(toggles[1] as HTMLElement);
  expect(screen.getByText("Everything was shared. Nothing to delete.")).toBeInTheDocument();
  expectInOrder(record(), [
    "We launched before finance could forecast invoices.",
    "Metering numbers didn’t match what customers saw.",
    "The date feels political, and nobody will say so.",
  ]);
  expect(screen.queryByText("Nothing shared yet.")).toBeNull();

  for (const t of toggles) await user.click(t);
  expect(toggles.map((b) => b.textContent)).toEqual(["Share", "Share", "Share"]);
  expect(screen.getByText("Nothing shared yet.")).toBeInTheDocument();
  expect(
    screen.getByText("3 unshared notes are deleted. The room only learns that 3 notes stayed off the record."),
  ).toBeInTheDocument();
  expect(record()).not.toContain("We launched");
  expect(screen.getByText("Unshared notes are deleted after the sharing round. Only the count is kept.")).toBeVisible();
});

test("what you keep strikes the headline under the revised one, with bars for each stat", async () => {
  const { container, user } = renderSteps();
  await goTo(user, 5);
  expect(screen.getByText("Usage-based pricing launch fails").closest("del")).not.toBeNull();
  expect(screen.getByText("Plan revised before launch")).toHaveClass("ae-headline-revised");
  const bars = [...container.querySelectorAll(".steps-stat-bar .steps-grow")].map((b) => (b as HTMLElement).style.width);
  expect(bars).toEqual(["52%", "76%", "100%"]);
});

test("ticking criteria counts them, and the line reads not sure, n of 6 or ready to print", async () => {
  const { user } = renderSteps();
  await goTo(user, 6);
  const boxes = screen.getAllByRole("checkbox");
  expect(boxes).toHaveLength(6);
  expect(screen.getByText("Not sure yet? That’s what the test is for.")).toBeInTheDocument();

  for (const b of boxes.slice(0, 3)) await user.click(b);
  expect(boxes.slice(0, 3).map((b) => b.getAttribute("aria-checked"))).toEqual(["true", "true", "true"]);
  expect(screen.getByText("3 of 6 already true.")).toBeInTheDocument();

  await user.click(boxes[3] as HTMLElement);
  await user.click(boxes[3] as HTMLElement);
  expect(boxes[3]).toHaveAttribute("aria-checked", "false");
  expect(screen.getByText("3 of 6 already true.")).toBeInTheDocument();

  for (const b of boxes.slice(3)) await user.click(b);
  expect(screen.getByText("Ready to print.")).toBeInTheDocument();
  await user.click(boxes[0] as HTMLElement);
  expect(screen.getByText("5 of 6 already true.")).toBeInTheDocument();
});

test("the last chapter's Test your decision is the page's only accent-filled control", async () => {
  const { container, user } = renderSteps();
  const accent = () => [...container.querySelectorAll(".ae-btn-primary")];
  for (let n = 1; n <= 5; n++) {
    await goTo(user, n);
    expect(accent(), `chapter ${n}`).toEqual([]);
  }
  await goTo(user, 6);
  expect(accent().map((el) => el.textContent)).toEqual(["Test your decision→"]);
  expect(accent()[0]).toHaveAttribute("href", "/story/");
});

test("the site bar marks How it works as this page, and the footer leads to the long page", () => {
  renderSteps();
  const site = within(screen.getByRole("navigation", { name: "Site" }));
  const here = site.getByRole("link", { name: "How it works" });
  expect(here).toHaveAttribute("aria-current", "page");
  expect(here).toHaveAttribute("href", "/how-it-works/steps/");
  expect(site.queryByRole("link", { name: "Privacy" })).toBeNull();
  expect(site.getByRole("link", { name: "Test your decision" })).toHaveClass("ae-btn-solid");
  expect(screen.getByRole("link", { name: "← Front page" })).toHaveAttribute("href", "/");
  expect(screen.getByRole("link", { name: "Read it all on one page" })).toHaveAttribute("href", "/how-it-works/");
});

test("chapters and toggles are buttons that answer the keyboard", async () => {
  const { container, user } = renderSteps();
  for (const control of container.querySelectorAll(".steps-chapter, .steps-phase, .steps-break, .steps-criterion")) {
    expect(control.tagName).toBe("BUTTON");
  }
  (chapters()[1] as HTMLElement).focus();
  await user.keyboard("{Enter}");
  expect(screen.getByText("2 of 6")).toBeInTheDocument();
  const first = screen.getByRole("button", { name: /The frame gets softened/ });
  first.focus();
  await user.keyboard(" ");
  expect(first).toHaveAttribute("aria-expanded", "true");
  await user.tab();
  expect(screen.getByRole("button", { name: /The senior voice goes first/ })).toHaveFocus();
});

test("every control on the page is at least the touch minimum tall", async () => {
  const { container, user } = renderSteps();
  const tall = ["steps-chapter", "steps-phase", "steps-criterion"];
  for (const name of tall) {
    expect(cssRules(stylesCss).find((r) => r.selector === `.${name}`)?.body, name).toContain(
      "min-height: var(--touch-min);",
    );
  }
  expect(cssRules(stylesCss).find((r) => r.selector === ".steps-break")?.body).toContain("min-height: 280px;");
  for (let n = 1; n <= 6; n++) {
    await goTo(user, n);
    for (const el of container.querySelectorAll("button")) {
      expect(el.matches(".ae-btn, .steps-chapter, .steps-phase, .steps-break, .steps-criterion"), el.textContent ?? "").toBe(
        true,
      );
    }
    for (const a of container.querySelectorAll("a")) {
      expect(a.matches(".site-link, .ae-btn"), a.textContent ?? "").toBe(true);
    }
  }
});

test("chapter and phase changes replay the rise animation, which reduced motion turns off", async () => {
  const { container, user } = renderSteps();
  const rising = () => container.querySelector("main .steps-rise");
  const before = rising();
  await user.click(next());
  expect(rising()).not.toBe(before);

  await goTo(user, 3);
  const detail = () => container.querySelector(".steps-phase-detail");
  const was = detail();
  expect(was).toHaveClass("steps-rise");
  await user.click(screen.getByRole("button", { name: "Phase →" }));
  expect(detail()).not.toBe(was);

  for (const name of ["steps-rise", "steps-stamp", "steps-grow"]) {
    expect(cssRules(stylesCss).find((r) => r.selector === `.${name}`)?.body, name).toContain(`animation: ${name} `);
  }
  const reduced = stylesCss.match(/@media \(prefers-reduced-motion: reduce\) \{([^@]*?)\n\}/)?.[1] ?? "";
  expect(reduced).toMatch(/\.steps-rise,\s*\.steps-stamp,\s*\.steps-grow\s*\{\s*animation: none;/);
});
