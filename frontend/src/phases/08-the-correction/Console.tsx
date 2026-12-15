import { type CorrectionChange, saveCorrection, workOn } from "../../api";
import { READY_HINT, notReadyToPrint } from "../../readiness";
import { Button, CheckRow } from "../../ui";
import type { Check, ConsoleChecksProps, ConsoleViewProps } from "../types";
import { ConsoleCorrection, WatchList } from "./Correction";

export function TheCorrectionConsole({ id, state, act, readOnly }: ConsoleViewProps) {
  if (!state.correction) return null;
  const onSave = (item: number, change: CorrectionChange) => act(() => saveCorrection(id, item, change));
  return (
    <>
      <ConsoleCorrection
        correction={state.correction}
        contributors={state.contributors}
        onSave={onSave}
        onWorkOn={(item) => act(() => workOn(id, item))}
        readOnly={readOnly}
      />
      <WatchList watch={state.correction.watch} onSave={onSave} readOnly={readOnly} />
    </>
  );
}

/** L4: until every top item is complete, what the first incomplete one needs, and a way to it;
 * while it lacks a fix and isn't accepted, a way to accept the risk instead. */
export function notReadyChecks({ id, state, act, goTo }: ConsoleChecksProps): Check[] {
  const notReady = state.correction !== null ? notReadyToPrint(state.correction) : null;
  if (!notReady) return [];
  const { item } = notReady;
  const canAccept = item.missing.includes("fix") && !item.accepted;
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
            <>
              <Button variant="fix" onClick={() => goTo(item.id, notReady.field)}>
                Go to {notReady.place}
              </Button>
              {canAccept && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    void act(() => saveCorrection(id, item.id, { accepted: true }));
                    goTo(item.id, `fix-${item.id}`);
                  }}
                >
                  Accept risk
                </Button>
              )}
            </>
          }
        />
      ),
    },
  ];
}
