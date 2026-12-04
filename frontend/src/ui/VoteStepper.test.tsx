import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

import { VoteStepper } from "./VoteStepper";

function Harness() {
  const [votes, setVotes] = useState<Record<number, number>>({});
  return (
    <VoteStepper
      items={[
        { id: 1, name: "We hired late" },
        { id: 2, name: "No budget" },
      ]}
      votes={votes}
      onChange={setVotes}
      total={3}
      perItemMax={2}
    />
  );
}

test("votes stay within the cap on one item and the total", () => {
  render(<Harness />);
  const addLate = screen.getByRole("button", { name: "Add a vote to We hired late" });
  expect(screen.getByRole("button", { name: "Take a vote from We hired late" })).toBeDisabled();
  fireEvent.click(addLate);
  fireEvent.click(addLate);
  expect(screen.getByLabelText("Votes on We hired late")).toHaveTextContent("2");
  expect(addLate).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent("1 vote left");

  const addBudget = screen.getByRole("button", { name: "Add a vote to No budget" });
  fireEvent.click(addBudget);
  expect(screen.getByRole("status")).toHaveTextContent("0 votes left");
  expect(addBudget).toBeDisabled();

  fireEvent.click(screen.getByRole("button", { name: "Take a vote from We hired late" }));
  expect(screen.getByLabelText("Votes on We hired late")).toHaveTextContent("1");
  expect(addBudget).toBeEnabled();
});
