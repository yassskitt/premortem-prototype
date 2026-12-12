/** The first letters of a name's first and last words, upper-cased; one letter for a one-word name. */
export function initials(name: string): string {
  // By code point, so an initial outside the BMP stays whole.
  const firsts = name
    .trim()
    .split(/\s+/)
    .map((word) => [...word][0]?.toUpperCase() ?? "");
  return firsts.length > 1 ? `${firsts[0]}${firsts[firsts.length - 1]}` : (firsts[0] ?? "");
}

/** A name's initials in an outlined circle. The name itself is read beside it, so this is hidden from screen readers. */
export function Monogram({ name, className }: { name: string; className?: string }) {
  return (
    <span className={["ae-monogram", className].filter(Boolean).join(" ")} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
