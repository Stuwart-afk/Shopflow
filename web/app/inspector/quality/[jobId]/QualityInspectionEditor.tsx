"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import StaffFrame from "@/components/StaffFrame";
import ConfirmDialog from "@/components/ConfirmDialog";
import SuccessModal from "@/components/SuccessModal";
import { staffApi } from "@/lib/api";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import {
  getErrorMessage,
  type ChecklistItem,
  type QualityInspectionAttempt,
  type RepairJob,
} from "@/lib/types";
import {
  currentEstimateItems,
  statusBadgeClass,
  statusLabel,
} from "@/lib/workflow";

type Check = {
  id: string;
  label: string;
  is_required: boolean;
  result?: "pass" | "fail" | null;
  notes?: string | null;
  failure_reason?: string | null;
};

const toCheck = (item: ChecklistItem): Check => ({
  id: item.id,
  label: item.label,
  is_required: Boolean(item.is_required),
  result: item.result === "pass" || item.result === "fail" ? item.result : null,
  notes: item.notes,
  failure_reason: item.failure_reason,
});

export default function QualityInspectionEditor({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<RepairJob | null>(null);
  const [attempt, setAttempt] = useState<QualityInspectionAttempt | null>(null);
  const [checks, setChecks] = useState<Check[]>([]);
  const [notes, setNotes] = useState("");
  const [extraLabel, setExtraLabel] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [validationError, setValidationError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await staffApi.getQualityInspectionContext(jobId);
      setJob(data);
      const latest = data.quality_inspections?.[0] ?? null;
      setAttempt(latest);
      setChecks((latest?.checklist_items ?? []).map(toCheck));
      setNotes(latest?.notes ?? "");
      setError("");
    } catch (requestError: unknown) {
      setError(
        getErrorMessage(requestError, "Unable to load final inspection."),
      );
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const start = async () => {
    setSaving(true);
    setError("");
    try {
      await staffApi.startQualityInspection(jobId);
      await load();
    } catch (requestError: unknown) {
      setError(
        getErrorMessage(requestError, "Unable to start final inspection."),
      );
    } finally {
      setSaving(false);
    }
  };

  const canEdit = job?.status === "quality_check" && attempt?.status === "draft";
  const canStart =
    job?.status === "completed_for_quality_check" ||
    (job?.status === "quality_check" && !attempt);

  useRealtimeSync(() => {
    if (!canEdit && !saving) void load();
  }, ["repair_jobs"]);

  const updateCheck = (index: number, patch: Partial<Check>) =>
    setChecks((items) =>
      items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    );

  const saveDraft = async () => {
    if (!attempt || !canEdit) return false;
    setSaving(true);
    setError("");
    try {
      const saved = await staffApi.updateQualityInspection(jobId, attempt.id, {
        notes,
        checklist_items: checks.map((check) => ({
          id: check.id,
          ...(check.result ? { result: check.result } : {}),
          notes: check.notes ?? "",
          failure_reason:
            check.result === "pass" ? null : check.failure_reason ?? null,
        })),
      });
      setAttempt(saved);
      setChecks((saved.checklist_items ?? []).map(toCheck));
      setMessage("Draft saved.");
      return true;
    } catch (requestError: unknown) {
      setError(getErrorMessage(requestError, "Unable to save the draft."));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const addCheck = async () => {
    if (!attempt || !extraLabel.trim()) return;
    setSaving(true);
    try {
      const saved = await staffApi.addQualityInspectionCheck(
        jobId,
        attempt.id,
        extraLabel.trim(),
      );
      setAttempt(saved);
      setChecks((saved.checklist_items ?? []).map(toCheck));
      setExtraLabel("");
    } catch (requestError: unknown) {
      setError(getErrorMessage(requestError, "Unable to add the check."));
    } finally {
      setSaving(false);
    }
  };

  const submit = () => {
    if (!attempt || !canEdit) return;
    if (checks.some((check) => check.is_required && !check.result)) {
      const msg = "Mark every required check pass or fail before submitting.";
      setError(msg);
      setValidationError(msg);
      return;
    }
    if (
      checks.some(
        (check) =>
          check.result === "fail" &&
          (check.failure_reason ?? "").trim().length < 15,
      )
    ) {
      const msg =
        "Each failed check needs a meaningful reason of at least 15 characters.";
      setError(msg);
      setValidationError(msg);
      return;
    }
    setConfirmOpen(true);
  };

  const confirmSubmit = async () => {
    if (!attempt || !canEdit) return;
    setConfirmOpen(false);
    const saved = await saveDraft();
    if (!saved) return;
    setSaving(true);
    try {
      const submitted = await staffApi.submitQualityInspection(jobId, attempt.id);
      setMessage(
        submitted.outcome === "passed"
          ? "Inspection passed; job is ready for pickup."
          : "Inspection failed; job returned for corrections.",
      );
      await load();
    } catch (requestError: unknown) {
      setError(
        getErrorMessage(requestError, "Unable to submit final inspection."),
      );
    } finally {
      setSaving(false);
    }
  };

  const approvedScope = currentEstimateItems(job).filter(
    (item) => item.decision === "approved",
  );

  return (
    <StaffFrame role="inspector" active="Assigned inspections">
      <main className="sf-page p-5 lg:p-8 xl:p-10">
        <div className="mx-auto max-w-5xl">
          <Link
            href="/inspector/dashboard"
            className="text-xs font-bold text-blue-600 hover:underline"
          >
            ← Back to assigned inspections
          </Link>

          <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="sf-kicker">Final quality inspection</div>
              <h1 className="mt-2 text-3xl font-bold tracking-tight">
                Final inspection
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                {job?.job_number} · {job?.vehicle?.make} {job?.vehicle?.model} ·{" "}
                {job?.vehicle?.plate_number}
              </p>
            </div>
            {job?.status && (
              <span className={statusBadgeClass(job.status)}>
                {statusLabel(job.status)}
              </span>
            )}
          </div>

          {error && (
            <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-3.5 text-sm text-red-700">
              {error}
            </div>
          )}
          <SuccessModal
            open={Boolean(message)}
            title="Quality Check Updated"
            message={message}
            onClose={() => setMessage("")}
          />
          {validationError && (
            <div
              className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4"
              role="dialog"
              aria-modal="true"
              onClick={() => setValidationError("")}
            >
              <div
                className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
                onClick={(event) => event.stopPropagation()}
              >
                <span className="inline-flex rounded-full bg-red-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-red-700">
                  Validation required
                </span>
                <h2 className="mt-3 text-lg font-bold text-slate-900">
                  Cannot submit final inspection
                </h2>
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
                  {validationError}
                </div>
                <button
                  type="button"
                  onClick={() => setValidationError("")}
                  className="sf-primary mt-5 w-full rounded-lg px-4 py-2.5 text-xs font-bold"
                >
                  OK
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="sf-card mt-6 p-8 text-sm text-slate-500">
              Loading final inspection...
            </div>
          ) : (
            <>
              <section className="sf-card mt-6 grid gap-4 p-5 md:grid-cols-2">
                <div>
                  <div className="sf-kicker">Approved work scope</div>
                  {approvedScope.length ? (
                    <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
                      {approvedScope.map((item) => (
                        <li key={item.id}>
                          ✓ <b>{item.description}</b> ({item.item_type} · qty{" "}
                          {item.quantity})
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">
                      No approved estimate items listed.
                    </p>
                  )}
                </div>
                <div>
                  <div className="sf-kicker">Mechanic work recorded</div>
                  <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-700">
                    {job?.work_performed || "No work summary recorded."}
                  </p>
                  {(job?.parts_used?.length ?? 0) > 0 && (
                    <div className="mt-2 text-xs text-slate-600">
                      <b>Parts used:</b>{" "}
                      {(job?.parts_used || [])
                        .map((p) => `${p.quantity}× ${p.part_name}`)
                        .join(", ")}
                    </div>
                  )}
                </div>
              </section>

              {canStart && (
                <button
                  disabled={saving}
                  onClick={start}
                  className="sf-primary mt-6 rounded-lg px-5 py-2.5 text-xs font-bold"
                >
                  {saving ? "Starting..." : "Start final inspection →"}
                </button>
              )}

              {job?.status === "in_progress" && attempt?.outcome === "failed" && (
                <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  The mechanic is correcting failed items from Attempt{" "}
                  {attempt.attempt_number}. Reinspection becomes available once the job is resubmitted.
                </div>
              )}

              {attempt && (
                <section className="sf-card mt-6 p-5 lg:p-6">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                    <h2 className="font-bold text-slate-900">
                      Checklist · Attempt {attempt.attempt_number}
                    </h2>
                    <span
                      className={statusBadgeClass(
                        attempt.status === "draft"
                          ? "draft"
                          : attempt.outcome ?? "submitted",
                      )}
                    >
                      {attempt.status === "draft"
                        ? "Draft"
                        : statusLabel(attempt.outcome ?? "submitted")}
                    </span>
                  </div>

                  <div className="mt-4 space-y-4">
                    {checks.map((check, index) => (
                      <article
                        key={check.id}
                        className="rounded-xl border border-slate-200 p-4"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <h3 className="font-bold text-slate-800">
                            {check.label}
                          </h3>
                          <span className="text-xs font-semibold text-slate-500">
                            {check.is_required ? "Required" : "Optional"}
                          </span>
                        </div>
                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            disabled={!canEdit || saving}
                            onClick={() =>
                              updateCheck(index, {
                                result: "pass",
                                failure_reason: null,
                              })
                            }
                            className={`rounded-lg px-4 py-2 text-xs font-bold ${
                              check.result === "pass"
                                ? "bg-emerald-600 text-white"
                                : "bg-slate-100 text-slate-700 hover:bg-emerald-50"
                            }`}
                          >
                            Pass
                          </button>
                          <button
                            type="button"
                            disabled={!canEdit || saving}
                            onClick={() => updateCheck(index, { result: "fail" })}
                            className={`rounded-lg px-4 py-2 text-xs font-bold ${
                              check.result === "fail"
                                ? "bg-red-600 text-white"
                                : "bg-slate-100 text-slate-700 hover:bg-red-50"
                            }`}
                          >
                            Fail
                          </button>
                        </div>
                        {check.result === "fail" && (
                          <div className="mt-3">
                            <textarea
                              disabled={!canEdit}
                              value={check.failure_reason ?? ""}
                              onChange={(event) =>
                                updateCheck(index, {
                                  failure_reason: event.target.value,
                                })
                              }
                              className="sf-input min-h-20 w-full p-3 text-sm"
                              placeholder="Explain what failed and what must be corrected (min 15 chars)"
                            />
                            <div className="mt-1 text-[11px] text-slate-500">
                              {(check.failure_reason ?? "").trim().length} / 15 minimum characters
                            </div>
                          </div>
                        )}
                        <textarea
                          disabled={!canEdit}
                          value={check.notes ?? ""}
                          onChange={(event) =>
                            updateCheck(index, { notes: event.target.value })
                          }
                          className="sf-input mt-3 min-h-16 w-full p-3 text-sm"
                          placeholder="Optional check notes"
                        />
                      </article>
                    ))}
                  </div>

                  {canEdit && (
                    <div className="mt-5 flex gap-2">
                      <input
                        value={extraLabel}
                        onChange={(event) => setExtraLabel(event.target.value)}
                        className="sf-input flex-1 p-3 text-sm"
                        placeholder="Add an additional required check item..."
                      />
                      <button
                        type="button"
                        disabled={saving || !extraLabel.trim()}
                        onClick={addCheck}
                        className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                      >
                        Add check
                      </button>
                    </div>
                  )}

                  <textarea
                    disabled={!canEdit}
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    className="sf-input mt-5 min-h-24 w-full p-3 text-sm"
                    placeholder="Overall final quality inspection notes"
                  />

                  {canEdit && (
                    <div className="mt-5 flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={saveDraft}
                        className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700"
                      >
                        Save draft
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={submit}
                        className="sf-primary rounded-lg px-5 py-2.5 text-xs font-bold"
                      >
                        Submit pass / fail
                      </button>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </main>
      <ConfirmDialog
        open={confirmOpen}
        title="Submit final quality inspection?"
        description="This final inspection attempt will be locked. Passed jobs move to ready for pickup; failed jobs return to the mechanic."
        confirmLabel="Submit pass / fail"
        busy={saving}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmSubmit()}
      />
    </StaffFrame>
  );
}
