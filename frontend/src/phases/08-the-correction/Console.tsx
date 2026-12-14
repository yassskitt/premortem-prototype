import { saveCorrection, workOn } from "../../api";
import { READY_HINT, notReadyToPrint } from "../../readiness";
import { Button, CheckRow } from "../../ui";
import type { Check, ConsoleChecksProps, ConsoleViewProps } from "../types";
import { ConsoleCorrection } from "./Correction";

export function TheCorrectionConsole({ id, state, act, readOnly }: ConsoleViewProps) {
  if (!state.correction) return null;
  return (
    <ConsoleCorrection
      correction={state.correction}
      contributors={state.contributors}
      onSave={(item, change) => act(() => saveCorrection(id, item, change))}
      onWorkOn={(item) => act(() => workOn(id, item))}
      readOnly={readOnly}
    />
  );
}

/** L4: until every top item is complete, what the first incomplete one needs, and a way to it. */
export function notReadyChecks({ state, goTo }: ConsoleChecksProps): Check[] {
  const notReady = state.correction !== null ? notReadyToPrint(state.correction) : null;
  if (!notReady) return [];
  return [
    {
      key: "L4",
      kind: "L4",
      row: (
        <CheckRow
          banner
          level="needed"
          checkId="L4"
          title={`Not ready to print: ${notReady.place} · ${notReady.item.title} needs ${notReady.needs}`}
          hint={READY_HINT}
          action={
            <Button variant="fix" onClick={() => goTo(notReady.item.id, notReady.field)}>
              Go to {notReady.place}
            </Button>
          }
        />
      ),
    },
  ];
}
