import { render, screen, within } from "@testing-library/react";

import { App } from "./App";
import { cssRules } from "./cssRules";
import stylesCss from "./styles.css?raw";
import { visit } from "./testApi";

afterEach(() => vi.unstubAllGlobals());

/** Each string must appear in the page's text after the one before it. */
function expectInOrder(text: string, strings: string[]) {
  let from = 0;
  for (const s of strings) {
    const at = text.indexOf(s, from);
    expect(at, `"${s}" after position ${from}`).toBeGreaterThanOrEqual(0);
    from = at + s.length;
  }
}

function renderAt(path: string) {
  visit(path);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const result = render(<App />);
  return { ...result, fetch };
}

const PITCH_COPY = [
  "Pre-Mortem",
  "· early alpha",
  "How it works",
  "Sign in",
  "Test your decision",
  "The Advance Edition",
  "Dated the day it might fail",
  "The plan failed.",
  "Everyone had a piece of why.",
  "Put the pieces together before you commit, while you can still change the plan.",
  "Test your decision",
  "How it works",
  "Free during alpha. No account until you save.",
  "How it works · under an hour",
  "1",
  "Assume it failed.",
  "Your team reads the headline from a few months ahead.",
  "2",
  "Bring the pieces.",
  "Everyone writes alone, then shares in turn. You go last.",
  "3",
  "Fix what matters.",
  "The top risks leave with a fix and an owner.",
  "Off the record stays off.",
  "Unshared notes are deleted after the sharing round. Room results are totals only.",
  "How it works, in full",
  "What your decision needs · we check each one",
  "Not committed yet",
  "Once announced, people defend it.",
  "Concrete enough to fail",
  "A clear decision, success and date.",
  "Time left to act",
  "At least two weeks before you commit.",
  "The right room",
  "4–6 people, one who’ll disagree.",
  "A neutral facilitator",
  "Not you, not a contributor.",
  "You go last",
  "Hear every piece before you speak.",
  "Start with the first three.",
  "About five minutes.",
  "Test your decision",
  "Pre-Mortem · early alpha",
  "Klein's pre-mortem method (HBR, 2007)",
];

const HOW_COPY = [
  "Pre-Mortem",
  "· early alpha",
  "How it works",
  "Privacy",
  "Sign in",
  "Test your decision",
  "The Advance Edition",
  "Printed in advance",
  "Dated the day it might fail",
  "← Front page",
  "How it works",
  "The method,",
  "in full.",
  "Why it works, what happens on press day, what stays private, and what you keep.",
  "The method",
  "Why it breaks",
  "Press day",
  "On and off the record",
  "What you keep",
  "I had the billing piece. Marcus had the accounts piece. Nobody had the whole thing until we put it on one page.",
  "From the example session",
  "The method",
  "Start from the headline.",
  "Then ask why.",
  "A normal review asks what might go wrong, and a doubt can sound like an attack. A pre-mortem says the plan did fail. Naming a cause becomes putting a piece in place.",
  "Gary Klein",
  "Harvard Business Review, 2007. The method as designed.",
  "Daniel Kahneman",
  "Called it one of the most useful checks on overconfidence.",
  "About 30% more reasons",
  "From imagining it already happened, in one study. Mitchell, Russo & Pennington, 1989.",
  "Thursday, April 1, 2027",
  "Usage-based pricing launch fails",
  "It's April. It failed. Each of you may hold a piece of why.",
  "Locked, past tense. Built from your plan's name and edition date.",
  "Why it breaks by hand",
  "Four ways the pieces stay apart.",
  "01",
  "The frame gets softened",
  "“What could go wrong?” instead of “it failed,” and the effect is gone.",
  "The headline is locked, past tense.",
  "02",
  "The senior voice goes first",
  "Everyone else anchors to it.",
  "Off the record first; the owner goes last.",
  "03",
  "The owner gets defensive",
  "A rebuttal mid-share, and the room reads the signal.",
  "Replies locked while others are on the record.",
  "04",
  "The list gets shelved",
  "Made, admired, never acted on.",
  "No top risk closes without an owner.",
  "Under an hour.",
  "Everyone on their phones.",
  "Your contributors run Klein's method start to finish. A neutral facilitator keeps time on one shared screen. The tool holds the rules.",
  "01",
  "Off the record",
  "Write alone, in silence",
  "02",
  "On the record",
  "Share in turn, by name",
  "03",
  "Putting it together",
  "Group the pieces; AI suggests after",
  "04",
  "Choosing the lead",
  "Three votes each, hidden",
  "05",
  "The correction",
  "A fix and an owner on each",
  "06",
  "Corrected edition",
  "The owner’s call",
  "Templates describe the method. This holds to it.",
  "Headline locked, past tense",
  "An honest frame",
  "Off the record first, owner last",
  "Independent judgment",
  "Replies locked while others share",
  "A fair hearing",
  "No top risk closes without an owner",
  "Follow-through",
  "The AI speaks after your team.",
  "Never before.",
  "It runs once everyone has been on the record. Its wording is a suggested edit until a named person accepts it.",
  "Suggested edit · AI",
  "“No metric that would pause the rollout; nobody could stop it.”",
  "Accepted by Ade",
  "What you share is named.",
  "What you don't is deleted.",
  "Off the record",
  "Everyone writes alone, on their own phone. Nobody else sees those notes.",
  "Unshared notes are deleted after the sharing round. Only the count is kept.",
  "On the record",
  "Each person shares in turn, by name. The owner goes last.",
  "With failure a given, naming a cause is a piece of the story, not an attack.",
  "Totals only",
  "Confidence and “said everything?” are shown only as room totals, with 4 or more people.",
  "Never per person, never exported.",
  "A risk list, plus a sign of whether people felt able to say it.",
  "71 → 52",
  "Confidence, before and after",
  "The room took the headline seriously.",
  "3.8 / 5",
  "“Said everything?”",
  "And one person still answered low.",
  "5 of 5",
  "New pieces",
  "Everyone raised something the owner hadn’t.",
  "From the example session. Whether these numbers track what people felt is part of what the alpha is testing.",
  "The correction",
  "It leaves the room",
  "with owners.",
  "The correction",
  "Top risks, each with a fix, an owner and a sign to watch.",
  "A watch list",
  "Everything below the top three.",
  "Your call, on the record",
  "Proceed, modify or reconsider.",
  "Next editions",
  "Follow-up at two weeks, go/no-go two weeks before you commit, and edition day.",
  "A CSV",
  "One row per shared reason.",
  "Nothing is emailed. Your pre-mortems are visible only to you and the facilitator you invite.",
  "premortem-pricing-launch.csv",
  "reason_id, text, author, group",
  'R06, "Picked the date before the pilot…", Dana, Date over evidence',
  'R02, "Launched before finance could…", Priya, Bill shock',
  'R01, "Sales kept quoting old plans…", Sam, Sales out of sync',
  "What studies suggest",
  "Less overconfidence before you commit.",
  "More reasons raised than in a normal review.",
  "Not shown yet",
  "That pre-mortems improve outcomes.",
  "A bare list can invite excuses.",
  "So the tool leans toward causes you control, and won't close a top risk without an owner.",
  "Before we go to print",
  "Six things a pre-mortem needs.",
  "We check each with you.",
  "Not committed yet",
  "Once it’s announced, people defend it instead of questioning it.",
  "Checked first, on your decision",
  "Concrete enough to fail",
  "A name, one sentence on the decision, what success looks like, and an edition date.",
  "Checked first, on your decision",
  "Time left to act",
  "Run it at least two weeks before you commit, so fixes can land.",
  "Checked first, on your decision",
  "The right room",
  "4–6 contributors who know the plan, including one who’ll disagree.",
  "Checked when you test the room",
  "A neutral facilitator",
  "Not you, and not a contributor. They keep time.",
  "Checked when you assign roles",
  "An owner who goes last",
  "You hear every piece before you speak, and don’t rebut.",
  "You agree to it when you sign up",
  "Start with the first three. About five minutes.",
  "Name the plan and describe the decision; we check as you type. No account until you save.",
  "Test your decision",
  "Pre-Mortem · early alpha · Tanamá Consulting",
  "Based on Klein (2007); Veinott, Klein & Wiggins (2010); Gandhi et al. (2021)",
];

function accentFilled(container: HTMLElement): string[] {
  return [...container.querySelectorAll(".ae-btn-primary")].map((el) => el.textContent ?? "");
}

// The pitch

test("the front door is the pitch, with every line of its copy in order", () => {
  const { container, fetch } = renderAt("/");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "The plan failed. Everyone had a piece of why.",
  );
  expectInOrder(container.textContent ?? "", PITCH_COPY);
  expect(screen.getByRole("navigation", { name: "Site" })).toBeInTheDocument();
  expect(screen.getByText("The Advance Edition").closest(".ae-masthead")).not.toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

test("the pitch links to how it works, sign-in and the decision", () => {
  renderAt("/");
  const how = screen.getAllByRole("link", { name: /^How it works/ });
  expect(how.map((a) => a.getAttribute("href"))).toEqual(["/how-it-works/", "/how-it-works/steps/", "/how-it-works/"]);
  for (const a of how) expect(a).toHaveClass("ae-btn", "ae-btn-secondary");
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in/");
  expect(screen.getByRole("link", { name: "Sign in" })).not.toHaveClass("ae-btn");
  const tests = screen.getAllByRole("link", { name: /^Test your decision/ });
  expect(tests).toHaveLength(3);
  for (const a of tests) expect(a).toHaveAttribute("href", "/story/");
});

test("on the pitch only Test your decision is filled with the accent", () => {
  const { container } = renderAt("/");
  expect(accentFilled(container)).toEqual(["Test your decision→", "Test your decision→"]);
});

test("an address the app doesn't know shows the pitch", () => {
  for (const path of ["/story/", "/sign-in/", "/home/", "/pre-mortems/3/", "/nowhere"]) {
    const { unmount } = renderAt(path);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The plan failed.");
    unmount();
  }
});

// How it works, in full

test("how it works tells the whole method, in order, with both fixed sentences", () => {
  const { container, fetch } = renderAt("/how-it-works/");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The method, in full.");
  expectInOrder(container.textContent ?? "", HOW_COPY);
  expect(screen.getByText("Unshared notes are deleted after the sharing round. Only the count is kept.")).toBeVisible();
  expect(screen.getByText("Each of you may hold a piece of why.", { exact: false })).toBeVisible();
  for (const label of ["Site", "On this page", "Session flow"]) {
    expect(screen.getByRole(label === "Session flow" ? "list" : "navigation", { name: label })).toBeInTheDocument();
  }
  expect(screen.getByRole("complementary", { name: "Pull quote" })).not.toHaveTextContent("Marcus said");
  expect(screen.getByRole("figure", { name: "The failure headline your contributors see" })).toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});

test("the example headline is the app's own headline component", () => {
  renderAt("/how-it-works/");
  const headline = screen.getByText("Usage-based pricing launch fails");
  expect(headline).toHaveClass("ae-headline-text");
});

test("the contents list jumps to each section, and the site bar marks this page", () => {
  renderAt("/how-it-works/");
  const toc = within(screen.getByRole("navigation", { name: "On this page" })).getAllByRole("link");
  for (const link of toc) {
    const id = (link.getAttribute("href") ?? "").replace(/^#/, "");
    expect(document.getElementById(id), link.textContent ?? "").not.toBeNull();
  }
  expect(toc.map((a) => a.getAttribute("href"))).toEqual(["#how", "#breaks", "#session", "#privacy", "#keep"]);
  const site = within(screen.getByRole("navigation", { name: "Site" }));
  const here = site.getByRole("link", { name: "How it works" });
  expect(here).toHaveAttribute("aria-current", "page");
  expect(here).not.toHaveClass("ae-btn");
  expect(site.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "#privacy");
  expect(site.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in/");
  expect(screen.getByRole("link", { name: "← Front page" })).toHaveAttribute("href", "/");
});

test("on how it works only Test your decision is filled with the accent", () => {
  const { container } = renderAt("/how-it-works/");
  expect(accentFilled(container)).toEqual(["Test your decision→"]);
});

test("a deep link to a section scrolls to it", () => {
  const scrolled: string[] = [];
  const original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this.id);
  };
  try {
    renderAt("/how-it-works/#privacy");
    expect(scrolled).toEqual(["privacy"]);
  } finally {
    Element.prototype.scrollIntoView = original;
  }
});

// Small screens

test("every text link on the public pages is at least the touch minimum tall", () => {
  const link = cssRules(stylesCss).find((r) => r.selector === ".site-link");
  expect(link?.body).toContain("min-height: var(--touch-min);");
  expect(link?.body).toContain("display: inline-flex;");
  for (const path of ["/", "/how-it-works/"]) {
    const { container, unmount } = renderAt(path);
    for (const a of container.querySelectorAll("a")) {
      expect(a.matches(".site-link, .ae-btn"), a.textContent ?? "").toBe(true);
    }
    unmount();
  }
});
