import { Kicker } from "../../ui";
import type { ScreenViewProps } from "../types";
import { ScreenCorrection } from "./Correction";

export function TheCorrectionScreen({ state }: ScreenViewProps) {
  return (
    <>
      <Kicker>The correction</Kicker>
      {/* Shown only with a correction: see `hasPhaseData`. */}
      <ScreenCorrection correction={state.correction!} />
    </>
  );
}
