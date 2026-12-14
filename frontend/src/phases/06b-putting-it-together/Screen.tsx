import { Kicker } from "../../ui";
import type { ScreenViewProps } from "../types";
import { ScreenBoard } from "./Board";

export function PuttingItTogetherScreen({ state }: ScreenViewProps) {
  if (!state.board) return null;
  return (
    <>
      <Kicker>Putting it together</Kicker>
      <ScreenBoard board={state.board} />
    </>
  );
}
