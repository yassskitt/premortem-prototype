import { printEdition } from "../../api";
import type { ConsoleViewProps } from "../types";
import { ConsoleClosingPanel } from "./Closing";

export function CorrectedEditionConsole({ id, state, act }: ConsoleViewProps) {
  if (!state.closing) return null;
  return (
    <ConsoleClosingPanel
      decisionName={state.decision_name}
      closing={state.closing}
      items={state.correction?.items ?? []}
      metrics={state.metrics}
      onPrint={() => act(() => printEdition(id))}
    />
  );
}
