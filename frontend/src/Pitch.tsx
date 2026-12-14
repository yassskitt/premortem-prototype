import { useEffect } from "react";

import { Button, Headline, Kicker, Masthead } from "./ui";

/** Where "Test your decision" starts the owner's story. */
export const START = "/story/";
export const HOW = "/how-it-works/";
export const HOW_STEPS = "/how-it-works/steps/";

/** The site bar. On a How it works page, "How it works" is the current page's text link. */
export function SiteBar({ here }: { here?: "how" | "steps" }) {
  const brand = (
    <>
      Pre-Mortem <span className="site-dim">· early alpha</span>
    </>
  );
  return (
    <header className="site-bar">
      {here ? (
        <a href="/" className="site-link">
          {brand}
        </a>
      ) : (
        <span>{brand}</span>
      )}
      <nav aria-label="Site" className="site-nav">
        {here ? (
          <a href={here === "how" ? HOW : HOW_STEPS} aria-current="page" className="site-link site-current">
            How it works
          </a>
        ) : (
          <Button href={HOW}>How it works</Button>
        )}
        {here === "how" && (
          <a href="#privacy" className="site-link">
            Privacy
          </a>
        )}
        <a href="/sign-in/" className="site-link">
          Sign in
        </a>
        <Button variant="solid" href={START}>
          Test your decision
        </Button>
      </nav>
    </header>
  );
}

function SiteFooter({ children }: { children: [string, string] }) {
  return (
    <footer className="site-foot">
      <span>{children[0]}</span>
      <span>{children[1]}</span>
    </footer>
  );
}

const STEPS = [
  { title: "Assume it failed.", body: "Your team reads the headline from a few months ahead." },
  { title: "Bring the pieces.", body: "Everyone writes alone, then shares in turn. You go last." },
  { title: "Fix what matters.", body: "The top risks leave with a fix and an owner." },
];

const NEEDS = [
  { name: "Not committed yet", why: "Once announced, people defend it." },
  { name: "Concrete enough to fail", why: "A clear decision, success and date." },
  { name: "Time left to act", why: "At least two weeks before you commit." },
  { name: "The right room", why: "4–6 people, one who’ll disagree." },
  { name: "A neutral facilitator", why: "Not you, not a contributor." },
  { name: "You go last", why: "Hear every piece before you speak." },
];

/** The front door: what a pre-mortem is, and the way into testing a decision. */
export function Pitch() {
  return (
    <div className="site">
      <SiteBar />
      <main className="site-main">
        <div>
          <Masthead date="Dated the day it might fail" className="site-masthead" />
          <section aria-labelledby="s-hero" className="pitch-hero">
            <h1 id="s-hero" className="pitch-title">
              The plan failed. <em>Everyone had a piece of why.</em>
            </h1>
            <p className="site-standfirst">
              Put the pieces together before you commit, while you can still change the plan.
            </p>
            <div className="site-actions">
              <Button variant="primary" arrow href={START}>
                Test your decision
              </Button>
              <Button href={HOW_STEPS} className="site-big">
                How it works
              </Button>
              <span className="site-note">Free during alpha. No account until you save.</span>
            </div>
          </section>
        </div>

        <section aria-labelledby="s-how" className="site-section">
          <h2 id="s-how" className="ae-kicker">
            How it works · under an hour
          </h2>
          <ol className="site-columns site-heavy">
            {STEPS.map((s, i) => (
              <li key={s.title} className="site-column">
                <span className="site-number pitch-step-number">{i + 1}</span>
                <span className="pitch-step-title">{s.title}</span>
                <span className="site-body">{s.body}</span>
              </li>
            ))}
          </ol>
          <p className="site-body">
            <b className="site-ink">Off the record stays off.</b> Unshared notes are deleted after the sharing round.
            Room results are totals only.
          </p>
          <Button href={HOW} arrow className="site-start">
            How it works, in full
          </Button>
        </section>

        <section aria-labelledby="s-needs" className="site-section">
          <h2 id="s-needs" className="ae-kicker">
            What your decision needs · we check each one
          </h2>
          <ol className="site-criteria site-heavy">
            {NEEDS.map((k, i) => (
              <li key={k.name}>
                <span className="site-number">{i + 1}</span>
                <span className="site-stack">
                  <span className="site-criterion">{k.name}</span>
                  <span className="site-small">{k.why}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="s-start" className="site-close">
          <span className="site-stack">
            <h2 id="s-start" className="site-close-title">
              Start with the first three.
            </h2>
            <span className="site-note">About five minutes.</span>
          </span>
          <Button variant="primary" arrow href={START}>
            Test your decision
          </Button>
        </section>
      </main>
      <SiteFooter>{["Pre-Mortem · early alpha", "Klein's pre-mortem method (HBR, 2007)"]}</SiteFooter>
    </div>
  );
}

const SOURCES = [
  { name: "Gary Klein", note: "Harvard Business Review, 2007. The method as designed." },
  { name: "Daniel Kahneman", note: "Called it one of the most useful checks on overconfidence." },
  {
    name: "About 30% more reasons",
    note: "From imagining it already happened, in one study. Mitchell, Russo & Pennington, 1989.",
  },
];

const BREAKS = [
  {
    title: "The frame gets softened",
    body: "“What could go wrong?” instead of “it failed,” and the effect is gone.",
    fix: "The headline is locked, past tense.",
  },
  {
    title: "The senior voice goes first",
    body: "Everyone else anchors to it.",
    fix: "Off the record first; the owner goes last.",
  },
  {
    title: "The owner gets defensive",
    body: "A rebuttal mid-share, and the room reads the signal.",
    fix: "Replies locked while others are on the record.",
  },
  { title: "The list gets shelved", body: "Made, admired, never acted on.", fix: "No top risk closes without an owner." },
];

const FLOW = [
  ["Off the record", "Write alone, in silence"],
  ["On the record", "Share in turn, by name"],
  ["Putting it together", "Group the pieces; AI suggests after"],
  ["Choosing the lead", "Three votes each, hidden"],
  ["The correction", "A fix and an owner on each"],
  ["Corrected edition", "The owner’s call"],
] as const;

const RULES = [
  ["Headline locked, past tense", "An honest frame"],
  ["Off the record first, owner last", "Independent judgment"],
  ["Replies locked while others share", "A fair hearing"],
  ["No top risk closes without an owner", "Follow-through"],
] as const;

const RECORD = [
  {
    label: "Off the record",
    lead: "Everyone writes alone, on their own phone. Nobody else sees those notes.",
    note: "Unshared notes are deleted after the sharing round. Only the count is kept.",
  },
  {
    label: "On the record",
    lead: "Each person shares in turn, by name. The owner goes last.",
    note: "With failure a given, naming a cause is a piece of the story, not an attack.",
  },
  {
    label: "Totals only",
    lead: "Confidence and “said everything?” are shown only as room totals, with 4 or more people.",
    note: "Never per person, never exported.",
  },
];

const STATS = [
  { value: "71 → 52", unit: "", label: "Confidence, before and after", read: "The room took the headline seriously." },
  { value: "3.8", unit: " / 5", label: "“Said everything?”", read: "And one person still answered low." },
  { value: "5", unit: " of 5", label: "New pieces", read: "Everyone raised something the owner hadn’t." },
];

const KEEP = [
  ["The correction", "Top risks, each with a fix, an owner and a sign to watch."],
  ["A watch list", "Everything below the top three."],
  ["Your call, on the record", "Proceed, modify or reconsider."],
  ["Next editions", "Follow-up at two weeks, go/no-go two weeks before you commit, and edition day."],
  ["A CSV", "One row per shared reason."],
] as const;

const CRITERIA = [
  {
    name: "Not committed yet",
    why: "Once it’s announced, people defend it instead of questioning it.",
    when: "Checked first, on your decision",
  },
  {
    name: "Concrete enough to fail",
    why: "A name, one sentence on the decision, what success looks like, and an edition date.",
    when: "Checked first, on your decision",
  },
  {
    name: "Time left to act",
    why: "Run it at least two weeks before you commit, so fixes can land.",
    when: "Checked first, on your decision",
  },
  {
    name: "The right room",
    why: "4–6 contributors who know the plan, including one who’ll disagree.",
    when: "Checked when you test the room",
  },
  {
    name: "A neutral facilitator",
    why: "Not you, and not a contributor. They keep time.",
    when: "Checked when you assign roles",
  },
  {
    name: "An owner who goes last",
    why: "You hear every piece before you speak, and don’t rebut.",
    when: "You agree to it when you sign up",
  },
];

/** How it works, in full: the whole method on one page. */
export function HowItWorks() {
  // The page renders after the browser has looked for the address's #anchor, so scroll to it here.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  return (
    <div className="site">
      <SiteBar here="how" />
      <main className="site-main">
        <div>
          <Masthead date="Printed in advance · Dated the day it might fail" className="site-masthead" />
          <section aria-labelledby="p-hero" className="how-hero">
            <div className="site-stack how-hero-text">
              <a href="/" className="site-link site-back">
                ← Front page
              </a>
              <Kicker>How it works</Kicker>
              <h1 id="p-hero" className="pitch-title how-title">
                The method, <em>in full.</em>
              </h1>
              <p className="site-standfirst">
                Why it works, what happens on press day, what stays private, and what you keep.
              </p>
              <nav aria-label="On this page" className="how-toc">
                <a href="#how" className="site-link">
                  The method
                </a>
                <a href="#breaks" className="site-link">
                  Why it breaks
                </a>
                <a href="#session" className="site-link">
                  Press day
                </a>
                <a href="#privacy" className="site-link">
                  On and off the record
                </a>
                <a href="#keep" className="site-link">
                  What you keep
                </a>
              </nav>
            </div>
            <aside aria-label="Pull quote" className="how-quote">
              <span aria-hidden="true" className="how-quote-mark">
                “
              </span>
              <span className="how-quote-text">
                I had the billing piece. Marcus had the accounts piece. Nobody had the whole thing until we put it on
                one page.
              </span>
              <span className="how-caption">From the example session</span>
            </aside>
          </section>
        </div>

        <section id="how" aria-labelledby="p-method" className="how-split">
          <div className="site-stack site-wide">
            <Kicker>The method</Kicker>
            <h2 id="p-method" className="how-h2">
              Start from the headline. <em>Then ask why.</em>
            </h2>
            <p className="how-lede">
              A normal review asks what <em>might</em> go wrong, and a doubt can sound like an attack. A pre-mortem says
              the plan <em>did</em> fail. Naming a cause becomes putting a piece in place.
            </p>
            <div className="site-columns how-sources">
              {SOURCES.map((s) => (
                <div key={s.name} className="site-column">
                  <span className="how-item">{s.name}</span>
                  <span className="site-small">{s.note}</span>
                </div>
              ))}
            </div>
          </div>
          <figure aria-label="The failure headline your contributors see" className="how-figure site-wide">
            <span className="how-figure-head">
              <span>The Advance Edition</span>
              <span>Thursday, April 1, 2027</span>
            </span>
            <Headline
              name="Usage-based pricing launch"
              line="It's April. It failed. Each of you may hold a piece of why."
              size="sm"
              as="p"
            />
            <figcaption className="how-figcaption">
              Locked, past tense. Built from your plan's name and edition date.
            </figcaption>
          </figure>
        </section>

        <section id="breaks" aria-labelledby="p-breaks" className="site-section">
          <Kicker>Why it breaks by hand</Kicker>
          <h2 id="p-breaks" className="how-h2">
            Four ways the pieces stay apart.
          </h2>
          <ol className="site-columns site-heavy">
            {BREAKS.map((b, i) => (
              <li key={b.title} className="site-column">
                <span className="site-number how-break-number">{String(i + 1).padStart(2, "0")}</span>
                <span className="how-item">{b.title}</span>
                <span className="site-body">{b.body}</span>
                <span className="how-fix">{b.fix}</span>
              </li>
            ))}
          </ol>
        </section>

        <section id="session" aria-labelledby="p-session" className="site-section">
          <Kicker>Press day</Kicker>
          <h2 id="p-session" className="how-h2">
            Under an hour. <em>Everyone on their phones.</em>
          </h2>
          <p className="how-lede">
            Your contributors run Klein's method start to finish. A neutral facilitator keeps time on one shared screen.
            The tool holds the rules.
          </p>
          <ol aria-label="Session flow" className="site-columns how-flow">
            {FLOW.map(([name, sub], i) => (
              <li key={name} className="site-column">
                <span className="how-flow-number">{String(i + 1).padStart(2, "0")}</span>
                <span className="how-item">{name}</span>
                <span className="how-caption-text">{sub}</span>
              </li>
            ))}
          </ol>
          <div className="how-split">
            <div className="site-wide">
              <h3 className="how-h3">Templates describe the method. This holds to it.</h3>
              {RULES.map(([rule, protects]) => (
                <div key={rule} className="how-rule">
                  <span className="site-ink">{rule}</span>
                  <span className="site-small">{protects}</span>
                </div>
              ))}
            </div>
            <div className="site-stack site-wide">
              <h3 className="how-h3">
                The AI speaks after your team. <em>Never before.</em>
              </h3>
              <span className="site-body">
                It runs once everyone has been on the record. Its wording is a suggested edit until a named person
                accepts it.
              </span>
              <div className="how-suggested">
                <span className="how-suggested-tag">Suggested edit · AI</span>
                <span className="how-item">“No metric that would pause the rollout; nobody could stop it.”</span>
                <span className="how-accepted">Accepted by Ade</span>
              </div>
            </div>
          </div>
        </section>

        <section id="privacy" aria-labelledby="p-private" className="site-section">
          <Kicker>On and off the record</Kicker>
          <h2 id="p-private" className="how-h2">
            What you share is named. <em>What you don't is deleted.</em>
          </h2>
          <div className="site-columns site-heavy how-record">
            {RECORD.map((r) => (
              <div key={r.label} className="site-column">
                <span className="how-label">{r.label}</span>
                <span className="how-item">{r.lead}</span>
                <span className="site-small">{r.note}</span>
              </div>
            ))}
          </div>
          <div className="site-stack how-stats-block">
            <h3 className="how-h3">A risk list, plus a sign of whether people felt able to say it.</h3>
            <div className="site-columns how-stats">
              {STATS.map((s) => (
                <div key={s.label} className="site-column">
                  <span className="how-stat">
                    {s.value}
                    <span className="how-stat-unit">{s.unit}</span>
                  </span>
                  <span className="site-ink site-small">{s.label}</span>
                  <span className="site-small">{s.read}</span>
                </div>
              ))}
            </div>
            <span className="how-caption-text site-dim">
              From the example session. Whether these numbers track what people felt is part of what the alpha is
              testing.
            </span>
          </div>
        </section>

        <section id="keep" aria-labelledby="p-keep" className="how-split">
          <div className="site-stack site-wide">
            <Kicker>The correction</Kicker>
            <h2 id="p-keep" className="how-h2">
              It leaves the room <em>with owners.</em>
            </h2>
            <ul className="how-keep">
              {KEEP.map(([what, detail]) => (
                <li key={what}>
                  <span className="site-ink">{what}</span>
                  <span className="site-small">{detail}</span>
                </li>
              ))}
            </ul>
            <span className="site-small site-dim">
              Nothing is emailed. Your pre-mortems are visible only to you and the facilitator you invite.
            </span>
          </div>
          <div className="site-stack site-wide">
            <div className="how-csv">
              <span className="site-ink">premortem-pricing-launch.csv</span>
              <span className="site-dim">reason_id, text, author, group</span>
              <span>R06, "Picked the date before the pilot…", Dana, Date over evidence</span>
              <span>R02, "Launched before finance could…", Priya, Bill shock</span>
              <span>R01, "Sales kept quoting old plans…", Sam, Sales out of sync</span>
            </div>
            <div className="site-columns site-heavy how-evidence">
              <div className="site-column">
                <span className="how-label site-ink">What studies suggest</span>
                <span className="site-small">Less overconfidence before you commit.</span>
                <span className="site-small">More reasons raised than in a normal review.</span>
              </div>
              <div className="site-column">
                <span className="how-label site-accent">Not shown yet</span>
                <span className="site-small">That pre-mortems improve outcomes.</span>
                <span className="site-small">A bare list can invite excuses.</span>
              </div>
            </div>
            <span className="site-small">
              So the tool leans toward causes you control, and won't close a top risk without an owner.
            </span>
          </div>
        </section>

        <section aria-labelledby="p-criteria" className="site-section how-criteria-block">
          <Kicker>Before we go to print</Kicker>
          <h2 id="p-criteria" className="how-h2">
            Six things a pre-mortem needs. <em>We check each with you.</em>
          </h2>
          <ol className="site-criteria how-criteria">
            {CRITERIA.map((k, i) => (
              <li key={k.name}>
                <span className="site-number how-criterion-number">{i + 1}</span>
                <span className="site-stack">
                  <span className="site-criterion">{k.name}</span>
                  <span className="site-small">{k.why}</span>
                  <span className="how-when">{k.when}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="site-close how-close">
            <span className="site-stack site-wide">
              <span className="how-close-title">Start with the first three. About five minutes.</span>
              <span className="site-small site-dim">
                Name the plan and describe the decision; we check as you type. No account until you save.
              </span>
            </span>
            <Button variant="primary" arrow href={START}>
              Test your decision
            </Button>
          </div>
        </section>
      </main>
      <SiteFooter>
        {[
          "Pre-Mortem · early alpha · Tanamá Consulting",
          "Based on Klein (2007); Veinott, Klein & Wiggins (2010); Gandhi et al. (2021)",
        ]}
      </SiteFooter>
    </div>
  );
}
