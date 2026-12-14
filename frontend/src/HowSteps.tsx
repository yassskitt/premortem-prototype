import { useState } from "react";

import { HOW, SiteBar, START } from "./Pitch";
import { Button, Headline } from "./ui";

const CHAPTERS = [
  "The method",
  "Why it breaks",
  "Press day",
  "On and off the record",
  "What you keep",
  "Before we go to print",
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

const PHASES = [
  {
    name: "Off the record",
    sub: "Everyone writes alone, in silence, on their own phone.",
    time: "About 5 minutes",
    rule: "No talking. Nobody sees anyone else’s notes.",
    why: "Protects independent judgment before anyone anchors.",
  },
  {
    name: "On the record",
    sub: "Each person shares one piece at a time, by name. The owner goes last.",
    time: "About 15 minutes",
    rule: "Replies locked until the round ends.",
    why: "A fair hearing, even for the uncomfortable piece.",
  },
  {
    name: "Putting it together",
    sub: "Group the pieces that tell the same story. Then the AI suggests what’s missing.",
    time: "About 10 minutes",
    rule: "The AI speaks after your team, never before.",
    why: "Its wording stays a suggested edit until a named person accepts it.",
  },
  {
    name: "Choosing the lead",
    sub: "Three votes each, on phones, hidden until everyone’s in.",
    time: "About 3 minutes",
    rule: "Tallies stay hidden from everyone, the facilitator included.",
    why: "Nobody votes with the crowd.",
  },
  {
    name: "The correction",
    sub: "The top items each get a fix, an owner and a sign to watch.",
    time: "About 15 minutes",
    rule: "No top item closes without an owner.",
    why: "The list leaves the room as work, not a document.",
  },
  {
    name: "Corrected edition",
    sub: "The failure headline is struck through. The owner makes the call: proceed, modify or reconsider.",
    time: "About 5 minutes",
    rule: "Confidence shows only as a room total.",
    why: "Shows whether the room moved, without exposing anyone.",
  },
];

const NOTES = [
  "We launched before finance could forecast invoices.",
  "Metering numbers didn’t match what customers saw.",
  "The date feels political, and nobody will say so.",
];

const KEEP = [
  ["The correction", "Top risks, each with a fix, an owner and a sign to watch."],
  ["A watch list", "Everything below the top three."],
  ["Your call", "Proceed, modify or reconsider, on the record."],
  ["Next editions", "Follow-up at two weeks, go/no-go two weeks before you commit, and edition day."],
  ["A CSV", "One row per shared reason."],
] as const;

const STATS = [
  { value: "71 → 52", label: "Confidence, before and after", read: "The room took the headline seriously.", pct: 52 },
  { value: "3.8 / 5", label: "“Said everything?”", read: "And one person still answered low.", pct: 76 },
  { value: "5 of 5", label: "Raised a new piece", read: "Everyone raised something the owner hadn’t.", pct: 100 },
];

const CRITERIA = [
  {
    name: "Not committed yet",
    why: "Once it’s announced, people defend it instead of questioning it.",
    when: "Checked first, on your decision",
  },
  {
    name: "Concrete enough to fail",
    why: "A name, one sentence on the decision, what success looks like, an edition date.",
    when: "Checked first, on your decision",
  },
  {
    name: "Time left to act",
    why: "At least two weeks before you commit, so fixes can land.",
    when: "Checked first, on your decision",
  },
  {
    name: "The right room",
    why: "4–6 people who know the plan, including one who’ll disagree.",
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

/** What the room learns after the sharing round, given how many notes stayed off the record. */
export function afterRound(unshared: number): string {
  if (unshared === 0) return "Everything was shared. Nothing to delete.";
  const one = unshared === 1;
  return (
    `${unshared}${one ? " unshared note is" : " unshared notes are"} deleted. ` +
    `The room only learns that ${unshared}${one ? " note stayed" : " notes stayed"} off the record.`
  );
}

export function readyLine(ticked: number): string {
  if (ticked === CRITERIA.length) return "Ready to print.";
  if (ticked === 0) return "Not sure yet? That’s what the test is for.";
  return `${ticked} of 6 already true.`;
}

function toggled(list: boolean[], i: number): boolean[] {
  return list.map((v, j) => (j === i ? !v : v));
}

function Heading({ n, title, em, id }: { n: number; title: string; em: string; id: string }) {
  return (
    <>
      <span className="steps-kicker">
        {n} · {n === 2 ? "Why it breaks by hand" : CHAPTERS[n - 1]}
      </span>
      <h1 id={id} className="steps-h1">
        {title} <em>{em}</em>
      </h1>
    </>
  );
}

type Frame = "soft" | "fail";

function Method({ frame, setFrame }: { frame: Frame; setFrame: (f: Frame) => void }) {
  return (
    <section aria-labelledby="c1" className="steps-method">
      <div className="steps-stack steps-rise steps-wide">
        <Heading n={1} id="c1" title="Start from the headline." em="Then ask why." />
        <p className="steps-standfirst">
          In a normal review, a doubt can sound like an attack. A pre-mortem says the plan already failed, so naming a
          cause is putting a piece in place.
        </p>
        <div role="group" aria-label="Try the frame" className="steps-row">
          <Button
            variant={frame === "soft" ? "solid" : "secondary"}
            aria-pressed={frame === "soft"}
            onClick={() => setFrame("soft")}
          >
            “What could go wrong?”
          </Button>
          <Button
            variant={frame === "fail" ? "solid" : "secondary"}
            aria-pressed={frame === "fail"}
            onClick={() => setFrame("fail")}
          >
            “It failed. Why?”
          </Button>
        </div>
        <span className="steps-dim">Try both. Based on Klein (2007).</span>
      </div>
      <div className="steps-wide">
        {frame === "soft" ? (
          <div key="soft" className="steps-soft steps-stamp">
            <span className="steps-label">A normal review</span>
            <span className="steps-soft-question">Any risks we should think about?</span>
            <span className="steps-dim">
              Hypothetical, future tense. Doubts arrive one at a time and sound like objections. Most stay unsaid.
            </span>
          </div>
        ) : (
          <div key="fail" className="steps-card steps-stamp">
            <span className="steps-card-head">
              <span className="steps-card-paper">The Advance Edition</span>
              <span className="steps-dim">Thursday, April 1, 2027</span>
            </span>
            <Headline
              name="Usage-based pricing launch"
              line="It's April. It failed. Each of you may hold a piece of why."
              as="p"
            />
            <span className="steps-card-foot">Locked, past tense. Built from your plan's name and edition date.</span>
          </div>
        )}
      </div>
    </section>
  );
}

function Breaks({ open, setOpen }: { open: boolean[]; setOpen: (o: boolean[]) => void }) {
  return (
    <section aria-labelledby="c2" className="steps-section">
      <div className="steps-stack steps-rise">
        <Heading n={2} id="c2" title="Four ways the pieces" em="stay apart." />
        <p className="steps-lede">Tap each one to see what the tool does about it.</p>
      </div>
      <div className="steps-breaks">
        {BREAKS.map((b, i) => (
          <button
            key={b.title}
            type="button"
            aria-expanded={open[i]}
            onClick={() => setOpen(toggled(open, i))}
            className="steps-break steps-rise"
            style={{ animationDelay: `${120 + 80 * i}ms` }}
          >
            <span className="steps-break-number">{String(i + 1).padStart(2, "0")}</span>
            <span className="steps-break-title">{b.title}</span>
            <span className="steps-body">{b.body}</span>
            {open[i] ? (
              <span className="steps-fix steps-rise">
                <span className="steps-label">The tool</span>
                <span className="steps-strong">{b.fix}</span>
              </span>
            ) : (
              <span className="steps-hint">See the fix +</span>
            )}
          </button>
        ))}
      </div>
      <span className="steps-dim">{open.filter(Boolean).length} of 4 opened</span>
    </section>
  );
}

function PressDay({ phase, setPhase }: { phase: number; setPhase: (p: number) => void }) {
  const ph = PHASES[phase] as (typeof PHASES)[number];
  const first = phase === 0;
  const last = phase === PHASES.length - 1;
  return (
    <section aria-labelledby="c3" className="steps-section">
      <div className="steps-stack steps-rise">
        <Heading n={3} id="c3" title="Under an hour." em="Everyone on their phones." />
        <p className="steps-lede">
          A neutral facilitator keeps time on one shared screen. The tool holds the rules. Step through the session.
        </p>
      </div>
      <div className="steps-phase-track">
        <div aria-hidden="true" className="steps-phase-bar">
          <span style={{ width: `${Math.round(((phase + 1) / PHASES.length) * 100)}%` }} />
        </div>
        <ol aria-label="Session phases" className="steps-phases">
          {PHASES.map((p, i) => (
            <li key={p.name}>
              <button
                type="button"
                aria-current={i === phase ? "step" : undefined}
                onClick={() => setPhase(i)}
                className={i <= phase ? "steps-phase steps-phase-reached" : "steps-phase"}
              >
                <span className="steps-phase-number">{String(i + 1).padStart(2, "0")}</span>
                <span className="steps-phase-name">{p.name}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div key={phase} className="steps-phase-detail steps-rise">
        <div className="steps-stack steps-phase-text">
          <span className="steps-phase-title">{ph.name}</span>
          <span className="steps-phase-sub">{ph.sub}</span>
          <span className="steps-dim">{ph.time}</span>
        </div>
        <div className="steps-rule">
          <span className="steps-label">The rule here</span>
          <span className="steps-strong">{ph.rule}</span>
          <span className="steps-small">{ph.why}</span>
        </div>
      </div>
      <div className="steps-row">
        <Button aria-disabled={first} onClick={() => !first && setPhase(phase - 1)}>
          ← Phase
        </Button>
        <Button aria-disabled={last} onClick={() => !last && setPhase(phase + 1)}>
          Phase →
        </Button>
      </div>
    </section>
  );
}

function Record({ shared, setShared }: { shared: boolean[]; setShared: (s: boolean[]) => void }) {
  const onRecord = NOTES.filter((_, i) => shared[i]);
  return (
    <section aria-labelledby="c4" className="steps-section">
      <div className="steps-stack steps-rise">
        <Heading n={4} id="c4" title="What you share is named." em="What you don't is deleted." />
        <p className="steps-lede">These are Priya's notes, written alone on her phone. Choose which she shares.</p>
      </div>
      <div className="steps-split">
        <div className="steps-column steps-wide">
          <span className="steps-label steps-column-head">Off the record · only Priya sees these</span>
          {NOTES.map((text, i) => (
            <div key={text} className={shared[i] ? "steps-note steps-note-shared" : "steps-note"}>
              <span className="steps-note-text">“{text}”</span>
              <Button
                variant={shared[i] ? "secondary" : "solid"}
                aria-pressed={shared[i]}
                onClick={() => setShared(toggled(shared, i))}
              >
                {shared[i] ? "✓ Shared" : "Share"}
              </Button>
            </div>
          ))}
        </div>
        <div className="steps-column steps-wide">
          <span className="steps-label steps-column-head steps-on-record">On the record · the room sees</span>
          {onRecord.map((text) => (
            <div key={text} className="steps-shared steps-rise">
              <span className="steps-note-text">“{text}”</span>
              <span className="steps-strong steps-small">Priya Raman</span>
            </div>
          ))}
          {onRecord.length === 0 && <span className="steps-dim steps-none">Nothing shared yet.</span>}
          <div className="steps-after">
            <span className="steps-strong">After the sharing round</span>
            <span className="steps-body">{afterRound(NOTES.length - onRecord.length)}</span>
            <span className="steps-dim steps-small">
              Unshared notes are deleted after the sharing round. Only the count is kept.
            </span>
          </div>
        </div>
      </div>
      <span className="steps-dim">
        The owner shares last. Confidence and “said everything?” only ever show as room totals, with 4 or more people.
      </span>
    </section>
  );
}

function Keep() {
  return (
    <section aria-labelledby="c5" className="steps-section">
      <div className="steps-stack steps-rise">
        <Heading n={5} id="c5" title="A correction," em="and a sign people could say it." />
      </div>
      <div className="steps-split">
        <div className="steps-wide steps-keep">
          <Headline
            name="Usage-based pricing launch"
            revised="Plan revised before launch"
            as="p"
            size="sm"
            className="steps-keep-headline steps-stamp"
          />
          {KEEP.map(([what, detail], i) => (
            <div key={what} className="steps-keep-row steps-rise" style={{ animationDelay: `${300 + 90 * i}ms` }}>
              <span className="steps-strong">{what}</span>
              <span className="steps-body">{detail}</span>
            </div>
          ))}
        </div>
        <div className="steps-column steps-stats">
          <span className="steps-label steps-column-head">From the example session · totals only</span>
          {STATS.map((s, i) => (
            <div key={s.label} className="steps-stack">
              <span className="steps-stat-line">
                <span className="steps-stat">{s.value}</span>
                <span className="steps-small">{s.label}</span>
              </span>
              <span aria-hidden="true" className="steps-stat-bar">
                <span className="steps-grow" style={{ width: `${s.pct}%`, animationDelay: `${300 + 150 * i}ms` }} />
              </span>
              <span className="steps-dim">{s.read}</span>
            </div>
          ))}
          <span className="steps-dim steps-small">
            Whether these numbers track what people felt is part of what the alpha is testing. Nothing is emailed; only
            you and your facilitator see your pre-mortems.
          </span>
        </div>
      </div>
    </section>
  );
}

function Ready({ ready, setReady }: { ready: boolean[]; setReady: (r: boolean[]) => void }) {
  return (
    <section aria-labelledby="c6" className="steps-section">
      <div className="steps-stack steps-rise">
        <Heading n={6} id="c6" title="Six things a pre-mortem needs." em="Is your decision ready?" />
        <p className="steps-lede">Tick what's already true. We check each one with you as you go.</p>
      </div>
      <div className="steps-criteria">
        {CRITERIA.map((k, i) => (
          <button
            key={k.name}
            type="button"
            role="checkbox"
            aria-checked={ready[i]}
            onClick={() => setReady(toggled(ready, i))}
            className="steps-criterion steps-rise"
            style={{ animationDelay: `${120 + 60 * i}ms` }}
          >
            <span aria-hidden="true" className="steps-box">
              {ready[i] ? "✓" : ""}
            </span>
            <span className="steps-stack">
              <span className="steps-criterion-name">
                {i + 1} · {k.name}
              </span>
              <span className="steps-small">{k.why}</span>
              <span className="steps-when">{k.when}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="steps-close">
        <span className="steps-stack">
          <span className="steps-ready">{readyLine(ready.filter(Boolean).length)}</span>
          <span className="steps-body">Start with the first three. About five minutes, no account until you save.</span>
        </span>
        <Button variant="primary" arrow href={START}>
          Test your decision
        </Button>
      </div>
    </section>
  );
}

/** How it works, step by step: the method's key moves, one chapter at a time. Nothing is stored. */
export function HowSteps() {
  const [step, setStep] = useState(0);
  const [frame, setFrame] = useState<Frame>("fail");
  const [open, setOpen] = useState([false, false, false, false]);
  const [phase, setPhase] = useState(0);
  const [shared, setShared] = useState([true, false, false]);
  const [ready, setReady] = useState(CRITERIA.map(() => false));

  const first = step === 0;
  const last = step === CHAPTERS.length - 1;
  const chapter = [
    <Method key="method" frame={frame} setFrame={setFrame} />,
    <Breaks key="breaks" open={open} setOpen={setOpen} />,
    <PressDay key="press" phase={phase} setPhase={setPhase} />,
    <Record key="record" shared={shared} setShared={setShared} />,
    <Keep key="keep" />,
    <Ready key="ready" ready={ready} setReady={setReady} />,
  ][step];

  return (
    <div className="site">
      <SiteBar here="steps" />
      <div className="steps-top">
        <div className="steps-bar">
          <a href="/" className="site-link steps-back">
            ← Front page
          </a>
          <span className="steps-bar-title">How it works</span>
          <span className="steps-dim steps-count">{step + 1} of 6</span>
        </div>
        <ol aria-label="Chapters" className="steps-chapters">
          {CHAPTERS.map((name, i) => (
            <li key={name}>
              <button
                type="button"
                aria-current={i === step ? "step" : undefined}
                onClick={() => setStep(i)}
                className={i < step ? "steps-chapter steps-chapter-done" : "steps-chapter"}
              >
                <span className="steps-chapter-number">{i + 1}</span>
                <span className="steps-chapter-name">{name}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <main className="steps-main">{chapter}</main>
      <footer className="steps-foot">
        <div className="steps-nav">
          <Button aria-disabled={first} onClick={() => !first && setStep(step - 1)}>
            ← {first ? "Back" : CHAPTERS[step - 1]}
          </Button>
          <span aria-hidden="true" className="steps-dots">
            {CHAPTERS.map((name, i) => (
              <span
                key={name}
                className={i === step ? "steps-dot steps-dot-current" : i < step ? "steps-dot steps-dot-done" : "steps-dot"}
              />
            ))}
          </span>
          <Button variant={last ? "secondary" : "solid"} onClick={() => setStep(last ? 0 : step + 1)}>
            {last ? "Start over" : CHAPTERS[step + 1]} →
          </Button>
        </div>
        <span className="steps-cite">
          Based on Klein (2007); Veinott, Klein &amp; Wiggins (2010); Gandhi et al. (2021).{" "}
          <a href={HOW} className="site-link steps-cite-link">
            Read it all on one page
          </a>
        </span>
      </footer>
    </div>
  );
}
