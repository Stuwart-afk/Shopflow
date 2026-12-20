import { useState, useEffect } from "react";
import { staffApi } from "@/lib/api";
import { type RepairJob, getErrorMessage } from "@/lib/types";

export function useReviewClock() {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const first = setTimeout(()=>setNow(Date.now()),0);
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => {clearTimeout(first);clearInterval(timer)};
  }, []);
  return now;
}
export const formatTime = (time: string) =>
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
  const now = useReviewClock();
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
        decision === "clarify" ? feedback.trim() : "",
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
    <section className="text-sm text-slate-700">
      {reviewable && (
        <div>
          <div className="rounded-2xl bg-blue-50 p-5 text-blue-950">
            <p className="text-xs font-semibold text-blue-700">
              Proposed finish · Manila time
            </p>
            <p className="mt-2 text-base font-semibold">
              {new Date(proposal.at).toLocaleDateString("en-PH", {
                timeZone: "Asia/Manila",
                dateStyle: "long",
              })}
            </p>
            <p className="text-3xl font-bold">
              {new Date(proposal.at).toLocaleTimeString("en-PH", {
                timeZone: "Asia/Manila",
                timeStyle: "short",
              })}
            </p>
            <p className="mt-2 text-xs">
              {job.assigned_mechanic?.name || "Assigned mechanic"}
            </p>
          </div>
          <p className="my-4">
            Last confirmed estimate ·{" "}
            {job.estimated_completion_at
              ? formatTime(job.estimated_completion_at)
              : "None yet"}
          </p>
          {proposal.note && (
            <p className="mt-1 break-words">
              Mechanic’s note &middot; {proposal.note}
            </p>
          )}
          <p className="my-2">
            Confirmation shares only the completion time with the customer.
          </p>
          {Date.parse(proposal.at) <= now && (
            <p className="mb-3 font-semibold text-amber-800">
              This time has passed. Request a revised estimate.
            </p>
          )}
          <button
            type="button"
            disabled={
              busy || Date.parse(proposal.at) <= now || !!feedback.trim()
            }
            onClick={() => void review("confirm")}
            className="sf-primary w-full rounded-xl p-3 disabled:opacity-50"
          >
            Confirm and notify customer
          </button>
          <label className="mt-3 block">
            Need a change? Ask the mechanic
            <textarea
              rows={2}
              placeholder="What needs clarification?"
              maxLength={500}
              className="sf-input mt-1 w-full p-3"
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={busy || !feedback.trim()}
            onClick={() => void review("clarify")}
            className="mt-2 rounded-xl border border-blue-200 px-4 py-3 font-bold text-blue-700 disabled:opacity-50"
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
