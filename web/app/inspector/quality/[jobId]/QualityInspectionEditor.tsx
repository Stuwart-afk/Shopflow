"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import StaffFrame from "@/components/StaffFrame";
import ConfirmDialog from "@/components/ConfirmDialog";
import SuccessModal from "@/components/SuccessModal";
import VehiclePhoto from "@/components/VehiclePhoto";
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
  const [isDirty, setIsDirty] = useState(false);
  const [savedAt, setSavedAt] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState("");
  const [submittedMessage, setSubmittedMessage] = useState("");
  const [validationError, setValidationError] = useState("");
  const [showPriorAttempts, setShowPriorAttempts] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await staffApi.getQualityInspectionContext(jobId);
      setJob(data);
      const latest = data.quality_inspections?.[0] ?? null;
      setAttempt(latest);
      setChecks((latest?.checklist_items ?? []).map(toCheck));
      setNotes(latest?.notes ?? "");
      setIsDirty(false);
      if (latest?.updated_at && latest.status === "draft") {
        setSavedAt(
          new Date(latest.updated_at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        );
      }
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

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty && canEdit) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty, canEdit]);

  useRealtimeSync(() => {
    if (!canEdit && !saving) void load();
  }, ["repair_jobs"]);

  const updateCheck = (index: number, patch: Partial<Check>) => {
    setIsDirty(true);
    setChecks((items) =>
      items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    );
  };

  const passAllRemaining = () => {
    setIsDirty(true);
    setChecks((items) =>
      items.map((item) =>
        !item.result ? { ...item, result: "pass", failure_reason: null } : item,
      ),
    );
  };

  const buildUpdatePayload = () => ({
    notes,
    checklist_items: checks.map((check) => ({
      id: check.id,
      ...(check.result ? { result: check.result } : {}),
      notes: check.notes ?? "",
      failure_reason:
        check.result === "pass" ? null : check.failure_reason ?? null,
    })),
  });

  const saveDraft = async (opts: { silent?: boolean } = {}) => {
    if (!attempt || !canEdit) return false;
    if (!opts.silent) setSaving(true);
    setError("");
    try {
      const saved = await staffApi.updateQualityInspection(
        jobId,
        attempt.id,
        buildUpdatePayload(),
      );
      setAttempt(saved);
      setChecks((saved.checklist_items ?? []).map(toCheck));
      setIsDirty(false);
      setSavedAt(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      );
      return true;
    } catch (requestError: unknown) {
      setError(getErrorMessage(requestError, "Unable to save the draft."));
      return false;
    } finally {
      if (!opts.silent) setSaving(false);
    }
  };

  const addCheck = async () => {
    if (!attempt || !extraLabel.trim() || !canEdit) return;
    setSaving(true);
    setError("");
    try {
      if (isDirty) {
        await staffApi.updateQualityInspection(
          jobId,
          attempt.id,
          buildUpdatePayload(),
        );
      }
      const saved = await staffApi.addQualityInspectionCheck(
        jobId,
        attempt.id,
        extraLabel.trim(),
      );
      setAttempt(saved);
      setChecks((saved.checklist_items ?? []).map(toCheck));
      setExtraLabel("");
      setIsDirty(false);
      setSavedAt(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      );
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
    setSaving(true);
    try {
      const saved = await saveDraft({ silent: true });
      if (!saved) return;
      const submitted = await staffApi.submitQualityInspection(jobId, attempt.id);
      setSubmittedMessage(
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
  const initialFindings = job?.inspection_report?.findings ?? [];
  const priorAttempts = (job?.quality_inspections ?? []).slice(1);
  const totalChecks = checks.length;
  const checkedCount = useMemo(
    () => checks.filter((c) => c.result === "pass" || c.result === "fail").length,
    [checks],
  );
  const passCount = useMemo(
    () => checks.filter((c) => c.result === "pass").length,
    [checks],
  );
  const failCount = useMemo(
    () => checks.filter((c) => c.result === "fail").length,
    [checks],
  );
  const hasRemainingUnmarked = checkedCount < totalChecks;
  const failedChecksSummary = checks.filter((c) => c.result === "fail");

  return (
    <StaffFrame role="inspector" active="Final QC">
      <main className="sf-page p-5 pb-28 lg:p-8 lg:pb-28 xl:p-10">
        <div className="mx-auto max-w-6xl">
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500"
          >
            <Link
              href="/inspector/dashboard?tab=quality"
              className="font-bold text-blue-600 hover:underline"
            >
              ← Assigned inspections
            </Link>
            <span>/</span>
            <span className="font-mono text-slate-700">
              {job?.job_number || "..."}
            </span>
            <span>/</span>
            <span className="text-slate-900">Final QC</span>
          </nav>

          <header className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="sf-kicker">Final quality inspection</div>
              <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-slate-900">
                Final QC workbench
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Verify approved work scope, parts/labor records, and complete the
                final inspection checklist.
              </p>
            </div>
            {job?.status && (
              <span className={statusBadgeClass(job.status)}>
                {statusLabel(job.status)}
              </span>
            )}
          </header>

          {error && (
            <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError("")}
                className="text-xs font-bold"
              >
                Dismiss
              </button>
            </div>
          )}

          <SuccessModal
            open={Boolean(submittedMessage)}
            title="Final QC Submitted"
            message={submittedMessage}
            onClose={() => setSubmittedMessage("")}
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
            <div className="mt-6 grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
              <div className="sf-card h-80 animate-pulse bg-slate-100" />
              <div className="sf-card h-96 animate-pulse bg-slate-100" />
            </div>
          ) : (
            <div className="mt-6 grid items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
              {/* Sticky Left Context Rail */}
              <aside className="space-y-4 lg:sticky lg:top-6">
                <section className="sf-card p-5">
                  <div className="flex items-center gap-3">
                    <VehiclePhoto
                      vehicle={job?.vehicle}
                      size={52}
                      className="shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-xs font-extrabold text-blue-600">
                        {job?.job_number || "Repair Job"}
                      </div>
                      <div className="truncate text-base font-bold text-slate-900">
                        {job?.vehicle?.year} {job?.vehicle?.make}{" "}
                        {job?.vehicle?.model}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {job?.vehicle?.plate_number || "—"}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="sf-card p-5">
                  <div className="sf-kicker">Approved work scope</div>
                  {approvedScope.length ? (
                    <ul className="mt-2.5 space-y-1.5 text-xs text-slate-700">
                      {approvedScope.map((item) => (
                        <li key={item.id}>
                          ✓ <b>{item.description}</b>{" "}
                          <span className="text-slate-500">
                            ({item.item_type} · qty {item.quantity})
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">
                      No approved estimate items listed.
                    </p>
                  )}
                </section>

                <section className="sf-card space-y-3 p-5 text-xs">
                  <div className="sf-kicker">Mechanic work recorded</div>
                  <div>
                    <div className="font-bold text-slate-700">
                      Work performed
                    </div>
                    <p className="mt-1 whitespace-pre-wrap leading-5 text-slate-600">
                      {job?.work_performed || "No work summary recorded."}
                    </p>
                  </div>
                  {(job?.parts_used?.length ?? 0) > 0 && (
                    <div className="border-t border-slate-100 pt-2.5">
                      <div className="font-bold text-slate-700">Parts used</div>
                      <ul className="mt-1 space-y-1 text-slate-600">
                        {(job?.parts_used || []).map((p) => (
                          <li key={p.id}>
                            • {p.quantity}× {p.part_name}
                            {p.notes ? ` (${p.notes})` : ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {(job?.labor_entries?.length ?? 0) > 0 && (
                    <div className="border-t border-slate-100 pt-2.5">
                      <div className="font-bold text-slate-700">
                        Labor entries
                      </div>
                      <ul className="mt-1 space-y-1 text-slate-600">
                        {(job?.labor_entries || []).map((l) => (
                          <li key={l.id}>
                            • {l.description} —{" "}
                            <span className="font-semibold">
                              {l.minutes_worked} min
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>

                <section className="sf-card p-5 text-xs">
                  <div className="sf-kicker">Initial inspection findings</div>
                  {initialFindings.length > 0 ? (
                    <ul className="mt-2.5 space-y-2 text-slate-700">
                      {initialFindings.map((f, idx) => (
                        <li
                          key={f.id || `init-${idx}`}
                          className="rounded-lg bg-slate-50 p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <b>{f.component}</b>
                            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                              {f.severity}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-600">{f.description}</p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-slate-500">
                      No initial findings attached.
                    </p>
                  )}
                </section>

                {priorAttempts.length > 0 && (
                  <section className="sf-card p-5 text-xs">
                    <button
                      type="button"
                      onClick={() => setShowPriorAttempts((open) => !open)}
                      className="flex w-full items-center justify-between text-left"
                    >
                      <span className="sf-kicker">
                        Earlier QC attempts ({priorAttempts.length})
                      </span>
                      <span className="font-bold text-blue-600">
                        {showPriorAttempts ? "Hide" : "Show"}
                      </span>
                    </button>
                    {showPriorAttempts && (
                      <div className="mt-3 space-y-2.5">
                        {priorAttempts.map((prior) => (
                          <div
                            key={prior.id}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <b>Attempt #{prior.attempt_number}</b>
                              <span
                                className={
                                  prior.outcome === "passed"
                                    ? "font-bold text-emerald-700"
                                    : "font-bold text-red-700"
                                }
                              >
                                {prior.outcome === "passed"
                                  ? "Passed"
                                  : prior.outcome === "failed"
                                    ? "Failed"
                                    : "Draft"}
                              </span>
                            </div>
                            {prior.submitted_at && (
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                {new Date(prior.submitted_at).toLocaleString()}
                              </div>
                            )}
                            {(prior.checklist_items ?? [])
                              .filter((item) => item.result === "fail")
                              .map((item) => (
                                <p
                                  key={item.id}
                                  className="mt-1.5 text-red-700"
                                >
                                  • <b>{item.label}:</b> {item.failure_reason}
                                </p>
                              ))}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </aside>

              {/* Right Main Workspace */}
              <div className="space-y-5">
                {canStart && (
                  <section className="sf-card flex flex-wrap items-center justify-between gap-4 border-blue-200 bg-blue-50/60 p-5">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        Ready for final quality check
                      </h2>
                      <p className="mt-1 text-xs text-slate-600">
                        Start this final QC attempt to lock the checklist items
                        from the approved scope and verify the repair.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={start}
                      className="sf-primary rounded-lg px-5 py-2.5 text-xs font-bold"
                    >
                      {saving ? "Starting..." : "Start final inspection →"}
                    </button>
                  </section>
                )}

                {job?.status === "in_progress" &&
                  attempt?.outcome === "failed" && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                      The mechanic is correcting failed items from Attempt{" "}
                      {attempt.attempt_number}. Reinspection becomes available
                      once the job is resubmitted.
                    </div>
                  )}

                {attempt && (
                  <section className="sf-card p-5 lg:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                      <div>
                        <h2 className="font-bold text-slate-900">
                          Checklist · Attempt {attempt.attempt_number}
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {checkedCount} of {totalChecks} items verified ·{" "}
                          <span className="font-semibold text-emerald-700">
                            {passCount} pass
                          </span>
                          {failCount > 0 && (
                            <>
                              {" · "}
                              <span className="font-semibold text-red-700">
                                {failCount} fail
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {canEdit && hasRemainingUnmarked && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={passAllRemaining}
                            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                          >
                            ✓ Pass all remaining
                          </button>
                        )}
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
                    </div>

                    {/* Progress bar */}
                    <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full transition-all ${
                          failCount > 0 ? "bg-amber-500" : "bg-emerald-600"
                        }`}
                        style={{
                          width: `${totalChecks > 0 ? Math.round((checkedCount / totalChecks) * 100) : 0}%`,
                        }}
                      />
                    </div>

                    <div className="mt-5 space-y-4">
                      {checks.map((check, index) => {
                        const failReasonLen = (
                          check.failure_reason ?? ""
                        ).trim().length;
                        const borderAccent =
                          check.result === "pass"
                            ? "border-l-4 border-l-emerald-500"
                            : check.result === "fail"
                              ? "border-l-4 border-l-red-600"
                              : "border-l-4 border-l-slate-300";

                        return (
                          <article
                            key={check.id}
                            className={`rounded-xl border border-slate-200 p-4 ${borderAccent}`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <h3 className="font-bold text-slate-800">
                                {check.label}
                              </h3>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                                  check.is_required
                                    ? "bg-slate-100 text-slate-700"
                                    : "bg-slate-50 text-slate-500"
                                }`}
                              >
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
                                className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                                  check.result === "pass"
                                    ? "bg-emerald-600 text-white"
                                    : "bg-slate-100 text-slate-700 hover:bg-emerald-50"
                                } disabled:opacity-65`}
                              >
                                Pass
                              </button>
                              <button
                                type="button"
                                disabled={!canEdit || saving}
                                onClick={() =>
                                  updateCheck(index, { result: "fail" })
                                }
                                className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                                  check.result === "fail"
                                    ? "bg-red-600 text-white"
                                    : "bg-slate-100 text-slate-700 hover:bg-red-50"
                                } disabled:opacity-65`}
                              >
                                Fail
                              </button>
                            </div>

                            {check.result === "fail" && (
                              <div className="mt-3">
                                <label className="text-xs font-bold text-red-700">
                                  Failure reason (required)
                                </label>
                                <textarea
                                  disabled={!canEdit}
                                  value={check.failure_reason ?? ""}
                                  onChange={(event) =>
                                    updateCheck(index, {
                                      failure_reason: event.target.value,
                                    })
                                  }
                                  className="sf-input mt-1 min-h-20 w-full p-3 text-sm"
                                  placeholder="Explain what failed and what must be corrected (min 15 chars)"
                                />
                                <div
                                  className={`mt-1 text-[11px] font-semibold ${
                                    failReasonLen >= 15
                                      ? "text-emerald-700"
                                      : "text-red-600"
                                  }`}
                                >
                                  {failReasonLen} / 15 minimum characters
                                </div>
                              </div>
                            )}

                            {canEdit ? (
                              <textarea
                                value={check.notes ?? ""}
                                onChange={(event) =>
                                  updateCheck(index, {
                                    notes: event.target.value,
                                  })
                                }
                                className="sf-input mt-3 min-h-16 w-full p-3 text-sm"
                                placeholder="Optional check notes"
                              />
                            ) : (
                              check.notes?.trim() && (
                                <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                                  <b>Note:</b> {check.notes}
                                </p>
                              )
                            )}
                          </article>
                        );
                      })}
                    </div>

                    {canEdit && (
                      <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-5">
                        <input
                          value={extraLabel}
                          onChange={(event) =>
                            setExtraLabel(event.target.value)
                          }
                          className="sf-input min-w-[220px] flex-1 p-3 text-sm"
                          placeholder="Add an additional required check item..."
                        />
                        <button
                          type="button"
                          disabled={saving || !extraLabel.trim()}
                          onClick={addCheck}
                          className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                        >
                          {saving ? "Working..." : "+ Add check"}
                        </button>
                      </div>
                    )}

                    {canEdit ? (
                      <div className="mt-5">
                        <label className="text-xs font-bold text-slate-600">
                          Overall final quality inspection notes
                        </label>
                        <textarea
                          value={notes}
                          onChange={(event) => {
                            setIsDirty(true);
                            setNotes(event.target.value);
                          }}
                          className="sf-input mt-1.5 min-h-24 w-full p-3 text-sm"
                          placeholder="Overall final quality inspection notes"
                        />
                      </div>
                    ) : (
                      notes.trim() && (
                        <div className="mt-5 rounded-xl bg-slate-50 p-4 text-xs text-slate-700">
                          <div className="font-bold text-slate-800">
                            Overall inspection notes
                          </div>
                          <p className="mt-1 whitespace-pre-wrap">{notes}</p>
                        </div>
                      )
                    )}

                    {!canEdit && attempt.status !== "draft" && (
                      <div
                        className={`mt-5 rounded-xl border p-4 text-xs ${
                          attempt.outcome === "passed"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                            : "border-red-200 bg-red-50 text-red-900"
                        }`}
                      >
                        <div className="font-extrabold uppercase tracking-wide">
                          Submitted ·{" "}
                          {attempt.outcome === "passed" ? "PASS" : "FAIL"}
                        </div>
                        {attempt.outcome === "failed" &&
                          failedChecksSummary.map((check) => (
                            <p key={check.id} className="mt-1.5">
                              • <b>{check.label}:</b> {check.failure_reason}
                            </p>
                          ))}
                        {attempt.submitted_at && (
                          <div className="mt-2 opacity-80">
                            Submitted{" "}
                            {new Date(attempt.submitted_at).toLocaleString()}
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                )}

                {canEdit && (
                  <div className="sf-card sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 border-slate-300 bg-white/95 px-5 py-3.5 shadow-lg backdrop-blur">
                    <div className="text-xs">
                      {isDirty ? (
                        <span className="font-bold text-amber-700">
                          ● Unsaved changes
                        </span>
                      ) : savedAt ? (
                        <span className="font-semibold text-emerald-700">
                          ✓ Draft saved at {savedAt}
                        </span>
                      ) : (
                        <span className="text-slate-500">
                          Save draft anytime or submit final pass / fail.
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void saveDraft()}
                        className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-blue-400 disabled:opacity-50"
                      >
                        {saving ? "Saving..." : "Save draft"}
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={submit}
                        className="sf-primary rounded-lg px-5 py-2.5 text-xs font-bold disabled:opacity-50"
                      >
                        Submit pass / fail
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      <ConfirmDialog
        open={confirmOpen}
        title="Submit final quality inspection?"
        description="This final inspection attempt will be saved and locked. Passed jobs move to ready for pickup; failed jobs return to the mechanic."
        confirmLabel="Submit pass / fail"
        busy={saving}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmSubmit()}
      />
    </StaffFrame>
  );
}
