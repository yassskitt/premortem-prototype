import { type FormEvent, useState } from "react";

import type { ConsoleVote, PhoneVote as PhoneVoteState, ScreenVote as ScreenVoteState, Vote, VoteResult } from "../../api";
import { Button, Field, Kicker, Title, VoteBars, VoteStepper, voteCount } from "../../ui";
import { TieCaption, TiePanel } from "./Tie";

const MAX_ON_ONE = 2;

export const TALLIES_HIDDEN = "Tallies stay hidden from everyone, you included, until everyone has voted.";
export const VOTES_PRIVATE = "Your votes are private. Totals show once everyone's in.";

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

/** The results bars, highest first, the lead marked once it's settled. lg on the shared screen. */
export function Results({ vote, size }: { vote: Vote; size?: "md" | "lg" }) {
  const results = vote.results ?? [];
  if (results.length === 0) return <p className="hint">Nothing to vote on</p>;
  const lead = vote.top?.[0];
  return (
    <VoteBars
      revealed
      size={size}
      rows={rows(results).map((row) =>
        row.map((r) => ({ id: r.id, name: r.title, votes: r.votes, lead: r.id === lead, tied: r.tied })),
      )}
    />
  );
}

/** The shared screen: how many have voted, then the results, and what happens to a tie. */
export function ScreenVote({ vote }: { vote: ScreenVoteState }) {
  if (vote.revealed) {
    return (
      <>
        <Results vote={vote} size="lg" />
        <TieCaption vote={vote} />
      </>
    );
  }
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
          <Field
            key={place}
            select
            id={`place-${place}`}
            label={label}
            value={chosen[place] ?? ""}
            onChange={(e) => setChosen((now) => now.map((id, i) => (i === place ? Number(e.target.value) : id)))}
          >
            <option value="" disabled>
              Choose
            </option>
            {choices.map((id) => (
              <option key={id} value={id}>
                {titles.get(id)}
              </option>
            ))}
          </Field>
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
  readOnly: boolean;
  onReveal: () => Promise<void>;
  onBreakTie: (top: number[]) => Promise<void>;
  onCarry: () => Promise<void>;
  onRevote: () => Promise<void>;
  onShowRevote: () => Promise<void>;
}

/** The facilitator sees who has voted, never what, until they reveal. */
export function ConsoleVotePanel({ vote, readOnly, onReveal, onBreakTie, ...tieActions }: ConsoleVoteProps) {
  if (vote.revealed) {
    const running = vote.revote !== null && !vote.revote.shown;
    const choose = vote.places && !readOnly && !running && !vote.tie?.carry;
    return (
      <>
        <Results vote={vote} />
        {(vote.tie || vote.revote) && (
          <TiePanel tie={vote.tie} watch={vote.watch} revote={vote.revote} results={vote.results} readOnly={readOnly} {...tieActions} />
        )}
        {choose && <TieBreak vote={vote} places={vote.places!} onBreakTie={onBreakTie} />}
      </>
    );
  }
  const everyone = vote.in === vote.of;
  return (
    <>
      {vote.due === 0 ? (
        <p className="hint">Nothing to vote on</p>
      ) : (
        <>
          <Kicker tone="dim">Votes in</Kicker>
          <p className="ae-votes-in">
            {vote.in} of {vote.of} locked in
          </p>
        </>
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
  /** This phone's contributor. */
  name: string;
  onVote: (votes: Record<number, number>) => Promise<boolean>;
  onRevote: (item: number) => Promise<boolean>;
}

/** One vote between the tied pair, hidden until the facilitator shows the revote. */
function PhoneRevote({ revote, name, onRevote }: { revote: NonNullable<PhoneVoteState["revote"]> } & Pick<PhoneVoteProps, "name" | "onRevote">) {
  return (
    <>
      <Kicker>Quick revote · {name}</Kicker>
      {revote.mine === null ? (
        <>
          <Title>Which one goes in?</Title>
          {revote.items.map((item) => (
            <p key={item.id} className="actions">
              <Button variant="solid" block onClick={() => void onRevote(item.id)}>
                {item.title}
              </Button>
            </p>
          ))}
        </>
      ) : (
        <Title>✓ Revote in</Title>
      )}
      <p className="hint">Nobody sees your revote; only the two counts are shown.</p>
    </>
  );
}

/** Three votes to place, at most two on one item, sealed once sent. */
export function PhoneVote({ vote, name, onVote, onRevote }: PhoneVoteProps) {
  const [counts, setCounts] = useState<Record<number, number>>({});
  const titles = new Map(vote.items.map((i) => [i.id, i.title]));

  if (vote.revote) return <PhoneRevote revote={vote.revote} name={name} onRevote={onRevote} />;
  if (vote.revealed) return <Results vote={vote} />;
  if (vote.items.length === 0) return <p className="ae-paper">There's nothing to vote on.</p>;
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
      <Title>Which sank it most?</Title>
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
