import type { PhaseViews } from "../types";
import { OffTheRecordConsole } from "./Console";
import { OffTheRecordPhone } from "./Phone";
import { OffTheRecordScreen } from "./Screen";

export const OFF_THE_RECORD_PHASE: PhaseViews = {
  Console: OffTheRecordConsole,
  Phone: OffTheRecordPhone,
  Screen: OffTheRecordScreen,
};
