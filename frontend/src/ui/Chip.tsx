import type { ReactNode } from "react";

export type ChipLevel =
  | "needed"
  | "hold"
  | "acked"
  | "note"
  | "clear"
  | "wait"
  | "ai"
  | "owner"
  | "role"
  | "tag"
  | "status"
  | "status-on";

const WORDS: Partial<Record<ChipLevel, string>> = {
  needed: "Needed",
  hold: "Hold",
  acked: "Ack’d",
  note: "Note",
  clear: "✓",
  wait: "—",
  ai: "Suggested edit · AI",
};

export interface ChipProps {
  level?: ChipLevel;
  /** Defaults to the level's word: a chip always carries a word, never colour alone. */
  children?: ReactNode;
  className?: string;
}

export function Chip({ level = "tag", children, className }: ChipProps) {
  return (
    <span className={["ae-chip", `ae-chip-${level}`, className].filter(Boolean).join(" ")}>
      {children ?? WORDS[level] ?? ""}
    </span>
  );
}
