import { breakTie, revealVotes } from "../../api";
import type { ConsoleViewProps } from "../types";
import { ConsoleVotePanel } from "./Vote";

export function ChoosingTheLeadConsole({ id, state, act }: ConsoleViewProps) {
  if (!state.vote) return null;
  return (
    <ConsoleVotePanel
      vote={state.vote}
      onReveal={() => act(() => revealVotes(id))}
      onBreakTie={(top) => act(() => breakTie(id, top))}
    />
  );
}
