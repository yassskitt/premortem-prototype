import type { Correction, CorrectionItem, CorrectionPart } from "./api";
import { list } from "./words";

function partName(item: CorrectionItem, part: CorrectionPart): string {
  if (part === "fix") return item.accepted ? "a reason to accept the risk" : "a fix";
  return part === "owner" ? "an owner" : "a sign to watch";
}

export const READY_HINT = "Every top item needs a fix or an accepted risk, an owner and a sign to watch.";

/** The order a missing part is filled in, and so the field "Go to" focuses first. */
const PART_ORDER: CorrectionPart[] = ["fix", "owner", "sign"];

/** L4: the first top item still missing a part, its place (the lead is 1), what it needs, and the
 * field to fill first; null when the edition is ready to print. */
export function notReadyToPrint(
  correction: Correction,
): { place: number; item: CorrectionItem; needs: string; field: string } | null {
  const index = correction.items.findIndex((i) => i.missing.length > 0);
  if (index < 0) return null;
  const item = correction.items[index]!;
  const missing = PART_ORDER.filter((p) => item.missing.includes(p));
  return {
    place: index + 1,
    item,
    needs: list(missing.map((p) => partName(item, p))),
    field: `${missing[0]}-${item.id}`,
  };
}
