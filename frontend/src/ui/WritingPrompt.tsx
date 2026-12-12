/** Off the record's second prompt, with "we" in italics. The phone and console end it "caused
 * this"; the shared screen, "led here". */
export function WritingPrompt({ ending = "caused this" }: { ending?: "caused this" | "led here" }) {
  return (
    <>
      Name something <em>we</em> did, or didn't do, that {ending}.
    </>
  );
}

/** Under the prompt on the shared screen. */
export const WRITING_PROMPT_STANDFIRST = "Not the market. Not luck. Something we could change.";
