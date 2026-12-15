import { type ReactNode, useState } from "react";

import { Button } from "./Button";

export interface CopyBlockProps {
  /** The line above the text, such as "Invite to copy". */
  label: ReactNode;
  /** What the copy button puts on the clipboard. */
  text: string;
  /** Shown in place of `text` when given, such as the text with its link in bold. */
  children?: ReactNode;
  /** The button before copying; "✓ Copied" after. */
  copyLabel?: string;
  /** A line beside the button. */
  note?: ReactNode;
  /** Leaves the button out while there is nothing to copy yet. */
  disabled?: boolean;
  onCopied?: () => void;
  className?: string;
}

/** Nothing is sent by email: a paper box of text with a solid button that copies it. */
export function CopyBlock({
  label,
  text,
  children,
  copyLabel = "Copy",
  note,
  disabled,
  onCopied,
  className,
}: CopyBlockProps) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function copy() {
    setError(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onCopied?.();
    } catch {
      setError("Couldn't copy. Select the text and copy it yourself.");
    }
  }

  return (
    <div className={["ae-copy", className].filter(Boolean).join(" ")}>
      <span className="ae-copy-label">{label}</span>
      <p className="ae-copy-text">{children ?? text}</p>
      <span className="ae-copy-foot">
        {!disabled && (
          <Button variant={copied ? "secondary" : "solid"} onClick={copy}>
            {copied ? "✓ Copied" : copyLabel}
          </Button>
        )}
        {note && <span className="ae-copy-note">{note}</span>}
      </span>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
