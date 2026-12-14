import type { PhaseViews } from "../types";
import { OnTheRecordConsole, ownerReplyChecks } from "./Console";
import { OnTheRecordPhone } from "./Phone";
import { OnTheRecordScreen } from "./Screen";

export const ON_THE_RECORD: PhaseViews = {
  Console: OnTheRecordConsole,
  consoleChecks: ownerReplyChecks,
  Phone: OnTheRecordPhone,
  Screen: OnTheRecordScreen,
  advanceLabel: "Put it together",
  advanceNextKicker: true,
};
