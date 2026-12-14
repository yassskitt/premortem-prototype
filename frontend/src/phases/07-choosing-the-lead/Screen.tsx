import { Kicker } from "../../ui";
import type { ScreenViewProps } from "../types";
import { ScreenVote } from "./Vote";

export function ChoosingTheLeadScreen({ state }: ScreenViewProps) {
  return (
    <>
      <Kicker>Choosing the lead</Kicker>
      {/* Shown only with a vote: see `hasPhaseData`. */}
      <ScreenVote vote={state.vote!} />
    </>
  );
}
