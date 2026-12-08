"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import StaffFrame from "@/components/StaffFrame";
import ConfirmDialog from "@/components/ConfirmDialog";
import SuccessModal from "@/components/SuccessModal";
import api, { staffApi } from "@/lib/api";
import { statusBadgeClass, statusLabel } from "@/lib/workflow";

type Finding = {
  id?: string;
  component: string;
  description: string;
  result: string;
  severity: "low" | "medium" | "high" | "critical";
  recommendation: string;
  source: "requested_service" | "discovered_issue";
};

const blank = (): Finding => ({
  component: "",
  description: "",
  result: "",
  severity: "low",
  recommendation: "",
  source: "requested_service",
});

export default function InspectionReportEditor({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<any>(null);
  const [report, setReport] = useState<any>(null);
  const [findings, setFindings] = useState<Finding[]>([blank()]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    Promise.all([
      api.get("/repair-jobs/inspector-assigned").catch(() => ({ data: [] })),
      staffApi.getInspectionReport(jobId).catch((requestError: any) => {
        if (requestError.response?.status !== 404) {
          throw requestError;
        }
        return null;
      }),
    ])
      .then(([assignedRes, data]) => {
        const matched = (assignedRes?.data || []).find(
          (entry: any) => entry.id === jobId,
        );
        setJob(matched || null);
        if (data) {
          setReport(data);
          setFindings(data?.findings?.length ? data.findings : [blank()]);
        }
      })
      .catch((requestError: any) => {
        setError(
          requestError.response?.data?.message ||
            "Unable to load inspection report.",
        );
      })
      .finally(() => setLoading(false));
  }, [jobId]);

  const update = (index: number, field: keyof Finding, value: string) => {
    setFindings((items) =>
      items.map((item, itemIndex) =>
        itemIndex === index ? ({ ...item, [field]: value } as Finding) : item,
      ),
    );
  };

  const save = async () => {
    if (
      findings.some(
        (item) =>
          !item.component.trim() ||
          !item.description.trim() ||
          !item.result.trim() ||
          !item.recommendation.trim(),
      )
    ) {
      setError("Complete every required finding field before saving.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const saved = report
        ? await staffApi.updateInspectionReport(jobId, findings)
        : await staffApi.createInspectionReport(jobId, findings);
      setReport(saved);
      setFindings(saved.findings);
      setMessage("Draft saved.");
    } catch (requestError: any) {
      setError(
        requestError.response?.data?.message ||
          "Unable to save inspection draft.",
      );
    } finally {
      setSaving(false);
    }
  };

  const submit = () => {
    if (!report) {
      setError("Save the draft before submitting.");
      return;
    }
    setConfirmOpen(true);
  };

  const confirmSubmit = async () => {
    if (!report) return;
    setConfirmOpen(false);
    setSaving(true);
    setError("");
    try {
      const submitted = await staffApi.submitInspectionReport(jobId);
      setReport(submitted);
      setFindings(submitted.findings);
      setMessage("Inspection report submitted to the Service Advisor.");
    } catch (requestError: any) {
      setError(
        requestError.response?.data?.message ||
          "Unable to submit inspection report.",
      );
    } finally {
      setSaving(false);
    }
  };

  const readOnly = report?.status === "submitted";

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
              <div className="sf-kicker">Initial inspection</div>
              <h1 className="mt-2 text-3xl font-bold tracking-tight">
                Inspection findings
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Record vehicle observations and recommendations. Findings do not authorize repairs on their own.
              </p>
            </div>
            {readOnly ? (
              <span className="sf-status sf-status-success">
                Submitted{" "}
                {report.submitted_at
                  ? new Date(report.submitted_at).toLocaleString()
                  : ""}
              </span>
            ) : (
              <div className="flex gap-2">
                <button
                  disabled={saving || loading}
                  onClick={save}
                  className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold"
                >
                  {saving ? "Saving..." : "Save draft"}
                </button>
                <button
                  disabled={saving || loading || !report}
                  onClick={submit}
                  className="rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  Submit report
                </button>
              </div>
            )}
          </div>

          {job && (
            <section className="sf-card mt-5 grid gap-4 p-5 sm:grid-cols-3">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Repair job & vehicle
                </div>
                <div className="mt-1 font-mono text-xs font-bold text-blue-600">
                  {job.job_number}
                </div>
                <div className="font-bold text-slate-900">
                  {job.vehicle?.year} {job.vehicle?.make} {job.vehicle?.model}
                </div>
                <div className="font-mono text-xs text-slate-500">
                  {job.vehicle?.plate_number}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Requested service
                </div>
                <div className="mt-1 font-bold text-slate-900">
                  {job.appointment?.service?.name || "Inspection"}
                </div>
                <div className="mt-1">
                  <span className={statusBadgeClass(job.status)}>
                    {statusLabel(job.status)}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Customer complaint
                </div>
                <p className="mt-1 text-xs leading-5 text-slate-700">
                  {job.complaint || "No complaint recorded."}
                </p>
              </div>
            </section>
          )}

          {error && (
            <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-3.5 text-sm text-red-700">
              {error}
            </div>
          )}
          <SuccessModal
            open={Boolean(message)}
            title="Inspection Saved"
            message={message}
            onClose={() => setMessage("")}
          />

          {loading ? (
            <div className="sf-card mt-6 p-8 text-sm text-slate-500">
              Loading inspection report...
            </div>
          ) : (
            <div className="mt-6 space-y-5">
              {findings.map((finding, index) => {
                const isSafety = ["high", "critical"].includes(finding.severity);
                return (
                  <article
                    className="sf-card p-5"
                    key={finding.id || `new-${index}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="font-bold text-slate-900">
                        Finding {index + 1}
                      </h2>
                      <div className="flex items-center gap-2">
                        {isSafety && (
                          <span className="sf-status sf-status-danger">
                            Safety concern
                          </span>
                        )}
                        {!readOnly && findings.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setFindings((items) =>
                                items.filter((_, i) => i !== index),
                              )
                            }
                            className="text-xs font-bold text-red-600 hover:underline"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 grid gap-4 md:grid-cols-2">
                      <label className="text-xs font-bold text-slate-600">
                        Component / system *
                        <input
                          disabled={readOnly}
                          value={finding.component}
                          onChange={(e) =>
                            update(index, "component", e.target.value)
                          }
                          className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                          placeholder="e.g. Front brake pads"
                        />
                      </label>
                      <div className="text-xs font-bold text-slate-600">
                        Severity *
                        <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                          {(["low", "medium", "high", "critical"] as const).map(
                            (level) => (
                              <button
                                key={level}
                                type="button"
                                disabled={readOnly}
                                onClick={() => update(index, "severity", level)}
                                className={`rounded-lg border px-2 py-2 text-xs font-bold capitalize ${
                                  finding.severity === level
                                    ? ["high", "critical"].includes(level)
                                      ? "border-red-600 bg-red-600 text-white"
                                      : "border-blue-600 bg-blue-600 text-white"
                                    : "border-slate-200 bg-white text-slate-600"
                                }`}
                              >
                                {level}
                              </button>
                            ),
                          )}
                        </div>
                      </div>
                      <label className="text-xs font-bold text-slate-600">
                        Observed result *
                        <input
                          disabled={readOnly}
                          value={finding.result}
                          onChange={(e) =>
                            update(index, "result", e.target.value)
                          }
                          className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                          placeholder="e.g. 2mm pad thickness remaining"
                        />
                      </label>
                      <label className="text-xs font-bold text-slate-600">
                        Source *
                        <select
                          disabled={readOnly}
                          value={finding.source}
                          onChange={(e) =>
                            update(index, "source", e.target.value)
                          }
                          className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                        >
                          <option value="requested_service">
                            Customer-requested service
                          </option>
                          <option value="discovered_issue">
                            Discovered during inspection
                          </option>
                        </select>
                      </label>
                      <label className="text-xs font-bold text-slate-600 md:col-span-2">
                        Description *
                        <textarea
                          disabled={readOnly}
                          rows={2}
                          value={finding.description}
                          onChange={(e) =>
                            update(index, "description", e.target.value)
                          }
                          className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                          placeholder="Describe condition observed..."
                        />
                      </label>
                      <label className="text-xs font-bold text-slate-600 md:col-span-2">
                        Recommendation *
                        <textarea
                          disabled={readOnly}
                          rows={2}
                          value={finding.recommendation}
                          onChange={(e) =>
                            update(index, "recommendation", e.target.value)
                          }
                          className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                          placeholder="Recommended advisor/estimate action..."
                        />
                      </label>
                    </div>
                  </article>
                );
              })}

              {!readOnly && (
                <button
                  type="button"
                  onClick={() => setFindings((items) => [...items, blank()])}
                  className="w-full rounded-2xl border border-dashed border-blue-300 bg-blue-50/50 py-3.5 text-xs font-bold text-blue-700 hover:bg-blue-50"
                >
                  + Add another inspection finding
                </button>
              )}
            </div>
          )}
        </div>
      </main>
      <ConfirmDialog
        open={confirmOpen}
        title="Submit inspection report?"
        description="Submitted findings are locked and sent directly to the Service Advisor to prepare the estimate."
        confirmLabel="Submit report"
        busy={saving}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmSubmit()}
      />
    </StaffFrame>
  );
}
