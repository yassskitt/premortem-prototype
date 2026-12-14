/** The label for the press day's optional success line, where it is set and where it is read. */
export const SUCCESS_LOOKS_LIKE = "Success looks like";

export function voteCount(n: number): string {
  return n === 1 ? "1 vote" : `${n} votes`;
}
