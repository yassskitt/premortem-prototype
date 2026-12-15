import type { Closing, ConsoleCorrectionItem, CorrectionItem, OwnersCall, Totals } from "./api";
import { Headline, Kicker, voteCount } from "./ui";

export const REVISED_HEADLINE = "Plan revised before launch";
export const PRIVACY = "Nobody sees your number. The room sees only the total.";
export const TOO_FEW = "Too few answers to show";

/** Each call's label, and the line that says what it means. */
export const CALLS: Record<OwnersCall, { label: string; line: string }> = {
  proceed: { label: "Proceed", line: "Go ahead as planned, with these fixes" },
  modify: { label: "Modify", line: "Change the plan before committing" },
  reconsider: { label: "Reconsider", line: "Step back; the plan needs rethinking" },
};

export const NO_CALL = "The owner hasn't made the call";

/** The call's label over its line, or that no call was made. */
export function CallMade({ call }: { call: OwnersCall | null }) {
  if (!call) return <p className="call">{NO_CALL}</p>;
  return (
    <>
      <p className="call">{CALLS[call].label}</p>
      <p className="hint">{CALLS[call].line}</p>
    </>
  );
}

export const FIX_LABEL = "What we'll do differently";
export const REASON_LABEL = "Why we accept this risk";

/** The label over an item's text: its fix, or the reason the risk is accepted. */
export function textLabel(item: CorrectionItem): string {
  return item.accepted ? REASON_LABEL : FIX_LABEL;
}

/** A top item's fix (or reason), owner and sign to watch, read-only. */
export function Fixes({ item, sign = ["Sign to watch", "Not yet"] }: { item: CorrectionItem; sign?: [string, string] }) {
  const [signLabel, noSign] = sign;
  const rows: [string, string, string][] = [
    [textLabel(item), item.fix, "Not yet"],
    ["Owner", item.owner, "Not yet"],
    [signLabel, item.sign, noSign],
  ];
  return (
    <dl className="fixes" aria-label={`Correction for ${item.title}`}>
      {rows.map(([label, value, empty]) => (
        <div key={label}>
          <dt className="label">{label}</dt>
          <dd>{value || <span className="hint">{empty}</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

function confidenceShift({ before, after, scale }: NonNullable<Totals["confidence"]>): string {
  const unit = scale === 100 ? "%" : "";
  return `${before}${unit} before, ${after}${unit} after`;
}

function saidEverything(said: NonNullable<Totals["said_everything"]>): string {
  return said.average === null ? `${said.yes} of ${said.of} said yes` : `${said.average} of 5`;
}

/** The room totals with the privacy sentence; each one too few answered says so. */
export function RoomTotals({ totals }: { totals: Totals }) {
  const { confidence, said_everything: said } = totals;
  return (
    <section aria-label="Room totals">
      <Kicker tone="dim">The room</Kicker>
      <ul className="rows">
        <li>
          <span>Confidence</span>
          <span>{confidence ? confidenceShift(confidence) : TOO_FEW}</span>
        </li>
        <li>
          <span>Said everything?</span>
          <span>{said ? saidEverything(said) : TOO_FEW}</span>
        </li>
      </ul>
      <p className="hint">{PRIVACY}</p>
    </section>
  );
}

interface EditionProps {
  decisionName: string;
  closing: Pick<Closing, "call" | "totals">;
  /** The console's items carry their votes, which it shows. */
  items: (CorrectionItem | ConsoleCorrectionItem)[];
  /** lg on the shared screen. */
  size?: "md" | "lg";
  /** The owner's call and the room totals; the screen shows them in their own panels. */
  withRecord?: boolean;
}

/** The corrected edition, once printed: the failure headline struck, the revised one above it,
 * the owner's call, the top items with their fixes, and the room totals. */
export function Edition({ decisionName, closing, items, size, withRecord = true }: EditionProps) {
  return (
    <article className="edition" aria-label="Corrected edition">
      <Headline name={decisionName} revised={REVISED_HEADLINE} size={size} />
      {withRecord && (
        <>
          <Kicker tone="dim">The owner's decision</Kicker>
          <CallMade call={closing.call} />
        </>
      )}
      {items.length > 0 && (
        <section aria-label="The correction">
          <Kicker tone="dim">The correction</Kicker>
          {items.map((item) => (
            <div key={item.id} className="edition-item">
              <p className="result-title">{item.title}</p>
              {"votes" in item && <p className="hint">{voteCount(item.votes)}</p>}
              <Fixes item={item} />
            </div>
          ))}
        </section>
      )}
      {withRecord && closing.totals && <RoomTotals totals={closing.totals} />}
    </article>
  );
}
