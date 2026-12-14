import type { PhaseViews } from "../types";
import { ChoosingTheLeadConsole } from "./Console";
import { ChoosingTheLeadPhone } from "./Phone";
import { ChoosingTheLeadScreen } from "./Screen";

export const CHOOSING_THE_LEAD: PhaseViews = {
  Console: ChoosingTheLeadConsole,
  Phone: ChoosingTheLeadPhone,
  Screen: ChoosingTheLeadScreen,
};
