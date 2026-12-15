import type { PhaseViews } from "../types";
import { NextOnTheRecord, OffTheRecordConsole, writingOverCaption } from "./Console";
import { OffTheRecordPhone } from "./Phone";
import { OffTheRecordScreen } from "./Screen";

export const OFF_THE_RECORD_PHASE: PhaseViews = {
  Console: OffTheRecordConsole,
  Phone: OffTheRecordPhone,
  Screen: OffTheRecordScreen,
  advanceLabel: "Go on the record",
  advanceCaption: (state) => writingOverCaption(state.writing_seconds),
  advanceNextKicker: true,
  AdvanceAbove: NextOnTheRecord,
};
