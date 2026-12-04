import { type FormEvent, useState } from "react";

import type { ConsoleVote, PhoneVote as PhoneVoteState, Vote, VoteResult } from "./api";

const MAX_ON_ONE = 2;

function votes(n: number): string {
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
  const most = Math.max(1, ...results.map((r) => r.votes));
  const lead = vote.top?.[0];
  return (
    <ol className="results" aria-label="Results">
      {rows(results).map((row) => (
        <li key={row.map((r) => r.id).join("-")} className="result-row">
          {row.map((r) => (
            <div key={r.id} className="result" aria-label={`${r.title}: ${votes(r.votes)}`}>
              <p className="result-title">
                {r.title}
                {r.id === lead && <span className="chip chip-needed">Lead story</span>}
                {r.tied && <span className="chip chip-hold">Tie: the facilitator decides</span>}
              </p>
              <div className="result-bar">
                <span style={{ width: `${(100 * r.votes) / most}%` }} />
              </div>
              <p className="result-votes">{r.votes}</p>
            </div>
          ))}
        </li>
      ))}
    </ol>
  );
}

function VotesIn({ vote }: { vote: Vote }) {
  return (
    <p className="count">
      Votes in: {vote.in} of {vote.of}
    </p>
  );
}

/** The shared screen: how many have voted, then the results. */
export function ScreenVote({ vote }: { vote: Vote }) {
  if (vote.revealed) return <Results vote={vote} />;
  if (vote.due === 0) return <p className="hint">Nothing to vote on</p>;
  return (
    <>
      <VotesIn vote={vote} />
      <p className="hint">Results after everyone has voted</p>
    </>
  );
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
      <p className="kicker">The facilitator decides</p>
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
      <button type="submit" className="pill pill-primary" disabled={!complete}>
        Set the top items
      </button>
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
      {vote.due === 0 ? <p className="hint">Nothing to vote on</p> : <VotesIn vote={vote} />}
      {vote.voted.length > 0 && (
        <ul className="rows" aria-label="Voted">
          {vote.voted.map((name, i) => (
            <li key={i}>{name}</li>
          ))}
        </ul>
      )}
      <p className="actions">
        <button type="button" className="pill pill-primary" disabled={!everyone} onClick={() => void onReveal()}>
          Reveal the votes
        </button>
      </p>
      {!everyone && <p className="hint">Not everyone has voted</p>}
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
        <h1 className="screen-title">Your votes are in</h1>
        <ul className="rows" aria-label="Your votes">
          {vote.mine.map((v) => (
            <li key={v.item}>
              <span>{titles.get(v.item)}</span>
              <span>{votes(v.votes)}</span>
            </li>
          ))}
        </ul>
        <p className="hint">Results after everyone has voted</p>
      </>
    );
  }

  const placed = Object.values(counts).reduce((a, b) => a + b, 0);
  const left = vote.due - placed;
  const change = (item: number, by: number) => setCounts((now) => ({ ...now, [item]: (now[item] ?? 0) + by }));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await onVote(Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0)));
  }

  return (
    <form onSubmit={onSubmit}>
      <h1 className="screen-title">Choose the lead</h1>
      <p className="hint">At most {MAX_ON_ONE} on one item. Nobody sees your votes.</p>
      <ol className="rows" aria-label="Items">
        {vote.items.map((item) => {
          const n = counts[item.id] ?? 0;
          return (
            <li key={item.id}>
              <span>{item.title}</span>
              <span className="actions counter">
                <button
                  type="button"
                  className="pill pill-secondary"
                  aria-label={`Take a vote from ${item.title}`}
                  disabled={n === 0}
                  onClick={() => change(item.id, -1)}
                >
                  −
                </button>
                <span aria-label={`Votes on ${item.title}`}>{n}</span>
                <button
                  type="button"
                  className="pill pill-secondary"
                  aria-label={`Add a vote to ${item.title}`}
                  disabled={n === MAX_ON_ONE || left === 0}
                  onClick={() => change(item.id, 1)}
                >
                  +
                </button>
              </span>
            </li>
          );
        })}
      </ol>
      <p role="status">{votes(left)} left</p>
      <button type="submit" className="pill pill-primary" disabled={left !== 0}>
        Send votes
      </button>
    </form>
  );
}
