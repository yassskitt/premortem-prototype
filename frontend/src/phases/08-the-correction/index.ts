import type { PhaseViews } from "../types";
import { notReadyChecks, TheCorrectionConsole } from "./Console";
import { TheCorrectionPhone } from "./Phone";
import { TheCorrectionScreen } from "./Screen";

export const THE_CORRECTION: PhaseViews = {
  Console: TheCorrectionConsole,
  consoleChecks: notReadyChecks,
  Phone: TheCorrectionPhone,
  Screen: TheCorrectionScreen,
};
