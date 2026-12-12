import { Kicker } from "./Kicker";
import { Monogram } from "./Monogram";

type TurnMark = "done" | "now" | "next" | "last" | "you" | null;

export interface RailPerson {
  id: number;
  name: string;
  mark: TurnMark;
}

/** The turn order as a row of monograms, each marked done, now, next, last or you. */
export function TurnRail({ people }: { people: RailPerson[] }) {
  return (
    <>
      <Kicker tone="dim">Turn order this pass</Kicker>
      <ol className="ae-rail" aria-label="Turn order this pass">
        {people.map((p) => (
          <li
            key={p.id}
            className={["ae-rail-item", p.mark && `ae-rail-${p.mark}`].filter(Boolean).join(" ")}
            aria-current={p.mark === "now" ? "step" : undefined}
          >
            <Monogram name={p.name} />
            <span className="ae-rail-name">{p.name}</span>
            {p.mark && <span className="ae-rail-mark">{p.mark}</span>}
          </li>
        ))}
      </ol>
    </>
  );
}
