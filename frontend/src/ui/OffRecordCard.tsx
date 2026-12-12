export const NOTES_DELETED = "Unshared notes are deleted after the sharing round. Only the count is kept.";
export const ONLY_YOU = "Only you can see these.";
export const YOU_CHOOSE = "On your turn, choose what goes on the record.";

/** The privacy promise on the phone: who sees the notes, then the fixed sentence word for word. */
export function OffRecordCard({ className }: { className?: string }) {
  return (
    <p className={["ae-offrecord", "ae-paper", className].filter(Boolean).join(" ")}>
      <b aria-hidden="true">✕</b>{" "}
      <span className="ae-offrecord-lines">
        <span>{ONLY_YOU}</span>
        <span>{YOU_CHOOSE}</span>
        <span>{NOTES_DELETED}</span>
      </span>
    </p>
  );
}
