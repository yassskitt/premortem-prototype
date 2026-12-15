import type { Closing, Totals } from "../../api";
import { CallMade, TOO_FEW } from "../../edition";
import { Kicker, Title } from "../../ui";
import type { ScreenViewProps } from "../types";
import { saidFigure } from "./Record";

/** One big figure over what it measures. */
function DeckStat({ figure, label }: { figure: string; label: string }) {
  return (
    <div className="stat">
      <span className="stat-figure">{figure}</span>
      <span className="label">{label}</span>
    </div>
  );
}

/** The room's totals as the screen shows them, and how many answered, never who. */
function TotalsDeck({ totals }: { totals: Totals }) {
  const { confidence, said_everything: said } = totals;
  return (
    <section aria-label="The room · totals only">
      <Kicker tone="dim">The room · totals only</Kicker>
      <div className="stats">
        <DeckStat
          figure={confidence ? `${confidence.before} → ${confidence.after}` : TOO_FEW}
          label="Confidence, before and after"
        />
        <DeckStat
          figure={said ? saidFigure(said) : TOO_FEW}
          label="Did you say everything you wanted to?"
        />
      </div>
      {said?.asked != null && (
        <p className="hint">
          {said.of} of {said.asked} answered. Individual answers aren't shown or exported.
        </p>
      )}
    </section>
  );
}

/** The owner's call, by name, and what has gone with the session. */
function OwnersCallPanel({ closing }: { closing: Closing }) {
  const heading = closing.owner_name ? `${closing.owner_name}'s call` : "The owner's call";
  return (
    <section className="ae-paper" aria-label={heading}>
      <Kicker tone="dim">{heading}</Kicker>
      <CallMade call={closing.call} />
      <p className="hint">Off the record, now gone.</p>
      <p className="hint">Unshared notes have been deleted.</p>
    </section>
  );
}

/** Corrected edition (10) on the screen: its name until print, then, under the edition, the
 * room's totals and the owner's call. */
export function CorrectedEditionScreen({ state }: ScreenViewProps) {
  const closing = state.closing!;
  if (!closing.printed) {
    return (
      <>
        <Kicker>Phase {state.phase.code}</Kicker>
        <Title size="lg">{state.phase.name}</Title>
      </>
    );
  }
  return (
    <div className="columns">
      {closing.totals && <TotalsDeck totals={closing.totals} />}
      <OwnersCallPanel closing={closing} />
    </div>
  );
}
