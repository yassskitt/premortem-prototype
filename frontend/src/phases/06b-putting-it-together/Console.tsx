import { askAuthor, groupPieces, keepSeparate, retitleItem } from "../../api";
import type { ConsoleViewProps } from "../types";
import { type BoardActions, ConsoleBoard, QuestionsPanel } from "./Board";

export const VOTING_CAPTION = "3 votes each · max 2 on one group · results hidden until everyone votes";

export function PuttingItTogetherConsole({ id, state, boardAct, readOnly }: ConsoleViewProps) {
  const board = state.board;
  if (!board) return null;
  const { version } = board;
  const actions: BoardActions = {
    group: (pieces, title) => boardAct(() => groupPieces(id, version, pieces, title)),
    keepSeparate: (piece) => boardAct(() => keepSeparate(id, version, piece)),
    retitle: (item, title) => boardAct(() => retitleItem(id, version, item, title)),
    ask: (piece, question) => boardAct(() => askAuthor(id, piece, question)),
  };
  return (
    <>
      <ConsoleBoard board={board} actions={actions} readOnly={readOnly} />
      <QuestionsPanel board={board} open={!readOnly} />
    </>
  );
}
