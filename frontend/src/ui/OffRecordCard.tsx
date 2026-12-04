const NOTES_DELETED = "Unshared notes are deleted after the sharing round. Only the count is kept.";

/** The privacy promise on the phone, word for word. */
export function OffRecordCard({ className }: { className?: string }) {
  return (
    <p className={["ae-offrecord", "ae-paper", className].filter(Boolean).join(" ")}>
      <b aria-hidden="true">✕</b> <span>{NOTES_DELETED}</span>
    </p>
  );
}
