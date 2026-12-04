import type { ReactNode } from "react";

export interface PieceProps {
  /** The shared reason, quoted. */
  text: string;
  /** The contributor who shared it, by name. */
  author?: string;
  /** What sits under the piece: who else said it, questions, actions. */
  children?: ReactNode;
  className?: string;
}

/** One shared reason, on the record, by name. */
export function Piece({ text, author, children, className }: PieceProps) {
  return (
    <div className={["ae-piece", className].filter(Boolean).join(" ")}>
      <p className="ae-piece-text">
        {author && (
          <>
            <span className="ae-piece-author">{author}</span>:{" "}
          </>
        )}
        <q className="ae-piece-quote">{text}</q>
      </p>
      {children}
    </div>
  );
}
