import type { PhaseViews } from "../types";
import { TheHeadlineConsole } from "./Console";
import { TheHeadlinePhone } from "./Phone";
import { TheHeadlineScreen } from "./Screen";

export const THE_HEADLINE: PhaseViews = {
  Console: TheHeadlineConsole,
  Phone: TheHeadlinePhone,
  Screen: TheHeadlineScreen,
};
