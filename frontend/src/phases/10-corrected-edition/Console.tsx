import { endPressDay, printEdition } from "../../api";
import { goTo } from "../../navigate";
import type { ConsoleViewProps } from "../types";
import { ConsoleClosingPanel } from "./Closing";
import { downloadCsv } from "./csv";

/** Where the console goes once the press day has ended: the list of press days. */
export const PRESS_DAYS = "/console/";

export function CorrectedEditionConsole({ id, state, act }: ConsoleViewProps) {
  if (!state.closing) return null;
  return (
    <ConsoleClosingPanel
      state={state}
      closing={state.closing}
      onPrint={() => act(() => printEdition(id))}
      onExport={() => downloadCsv(state)}
      onEnd={() =>
        act(async () => {
          const ended = await endPressDay(id);
          goTo(PRESS_DAYS);
          return ended;
        })
      }
    />
  );
}
