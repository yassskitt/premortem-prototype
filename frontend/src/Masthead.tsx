/** "Friday, April 2, 2027" for an ISO date, the same wherever the browser is. */
export function formatEditionDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "full", timeZone: "UTC" });
}

export function Masthead({ date }: { date?: string }) {
  return (
    <header className="masthead">
      <p className="masthead-name">The Advance Edition</p>
      {date && <p className="masthead-date">{formatEditionDate(date)}</p>}
    </header>
  );
}
