import type { PhaseViews } from "../types";
import { PuttingItTogetherConsole, VOTING_CAPTION } from "./Console";
import { PuttingItTogetherPhone } from "./Phone";
import { PuttingItTogetherScreen } from "./Screen";

export const PUTTING_IT_TOGETHER: PhaseViews = {
  title: "Group the pieces.",
  intro: "Group pieces that say the same thing. Counts carry over.",
  Console: PuttingItTogetherConsole,
  Phone: PuttingItTogetherPhone,
  Screen: PuttingItTogetherScreen,
  advanceLabel: "Start choosing the lead",
  advanceNextKicker: true,
  // Two or more items to choose from; with fewer, there is no vote to describe.
  advanceCaption: (state) => ((state.board?.items.length ?? 0) >= 2 ? VOTING_CAPTION : null),
};
