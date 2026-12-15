import type { ConsoleClosing, ConsoleState, Metrics, Totals } from "../../api";
import { TOO_FEW } from "../../edition";
import { Button, Kicker } from "../../ui";
import { CSV_COLUMNS, csvRows } from "./csv";

export const RATINGS = "Private ratings · totals only";
export const SEALED = "Totals stay sealed until the edition prints. You never see individual answers.";

/** A total's figure over its captions; a caption that is null is left out. */
function Stat({ label, figure, captions }: { label: string; figure: string; captions: (string | null)[] }) {
  return (
    <div className="stat">
      <span className="label">{label}</span>
      <span className="stat-figure">{figure}</span>
      {captions.map((caption) => caption !== null && <span key={caption} className="hint">{caption}</span>)}
    </div>
  );
}

/** The shift in points, signed: "−19 pts", "+4 pts", "0 pts". */
export function shiftPoints(shift: number): string {
  const sign = shift < 0 ? "−" : shift > 0 ? "+" : "";
  return `${sign}${Math.abs(shift)} pts`;
}

function confidenceFigure({ before, after, scale }: NonNullable<Totals["confidence"]>): string {
  const unit = scale === 100 ? "%" : "";
  return `${before}${unit} → ${after}${unit}`;
}

export function saidFigure(said: NonNullable<Totals["said_everything"]>): string {
  return said.average === null ? `${said.yes} of ${said.of} said yes` : `${said.average} / 5`;
}

/** Before print, how many have answered each private question; never what. */
export function RatingsSealed({ closing }: { closing: ConsoleClosing }) {
  return (
    <section aria-label={RATINGS}>
      <Kicker tone="dim">{RATINGS}</Kicker>
      <ul className="rows">
        <li>
          <span>Confidence</span>
          <span>
            {closing.confidence_in}/{closing.confidence_of} in
          </span>
        </li>
        <li>
          <span>Said everything?</span>
          <span>
            {closing.said_in}/{closing.said_of} in
          </span>
        </li>
      </ul>
      <p className="hint">{SEALED}</p>
    </section>
  );
}

/** After print, the room's totals: the confidence shift, "Said everything?" and new voices. */
export function RatingsTotals({ totals, metrics }: { totals: Totals; metrics: Metrics | null }) {
  const { confidence, said_everything: said } = totals;
  const voices = metrics?.new_voices ?? null;
  return (
    <section aria-label={RATINGS}>
      <Kicker tone="dim">{RATINGS}</Kicker>
      <div className="stats">
        <Stat
          label="Confidence"
          figure={confidence ? confidenceFigure(confidence) : TOO_FEW}
          captions={[
            confidence?.shift != null ? shiftPoints(confidence.shift) : null,
            confidence?.of != null ? `Before and after from ${confidence.of}` : null,
          ]}
        />
        <Stat
          label="Said everything?"
          figure={said ? saidFigure(said) : TOO_FEW}
          captions={[
            said?.average != null
              ? `“Did you say everything you wanted to say?” · average of ${said.of}`
              : null,
          ]}
        />
        <Stat
          label="New voices"
          figure={voices ? `${voices.raised} / ${voices.of}` : TOO_FEW}
          captions={["Contributors who raised a reason the owner hadn't"]}
        />
      </div>
    </section>
  );
}

/** The export's columns and row count, with the action that downloads it. */
export function ExportPreview({ state, onExport }: { state: ConsoleState; onExport: () => void }) {
  const rows = csvRows(state).length;
  return (
    <section aria-label="CSV export · preview">
      <Kicker tone="dim">CSV export · preview</Kicker>
      <p className="hint">
        One row per item · {rows} {rows === 1 ? "row" : "rows"}
      </p>
      <ul className="csv-columns" aria-label="Columns">
        {CSV_COLUMNS.map((column) => (
          <li key={column}>
            <code>{column}</code>
          </li>
        ))}
      </ul>
      <Button variant="primary" onClick={onExport}>
        Export CSV
      </Button>
    </section>
  );
}
