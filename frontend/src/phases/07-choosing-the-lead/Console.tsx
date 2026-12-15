import { breakTie, callRevote, carryBoth, revealVotes, showRevote } from "../../api";
import type { ConsoleViewProps } from "../types";
import { ConsoleVotePanel } from "./Vote";

export function ChoosingTheLeadConsole({ id, state, act, readOnly }: ConsoleViewProps) {
  if (!state.vote) return null;
  return (
    <ConsoleVotePanel
      vote={state.vote}
      readOnly={readOnly}
      onReveal={() => act(() => revealVotes(id))}
      onBreakTie={(top) => act(() => breakTie(id, top))}
      onCarry={() => act(() => carryBoth(id))}
      onRevote={() => act(() => callRevote(id))}
      onShowRevote={() => act(() => showRevote(id))}
    />
  );
}
