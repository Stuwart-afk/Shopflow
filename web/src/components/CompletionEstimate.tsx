import { useState } from "react";
import { staffApi } from "@/lib/api";
import { type RepairJob, getErrorMessage } from "@/lib/types";

const formatTime = (time: string) =>
  new Date(time).toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    dateStyle: "medium",
    timeStyle: "short",
  });

export default function CompletionEstimate({
  job,
  refresh,
}: {
  job: RepairJob;
  refresh: () => Promise<void>;
}) {
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (
    ![
      "scheduled",
      "in_progress",
      "on_hold",
      "completed_for_quality_check",
      "quality_check",
    ].includes(job.status)
  )
    return null;
  const proposal = job.completion_proposal;
  const reviewable =
    proposal?.state === "pending" &&
    ["scheduled", "in_progress", "on_hold"].includes(job.status);
  const review = async (decision: "confirm" | "clarify") => {
    if (!proposal || busy) return;
    setBusy(true);
    setError("");
    try {
      await staffApi.reviewCompletion(
        job.id,
        proposal.id,
        decision,
        feedback.trim(),
      );
      await refresh();
      setFeedback("");
    } catch (e) {
      setError(
        getErrorMessage(
          e,
          "Could not review this proposal. Refresh to check the latest time.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mt-3 max-w-lg rounded-xl border border-blue-100 bg-blue-50 p-4 text-xs text-slate-700">
      <h2 className="font-bold text-blue-900">
        Estimated completion &middot; Manila time
      </h2>
      {job.completion_source === "review" && (
        <p className="mt-2 font-bold">
          Customer sees a time under review.{" "}
          {job.eta_review === "required"
            ? "Waiting for mechanic reassessment."
            : ""}
        </p>
      )}
      <p className="mt-2">
        {job.completion_source === "review"
          ? "Last confirmed estimate"
          : "Customer sees"}
      </p>
      <p className="text-base font-bold">
        {job.estimated_completion_at
          ? formatTime(job.estimated_completion_at)
          : "No confirmed time yet"}
      </p>
      {job.estimated_completion_at &&
        new Date(job.estimated_completion_at) < new Date() && (
          <p className="text-amber-800">
            This time has passed. Ask the mechanic for an update.
          </p>
        )}
      {!proposal && job.status === "scheduled" && (
        <p>Waiting for the mechanic to submit a time.</p>
      )}
      {proposal?.state === "clarification" && (
        <p className="mt-2">
          Clarification requested &middot; {proposal.feedback}
        </p>
      )}
      {reviewable && (
        <div className="mt-3 rounded-lg bg-white p-3">
          <p className="font-bold">
            Mechanic proposed {formatTime(proposal.at)}
          </p>
          {proposal.note && (
            <p className="mt-1 break-words">
              Internal note &middot; {proposal.note}
            </p>
          )}
          <p className="my-2">
            Confirmation shares only the completion time with the customer.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void review("confirm")}
            className="sf-primary rounded-lg p-2 disabled:opacity-50"
          >
            Confirm and notify customer
          </button>
          <label className="mt-3 block">
            Question for mechanic
            <input
              maxLength={500}
              className="sf-input mt-1 w-full"
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={busy || !feedback.trim()}
            onClick={() => void review("clarify")}
            className="mt-2 font-bold text-blue-700 disabled:opacity-50"
          >
            Request clarification
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
