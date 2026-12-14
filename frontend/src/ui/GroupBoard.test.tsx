import { render, screen, within } from "@testing-library/react";

import { Group, GroupBoard } from "./GroupBoard";

test("each group is named and lists its pieces under that name", () => {
  render(
    <GroupBoard>
      <Group name="Hiring">
        <li>We hired late</li>
      </Group>
      <Group name="Money" head={<h2>Money · retitle</h2>}>
        <li>No budget</li>
      </Group>
    </GroupBoard>,
  );
  const board = screen.getByRole("list", { name: "Board" });
  expect(board).toHaveClass("ae-board");
  expect(within(board).getByRole("heading", { name: "Hiring" })).toHaveClass("ae-group-name");
  expect(within(screen.getByRole("list", { name: "Pieces: Hiring" })).getByText("We hired late")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Money · retitle" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Money" })).not.toBeInTheDocument();
});

test("lg sizes the board for the shared screen", () => {
  render(
    <GroupBoard size="lg">
      <Group name="Hiring">
        <li>We hired late</li>
      </Group>
    </GroupBoard>,
  );
  expect(screen.getByRole("list", { name: "Board" })).toHaveClass("ae-board", "ae-board-lg");
});
