import type { PhaseViews } from "../types";
import { CorrectedEditionConsole } from "./Console";
import { CorrectedEditionPhone } from "./Phone";
import { CorrectedEditionScreen } from "./Screen";

export const CORRECTED_EDITION: PhaseViews = {
  Console: CorrectedEditionConsole,
  Phone: CorrectedEditionPhone,
  Screen: CorrectedEditionScreen,
};
