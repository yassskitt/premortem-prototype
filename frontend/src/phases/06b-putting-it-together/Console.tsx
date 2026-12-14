import { askAuthor, keepSeparate, mergeItems, retitleItem } from "../../api";
import type { ConsoleViewProps } from "../types";
import { type BoardActions, ConsoleBoard } from "./Board";

export function PuttingItTogetherConsole({ id, state, boardAct, readOnly }: ConsoleViewProps) {
  const board = state.board;
  if (!board) return null;
  const { version } = board;
  const actions: BoardActions = {
    merge: (items) => boardAct(() => mergeItems(id, version, items)),
    keepSeparate: (piece) => boardAct(() => keepSeparate(id, version, piece)),
    retitle: (item, title) => boardAct(() => retitleItem(id, version, item, title)),
    ask: (piece, question) => boardAct(() => askAuthor(id, piece, question)),
  };
  return <ConsoleBoard board={board} actions={actions} readOnly={readOnly} />;
}
