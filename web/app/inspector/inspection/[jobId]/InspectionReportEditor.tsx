"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import StaffFrame from "@/components/StaffFrame";
import ConfirmDialog from "@/components/ConfirmDialog";
import SuccessModal from "@/components/SuccessModal";
import api, { staffApi } from "@/lib/api";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import {
  getErrorMessage,
  type InspectionFinding,
  type InspectionReport,
  type RepairJob,
} from "@/lib/types";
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

const toFinding = (item: InspectionFinding): Finding => ({
  id: item.id,
  component: item.component,
  description: item.description,
  result: item.result,
  severity:
    item.severity === "medium" ||
    item.severity === "high" ||
    item.severity === "critical"
      ? item.severity
      : "low",
  recommendation: item.recommendation,
  source:
    item.source === "discovered_issue"
      ? "discovered_issue"
      : "requested_service",
});

export default function InspectionReportEditor({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<RepairJob | null>(null);
  const [report, setReport] = useState<InspectionReport | null>(null);
  const [findings, setFindings] = useState<Finding[]>([blank()]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const refreshJobMeta = useCallback(async () => {
    try {
      const assignedRes = await api.get<RepairJob[]>(
        "/repair-jobs/inspector-assigned",
      );
      const matched = (assignedRes?.data || []).find(
        (entry) => entry.id === jobId,
      );
      if (matched) setJob(matched);
    } catch {
      // ignore silent refresh errors
    }
  }, [jobId]);

  useRealtimeSync(() => {
    void refreshJobMeta();
  }, ["repair_jobs"]);

  useEffect(() => {
    Promise.all([
      api
        .get<RepairJob[]>("/repair-jobs/inspector-assigned")
        .catch(() => ({ data: [] as RepairJob[] })),
      staffApi.getInspectionReport(jobId).catch((requestError: unknown) => {
        const status = (requestError as { response?: { status?: number } })
          ?.response?.status;
        if (status !== 404) {
          throw requestError;
        }
        return null;
      }),
    ])
      .then(([assignedRes, data]) => {
        const matched = (assignedRes?.data || []).find(
          (entry) => entry.id === jobId,
        );
        setJob(matched || null);
        if (data) {
          setReport(data);
          setFindings(
            data?.findings?.length ? data.findings.map(toFinding) : [blank()],
          );
        }
      })
      .catch((requestError: unknown) => {
        setError(
          getErrorMessage(requestError, "Unable to load inspection report."),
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
      setFindings((saved.findings || []).map(toFinding));
      setMessage("Draft saved.");
    } catch (requestError: unknown) {
      setError(
        getErrorMessage(requestError, "Unable to save inspection draft."),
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
      setFindings((submitted.findings || []).map(toFinding));
      setMessage("Inspection report submitted to the Service Advisor.");
    } catch (requestError: unknown) {
      setError(
        getErrorMessage(requestError, "Unable to submit inspection report."),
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
              {!readOnly && (
                <section className="sf-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="sf-kicker">Quick inspection templates</div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Insert standard multi-point findings to inspect faster.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          {
                            label: "+ Standard Safety Check",
                            rows: [
                              { component: "Braking system", description: "Front & rear brake pads, rotors, and brake fluid level.", result: "Inspected — check pad thickness", severity: "medium", recommendation: "Quote replacement if pads are below 3mm.", source: "discovered_issue" },
                              { component: "Tires & wheels", description: "Tread depth, uneven wear, and tire pressure across all 4 wheels.", result: "Inspected — tread and pressure checked", severity: "low", recommendation: "Rotate or align wheels if uneven wear is observed.", source: "discovered_issue" },
                              { component: "Lights & wipers", description: "Headlights, brake lights, signals, and wiper blades.", result: "Checked functional operation", severity: "low", recommendation: "Replace worn bulbs or wiper blades if needed.", source: "discovered_issue" },
                            ],
                          },
                          {
                            label: "+ Brakes & Suspension",
                            rows: [
                              { component: "Front & rear brakes", description: "Brake pads, calipers, lines, and rotor surface condition.", result: "Measured pad wear and checked for leaks", severity: "high", recommendation: "Replace worn brake components before road release.", source: "discovered_issue" },
                              { component: "Suspension & steering", description: "Control arm bushings, ball joints, tie rods, and shock absorbers.", result: "Checked for play, noise, or fluid seepage", severity: "medium", recommendation: "Address worn suspension joints affecting handling.", source: "discovered_issue" },
                            ],
                          },
                          {
                            label: "+ Engine & Electrical",
                            rows: [
                              { component: "Engine & fluids", description: "Engine oil level/condition, coolant, belts, and hoses.", result: "Fluid levels and belt condition inspected", severity: "medium", recommendation: "Service overdue fluids or cracked hoses.", source: "discovered_issue" },
                              { component: "Battery & charging", description: "Battery cranking health, terminals, and alternator output.", result: "Voltage and terminal condition tested", severity: "low", recommendation: "Clean terminals or replace weak battery.", source: "discovered_issue" },
                            ],
                          },
                        ] as { label: string; rows: Finding[] }[]
                      ).map((tpl) => (
                        <button
                          key={tpl.label}
                          type="button"
                          onClick={() =>
                            setFindings((current) => [
                              ...current.filter(
                                (item) =>
                                  item.component.trim() ||
                                  item.description.trim() ||
                                  item.result.trim(),
                              ),
                              ...tpl.rows.map((r) => ({ ...r })),
                            ])
                          }
                          className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
                        >
                          {tpl.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              )}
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
