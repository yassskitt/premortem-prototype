import { castVotes } from "../../api";
import { Kicker } from "../../ui";
import type { PhoneViewProps } from "../types";
import { PhoneVote } from "./Vote";

export function ChoosingTheLeadPhone({ state, act, chrome }: PhoneViewProps) {
  return (
    <>
      {chrome.lostConnection}
      <Kicker>
        Phase {state.phase.code} · {state.phase.name}
      </Kicker>
      {chrome.alert}
      {/* Shown only with a vote: see `hasPhaseData`. */}
      <PhoneVote vote={state.vote!} onVote={(votes) => act(() => castVotes(votes))} />
      {chrome.joinedAs}
      {chrome.footer}
    </>
  );
}
