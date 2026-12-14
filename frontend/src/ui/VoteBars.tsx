import type { ReactNode } from "react";

import { Chip } from "./Chip";

export interface VoteBar {
  id: number;
  name: string;
  votes: number;
  /** The lead story, once it's settled. */
  lead?: boolean;
  /** Tied at the cut: the facilitator decides. */
  tied?: boolean;
}

export type VoteBarsProps =
  | {
      revealed: false;
      voted: number;
      voters: number;
      /** A line under the count. */
      note?: ReactNode;
      className?: string;
    }
  | {
      revealed: true;
      /** Highest first; items in one row are tied and show side by side. */
      rows: VoteBar[][];
      /** lg for the shared screen. */
      size?: "md" | "lg";
      className?: string;
    };

function votes(n: number): string {
  return n === 1 ? "1 vote" : `${n} votes`;
}

/** Choosing the lead: how many are in, then the results. Tallies stay hidden until revealed. */
export function VoteBars(props: VoteBarsProps) {
  if (!props.revealed) {
    return (
      <div className={["ae-votes", "ae-votes-hidden", props.className].filter(Boolean).join(" ")}>
        <p className="ae-votes-in">
          Votes in: {props.voted} of {props.voters}
        </p>
        {props.note && <p className="ae-votes-note">{props.note}</p>}
      </div>
    );
  }
  const most = Math.max(1, ...props.rows.flat().map((r) => r.votes));
  return (
    <ol className={["ae-votes", props.size === "lg" && "ae-votes-lg", props.className].filter(Boolean).join(" ")} aria-label="Results">
      {props.rows.map((row) => (
        <li key={row.map((r) => r.id).join("-")} className="ae-vote-row">
          {row.map((r) => (
            <div
              key={r.id}
              className={["ae-vote", r.lead && "ae-vote-lead", r.tied && "ae-vote-tied"].filter(Boolean).join(" ")}
              aria-label={`${r.name}: ${votes(r.votes)}`}
            >
              <p className="ae-vote-name">
                {r.name}
                {r.lead && <Chip level="needed">Lead story</Chip>}
                {r.tied && <Chip level="hold">Tie: the facilitator decides</Chip>}
              </p>
              <span className="ae-vote-track" aria-hidden="true">
                <span className="ae-vote-bar" style={{ width: `${(100 * r.votes) / most}%` }} />
              </span>
              <p className="ae-vote-count">{r.votes}</p>
            </div>
          ))}
        </li>
      ))}
    </ol>
  );
}
