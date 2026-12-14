import { useState } from "react";
import { staffApi } from "@/lib/api";
import { getErrorMessage, type RepairJob } from "@/lib/types";

export default function CompletionEstimate({
  job,
  refresh,
}: {
  job: RepairJob;
  refresh: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (["ready_for_pickup", "delivered", "cancelled"].includes(job.status))
    return null;
  const eta = job.estimated_completion_at;
  const manual = job.completion_source === "advisor";
  const save = async (reset: boolean) => {
    setBusy(true);
    setError("");
    try {
      await staffApi.adjustCompletion(
        job.id,
        reset ? null : new Date(value + "+08:00").toISOString(),
      );
      await refresh();
      setEditing(false);
      setValue("");
    } catch (e) {
      setError(getErrorMessage(e, "Could not update completion time."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mt-3 max-w-lg rounded-xl border border-blue-100 bg-blue-50 p-4 text-xs text-slate-700">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold">Estimated completion · Manila time</h2>
        <button
          type="button"
          className="font-bold text-blue-700"
          disabled={busy}
          onClick={() => {
            setEditing(!editing);
            setError("");
          }}
        >
          {editing ? "Close" : "Adjust estimate"}
        </button>
      </div>
      <p className="my-1 text-base font-bold text-slate-900">
        {eta
          ? new Date(eta).toLocaleString("en-PH", {
              timeZone: "Asia/Manila",
              dateStyle: "medium",
              timeStyle: "short",
            })
          : job.status === "on_hold"
            ? "Paused until work resumes"
            : "Schedule needs review"}
      </p>
      <p>
        {manual
          ? "Set by staff"
          : job.work_started_at
            ? "Based on work start and recorded holds"
            : "Based on appointment and service duration"}
        . Timing may change.
      </p>
      {eta && new Date(eta) < new Date() && (
        <p className="mt-1 font-bold text-amber-800">
          Estimate passed. Update the customer.
        </p>
      )}
      {editing && (
        <div className="mt-3 space-y-2">
          <label className="block">
            Revised completion (Manila time)
            <input
              type="datetime-local"
              className="sf-input mt-1 block max-w-full bg-white p-2"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          <p>
            Customers will see this estimate until you restore automatic timing.
            Check the appointment queue for conflicts after extending a repair.
          </p>
          <button
            type="button"
            className="sf-primary rounded-lg p-2 disabled:opacity-50"
            disabled={!value || busy}
            onClick={() => void save(false)}
          >
            Save completion estimate
          </button>
          {manual && (
            <button
              type="button"
              className="ml-2 font-bold text-blue-700"
              disabled={busy}
              onClick={() => void save(true)}
            >
              Restore automatic timing
            </button>
          )}
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
