import { Kicker } from "../../ui";
import type { PhoneViewProps } from "../types";
import { PhoneCorrection } from "./Correction";

export const READ_ONLY = "Read-only. Ideas? Say them out loud; the facilitator captures them.";

export function TheCorrectionPhone({ state, chrome }: PhoneViewProps) {
  return (
    <>
      {chrome.lostConnection}
      <Kicker>
        Phase {state.phase.code} · {state.phase.name}
      </Kicker>
      <Kicker tone="dim">Follow along</Kicker>
      <p className="hint">{READ_ONLY}</p>
      {/* Shown only with a correction: see `hasPhaseData`. */}
      <PhoneCorrection correction={state.correction!} />
      {chrome.joinedAs}
      {chrome.footer}
    </>
  );
}
