import { type ReactNode, useId, useState } from "react";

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
  /** Makes the text an editable field, the label naming it; each change comes here. */
  onEdit?: (text: string) => void;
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
  onEdit,
  className,
}: CopyBlockProps) {
  const labelId = useId();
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
      <span className="ae-copy-label" id={labelId}>
        {label}
      </span>
      {onEdit ? (
        <textarea
          className="ae-copy-text ae-copy-edit"
          aria-labelledby={labelId}
          value={text}
          rows={8}
          onChange={(e) => onEdit(e.target.value)}
        />
      ) : (
        <p className="ae-copy-text">{children ?? text}</p>
      )}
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
