import { type FormEvent, useState } from "react";

import type { ConsoleVote, PhoneVote as PhoneVoteState, Vote, VoteResult } from "./api";
import { Button, Kicker, Title, VoteBars, VoteStepper } from "./ui";

const MAX_ON_ONE = 2;

export const TALLIES_HIDDEN = "Tallies stay hidden from everyone, you included, until everyone has voted.";
export const VOTES_PRIVATE = "Your votes are private. Totals show once everyone's in.";

export function voteCount(n: number): string {
  return n === 1 ? "1 vote" : `${n} votes`;
}

/** Consecutive results, with each run of tied items together, so they show side by side. */
function rows(results: VoteResult[]): VoteResult[][] {
  const grouped: VoteResult[][] = [];
  for (const result of results) {
    const last = grouped.at(-1);
    const run = last?.[0];
    if (last && run?.tied && result.tied && run.votes === result.votes) last.push(result);
    else grouped.push([result]);
  }
  return grouped;
}

/** The results bars, highest first, the lead marked once it's settled. */
export function Results({ vote }: { vote: Vote }) {
  const results = vote.results ?? [];
  if (results.length === 0) return <p className="hint">Nothing to vote on</p>;
  const lead = vote.top?.[0];
  return (
    <VoteBars
      revealed
      rows={rows(results).map((row) =>
        row.map((r) => ({ id: r.id, name: r.title, votes: r.votes, lead: r.id === lead, tied: r.tied })),
      )}
    />
  );
}

/** The shared screen: how many have voted, then the results. */
export function ScreenVote({ vote }: { vote: Vote }) {
  if (vote.revealed) return <Results vote={vote} />;
  if (vote.due === 0) return <p className="hint">Nothing to vote on</p>;
  return <VoteBars revealed={false} voted={vote.in} voters={vote.of} note="Results after everyone has voted" />;
}

function TieBreak({ vote, places, onBreakTie }: TieBreakProps) {
  const [chosen, setChosen] = useState<(number | undefined)[]>(places.map((p) => (p.length === 1 ? p[0] : undefined)));
  const titles = new Map((vote.results ?? []).map((r) => [r.id, r.title]));
  const top = chosen.filter((id): id is number => id !== undefined);
  const complete = top.length === places.length && new Set(top).size === top.length;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await onBreakTie(top);
  }

  return (
    <form onSubmit={onSubmit} aria-label="Break the tie">
      <Kicker tone="dim">The facilitator decides</Kicker>
      {places.map((choices, place) => {
        const label = place === 0 ? "Lead story" : `Top item ${place + 1}`;
        if (choices.length === 1) {
          return (
            <p key={place}>
              <span className="label">{label}:</span> {titles.get(choices[0] ?? -1)}
            </p>
          );
        }
        return (
          <div key={place} className="field">
            <label htmlFor={`place-${place}`}>{label}</label>
            <select
              id={`place-${place}`}
              value={chosen[place] ?? ""}
              onChange={(e) =>
                setChosen((now) => now.map((id, i) => (i === place ? Number(e.target.value) : id)))
              }
            >
              <option value="" disabled>
                Choose
              </option>
              {choices.map((id) => (
                <option key={id} value={id}>
                  {titles.get(id)}
                </option>
              ))}
            </select>
          </div>
        );
      })}
      <Button variant="primary" type="submit" disabled={!complete}>
        Set the top items
      </Button>
    </form>
  );
}

interface TieBreakProps {
  vote: ConsoleVote;
  places: number[][];
  onBreakTie: (top: number[]) => Promise<void>;
}

interface ConsoleVoteProps {
  vote: ConsoleVote;
  onReveal: () => Promise<void>;
  onBreakTie: (top: number[]) => Promise<void>;
}

/** The facilitator sees who has voted, never what, until they reveal. */
export function ConsoleVotePanel({ vote, onReveal, onBreakTie }: ConsoleVoteProps) {
  if (vote.revealed) {
    return (
      <>
        <Results vote={vote} />
        {vote.places && <TieBreak vote={vote} places={vote.places} onBreakTie={onBreakTie} />}
      </>
    );
  }
  const everyone = vote.in === vote.of;
  return (
    <>
      {vote.due === 0 ? (
        <p className="hint">Nothing to vote on</p>
      ) : (
        <VoteBars revealed={false} voted={vote.in} voters={vote.of} />
      )}
      {vote.voted.length > 0 && (
        <ul className="rows" aria-label="Voted">
          {vote.voted.map((name, i) => (
            <li key={i}>{name}</li>
          ))}
        </ul>
      )}
      <p className="actions">
        <Button variant="primary" disabled={!everyone} onClick={() => void onReveal()}>
          Reveal the votes
        </Button>
      </p>
      {!everyone && <p className="hint">Not everyone has voted</p>}
      <p className="hint">{TALLIES_HIDDEN}</p>
    </>
  );
}

interface PhoneVoteProps {
  vote: PhoneVoteState;
  onVote: (votes: Record<number, number>) => Promise<boolean>;
}

/** Three votes to place, at most two on one item, sealed once sent. */
export function PhoneVote({ vote, onVote }: PhoneVoteProps) {
  const [counts, setCounts] = useState<Record<number, number>>({});
  const titles = new Map(vote.items.map((i) => [i.id, i.title]));

  if (vote.revealed) return <Results vote={vote} />;
  if (vote.items.length === 0) return <p className="paper">There's nothing to vote on.</p>;
  if (vote.mine) {
    return (
      <>
        <Title>Your votes are in</Title>
        <ul className="rows" aria-label="Your votes">
          {vote.mine.map((v) => (
            <li key={v.item}>
              <span>{titles.get(v.item)}</span>
              <span>{voteCount(v.votes)}</span>
            </li>
          ))}
        </ul>
        <p className="hint">Results after everyone has voted</p>
        <p className="hint">{VOTES_PRIVATE}</p>
      </>
    );
  }

  const left = vote.due - Object.values(counts).reduce((a, b) => a + b, 0);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await onVote(Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0)));
  }

  return (
    <form onSubmit={onSubmit}>
      <Title>Choose the lead</Title>
      <p className="hint">At most {MAX_ON_ONE} on one item. Nobody sees your votes.</p>
      <VoteStepper
        items={vote.items.map((i) => ({ id: i.id, name: i.title }))}
        votes={counts}
        onChange={setCounts}
        total={vote.due}
        perItemMax={MAX_ON_ONE}
      />
      <p className="hint">{VOTES_PRIVATE}</p>
      <Button variant="primary" type="submit" disabled={left !== 0}>
        Send votes
      </Button>
    </form>
  );
}
