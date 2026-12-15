import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { CopyBlock } from "./CopyBlock";

test("copies its text and then reads ✓ Copied", async () => {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, "writeText");
  const onCopied = vi.fn();
  render(
    <CopyBlock label="Invite to copy" text="Hi Kitt" copyLabel="Copy invite" note="Works once." onCopied={onCopied}>
      <b>Hi Kitt</b>
    </CopyBlock>,
  );
  expect(screen.getByText("Invite to copy")).toBeInTheDocument();
  expect(screen.getByText("Works once.")).toBeInTheDocument();
  expect(screen.getByText("Hi Kitt").tagName).toBe("B");
  await user.click(screen.getByRole("button", { name: "Copy invite" }));
  expect(writeText).toHaveBeenCalledWith("Hi Kitt");
  expect(await navigator.clipboard.readText()).toBe("Hi Kitt");
  expect(screen.getByRole("button", { name: "✓ Copied" })).toBeInTheDocument();
  expect(onCopied).toHaveBeenCalledOnce();
});

test("shows the text itself without children, and no button while disabled", () => {
  render(<CopyBlock label="Note" text="Plain words" disabled />);
  expect(screen.getByText("Plain words")).toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("a refused copy says so and keeps the button", async () => {
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(new Error("denied"));
  render(<CopyBlock label="Note" text="Plain words" />);
  await user.click(screen.getByRole("button", { name: "Copy" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Couldn't copy.");
  expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
});

test("with onEdit the text is a field named by the label, and the copy takes the edit", async () => {
  const user = userEvent.setup();
  function Editable() {
    const [text, setText] = useState("Hi Sam");
    return <CopyBlock label="Message draft" text={text} onEdit={setText} copyLabel="Copy note" />;
  }
  render(<Editable />);
  const field = screen.getByRole("textbox", { name: "Message draft" });
  await user.type(field, ", thanks");
  await user.click(screen.getByRole("button", { name: "Copy note" }));
  expect(await navigator.clipboard.readText()).toBe("Hi Sam, thanks");
});
