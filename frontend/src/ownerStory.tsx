import type { Draft, Status } from "./storyDraft";
import { shortDate } from "./storyDraft";

export const STATUS_LABEL: Record<Status, string> = {
  exploring: "Exploring",
  drafted: "Drafted",
  approved: "Approved",
  committed: "Committed",
};

/** The draft under the API's names. Only a committed story carries a reason. A draft with no
 * status is sent as it is, and the server's refusal says what to fix. */
export function storyOf(draft: Draft) {
  const { status } = draft;
  return {
    name: draft.name,
    decision: draft.stmt,
    success: draft.success,
    commitment_date: draft.commit,
    edition_date: draft.horizon,
    status,
    committed_reason: status === "committed" ? draft.reason : "",
  };
}

/** A story's commitment date, edition date and status, side by side. */
export function StoryFacts({ commit, horizon, status }: { commit: string; horizon: string; status: Status | null }) {
  return (
    <dl className="account-facts">
      <div>
        <dt>Commitment</dt>
        <dd>{shortDate(commit)}</dd>
      </div>
      <div>
        <dt>Edition date</dt>
        <dd>{shortDate(horizon)}</dd>
      </div>
      <div>
        <dt>Status</dt>
        <dd>{status ? STATUS_LABEL[status] : "—"}</dd>
      </div>
    </dl>
  );
}
