import { Title } from "../../ui";
import type { ScreenViewProps } from "../types";
import { ScreenBoard } from "./Board";

export function PuttingItTogetherScreen({ state }: ScreenViewProps) {
  if (!state.board) return null;
  return (
    <>
      <Title size="lg" turn="taking shape.">
        The pieces,
      </Title>
      <ScreenBoard board={state.board} />
    </>
  );
}
