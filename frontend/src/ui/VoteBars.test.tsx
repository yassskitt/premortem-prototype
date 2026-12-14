import { render, screen, within } from "@testing-library/react";

import { VoteBars } from "./VoteBars";

test("before the reveal only the count shows, never a tally", () => {
  render(<VoteBars revealed={false} voted={2} voters={3} note="Results after everyone has voted" />);
  expect(screen.getByText("Votes in: 2 of 3")).toHaveClass("ae-votes-in");
  expect(screen.getByText("Results after everyone has voted")).toBeInTheDocument();
  expect(screen.queryByRole("list", { name: "Results" })).not.toBeInTheDocument();
});

test("revealed, each item has a bar against the top count, and the lead is marked", () => {
  render(
    <VoteBars
      revealed
      rows={[[{ id: 1, name: "We hired late", votes: 4, lead: true }], [{ id: 2, name: "No budget", votes: 1 }]]}
    />,
  );
  const lead = screen.getByLabelText("We hired late: 4 votes");
  expect(lead).toHaveClass("ae-vote-lead");
  expect(within(lead).getByText("Lead story")).toHaveClass("ae-chip-needed");
  const other = screen.getByLabelText("No budget: 1 vote");
  expect(other.querySelector(".ae-vote-bar")).toHaveStyle({ width: "25%" });
  expect(within(other).queryByText("Lead story")).not.toBeInTheDocument();
});

test("tied items share a row, each with the tie chip", () => {
  render(
    <VoteBars
      revealed
      rows={[
        [
          { id: 1, name: "We hired late", votes: 2, tied: true },
          { id: 2, name: "No budget", votes: 2, tied: true },
        ],
      ]}
    />,
  );
  const [row] = within(screen.getByRole("list", { name: "Results" })).getAllByRole("listitem");
  expect(within(row as HTMLElement).getAllByText("Tie: the facilitator decides")).toHaveLength(2);
  expect(screen.getByLabelText("No budget: 2 votes")).toHaveClass("ae-vote-tied");
});

test("lg sizes the results for the shared screen", () => {
  render(<VoteBars revealed size="lg" rows={[[{ id: 1, name: "We hired late", votes: 4 }]]} />);
  expect(screen.getByRole("list", { name: "Results" })).toHaveClass("ae-votes", "ae-votes-lg");
});
