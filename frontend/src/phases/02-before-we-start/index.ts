import type { PhaseViews } from "../types";
import { BeforeWeStartConsole, SHOW_THE_HEADLINE } from "./Console";
import { BeforeWeStartPhone } from "./Phone";
import { BeforeWeStartScreen } from "./Screen";

export const BEFORE_WE_START: PhaseViews = {
  Console: BeforeWeStartConsole,
  Phone: BeforeWeStartPhone,
  Screen: BeforeWeStartScreen,
  advanceLabel: SHOW_THE_HEADLINE,
};
