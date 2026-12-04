export interface MastheadProps {
  name?: string;
  /** The edition date as it reads, e.g. "Thursday, April 1, 2027". */
  date?: string;
  className?: string;
}

export function Masthead({ name = "The Advance Edition", date, className }: MastheadProps) {
  return (
    <header className={["ae-masthead", className].filter(Boolean).join(" ")}>
      <span className="ae-masthead-name">{name}</span>
      {date && <span className="ae-masthead-date">{date}</span>}
    </header>
  );
}
