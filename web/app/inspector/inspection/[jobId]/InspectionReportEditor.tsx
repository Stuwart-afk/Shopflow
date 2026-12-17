"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import StaffFrame from "@/components/StaffFrame";
import ConfirmDialog from "@/components/ConfirmDialog";
import SuccessModal from "@/components/SuccessModal";
import VehiclePhoto from "@/components/VehiclePhoto";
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

type VehicleHistoryEntry = {
  id: string;
  make: string;
  model: string;
  year: number;
  plate_number: string;
  customer_name: string;
  jobs: RepairJob[];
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

const SEVERITY_BORDER: Record<Finding["severity"], string> = {
  low: "border-l-4 border-l-slate-300",
  medium: "border-l-4 border-l-amber-400",
  high: "border-l-4 border-l-orange-500",
  critical: "border-l-4 border-l-red-600",
};

const QUICK_TEMPLATES: { label: string; rows: Finding[] }[] = [
  {
    label: "+ No Extra Issues",
    rows: [
      {
        component: "General inspection",
        description:
          "Vehicle inspected; no additional defects found beyond requested service.",
        result: "Pass — no unexpected safety or wear concerns",
        severity: "low",
        recommendation: "Proceed with customer-requested service only.",
        source: "requested_service",
      },
    ],
  },
  {
    label: "+ Standard Safety Check",
    rows: [
      {
        component: "Braking system",
        description: "Front & rear brake pads, rotors, and brake fluid level.",
        result: "Inspected — check pad thickness",
        severity: "medium",
        recommendation: "Quote replacement if pads are below 3mm.",
        source: "discovered_issue",
      },
      {
        component: "Tires & wheels",
        description:
          "Tread depth, uneven wear, and tire pressure across all 4 wheels.",
        result: "Inspected — tread and pressure checked",
        severity: "low",
        recommendation: "Rotate or align wheels if uneven wear is observed.",
        source: "discovered_issue",
      },
      {
        component: "Lights & wipers",
        description: "Headlights, brake lights, signals, and wiper blades.",
        result: "Checked functional operation",
        severity: "low",
        recommendation: "Replace worn bulbs or wiper blades if needed.",
        source: "discovered_issue",
      },
    ],
  },
  {
    label: "+ Brakes & Suspension",
    rows: [
      {
        component: "Front & rear brakes",
        description:
          "Brake pads, calipers, lines, and rotor surface condition.",
        result: "Measured pad wear and checked for leaks",
        severity: "high",
        recommendation: "Replace worn brake components before road release.",
        source: "discovered_issue",
      },
      {
        component: "Suspension & steering",
        description:
          "Control arm bushings, ball joints, tie rods, and shock absorbers.",
        result: "Checked for play, noise, or fluid seepage",
        severity: "medium",
        recommendation: "Address worn suspension joints affecting handling.",
        source: "discovered_issue",
      },
    ],
  },
  {
    label: "+ Engine & Electrical",
    rows: [
      {
        component: "Engine & fluids",
        description: "Engine oil level/condition, coolant, belts, and hoses.",
        result: "Fluid levels and belt condition inspected",
        severity: "medium",
        recommendation: "Service overdue fluids or cracked hoses.",
        source: "discovered_issue",
      },
      {
        component: "Battery & charging",
        description:
          "Battery cranking health, terminals, and alternator output.",
        result: "Voltage and terminal condition tested",
        severity: "low",
        recommendation: "Clean terminals or replace weak battery.",
        source: "discovered_issue",
      },
    ],
  },
];

export default function InspectionReportEditor({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<RepairJob | null>(null);
  const [report, setReport] = useState<InspectionReport | null>(null);
  const [findings, setFindings] = useState<Finding[]>([blank()]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string>("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState("");
  const [submittedMessage, setSubmittedMessage] = useState("");

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyData, setHistoryData] = useState<VehicleHistoryEntry | null>(
    null,
  );
  const [historyError, setHistoryError] = useState("");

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
          if (data.updated_at) {
            setSavedAt(new Date(data.updated_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            }));
          }
        }
        setIsDirty(false);
      })
      .catch((requestError: unknown) => {
        setError(
          getErrorMessage(requestError, "Unable to load inspection report."),
        );
      })
      .finally(() => setLoading(false));
  }, [jobId]);

  const readOnly = report?.status === "submitted";

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty && !readOnly) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty, readOnly]);

  const update = (index: number, field: keyof Finding, value: string) => {
    setIsDirty(true);
    setFindings((items) =>
      items.map((item, itemIndex) =>
        itemIndex === index ? ({ ...item, [field]: value } as Finding) : item,
      ),
    );
  };

  const hasMissingRequiredFields = (list: Finding[]) =>
    list.length === 0 ||
    list.some(
      (item) =>
        !item.component.trim() ||
        !item.description.trim() ||
        !item.result.trim() ||
        !item.recommendation.trim(),
    );

  const persistDraft = async (): Promise<InspectionReport | null> => {
    if (hasMissingRequiredFields(findings)) {
      setError(
        "Complete every required finding field (component, result, description, and recommendation) before saving.",
      );
      return null;
    }
    setSaving(true);
    setError("");
    try {
      const saved = report
        ? await staffApi.updateInspectionReport(jobId, findings)
        : await staffApi.createInspectionReport(jobId, findings);
      setReport(saved);
      setFindings((saved.findings || []).map(toFinding));
      setIsDirty(false);
      setSavedAt(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      );
      return saved;
    } catch (requestError: unknown) {
      setError(
        getErrorMessage(requestError, "Unable to save inspection draft."),
      );
      return null;
    } finally {
      setSaving(false);
    }
  };

  const save = () => {
    void persistDraft();
  };

  const submit = () => {
    if (hasMissingRequiredFields(findings)) {
      setError(
        "Complete every required finding field (component, result, description, and recommendation) before submitting.",
      );
      return;
    }
    setError("");
    setConfirmOpen(true);
  };

  const confirmSubmit = async () => {
    setConfirmOpen(false);
    const saved = await persistDraft();
    if (!saved) return;
    setSaving(true);
    setError("");
    try {
      const submitted = await staffApi.submitInspectionReport(jobId);
      setReport(submitted);
      setFindings((submitted.findings || []).map(toFinding));
      setIsDirty(false);
      setSubmittedMessage(
        "Inspection report submitted to the Service Advisor.",
      );
    } catch (requestError: unknown) {
      setError(
        getErrorMessage(requestError, "Unable to submit inspection report."),
      );
    } finally {
      setSaving(false);
    }
  };

  const openHistory = async () => {
    const vehicleId = job?.vehicle_id;
    if (!vehicleId) return;
    setHistoryOpen(true);
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const data = await staffApi.vehicleHistory({ vehicleId });
      setHistoryData(data.vehicles?.[0] ?? null);
    } catch (requestError: unknown) {
      setHistoryError(
        getErrorMessage(requestError, "Unable to load vehicle history."),
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  const safetyCount = useMemo(
    () =>
      findings.filter((f) => ["high", "critical"].includes(f.severity)).length,
    [findings],
  );
  const odometer = report?.odometer_reading ?? job?.odometer_reading;

  return (
    <StaffFrame role="inspector" active="Initial inspections">
      <main className="sf-page p-5 pb-28 lg:p-8 lg:pb-28 xl:p-10">
        <div className="mx-auto max-w-6xl">
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500"
          >
            <Link
              href="/inspector/dashboard?tab=initial"
              className="font-bold text-blue-600 hover:underline"
            >
              ← Assigned inspections
            </Link>
            <span>/</span>
            <span className="font-mono text-slate-700">
              {job?.job_number || report?.job_number || "..."}
            </span>
            <span>/</span>
            <span className="text-slate-900">Initial inspection</span>
          </nav>

          <header className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="sf-kicker">Initial diagnostic inspection</div>
              <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-slate-900">
                Inspection findings
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Document observed condition and repair recommendations. Findings
                inform the Service Advisor estimate and do not authorize work on
                their own.
              </p>
            </div>
            {readOnly && (
              <span className="sf-status sf-status-success">
                Submitted{" "}
                {report.submitted_at
                  ? new Date(report.submitted_at).toLocaleString()
                  : ""}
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
            title="Inspection Report Submitted"
            message={submittedMessage}
            onClose={() => setSubmittedMessage("")}
          />

          {loading ? (
            <div className="mt-6 grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
              <div className="sf-card h-64 animate-pulse bg-slate-100" />
              <div className="sf-card h-96 animate-pulse bg-slate-100" />
            </div>
          ) : (
            <div className="mt-6 grid items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
              {/* Sticky Left Context Rail */}
              <aside className="sf-card space-y-4 p-5 lg:sticky lg:top-6">
                <div className="flex items-center gap-3">
                  <VehiclePhoto
                    vehicle={job?.vehicle}
                    size={52}
                    className="shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-xs font-extrabold text-blue-600">
                      {job?.job_number || report?.job_number || "Repair Job"}
                    </div>
                    <div className="truncate text-base font-bold text-slate-900">
                      {job?.vehicle?.year || report?.vehicle?.year}{" "}
                      {job?.vehicle?.make || report?.vehicle?.make}{" "}
                      {job?.vehicle?.model || report?.vehicle?.model}
                    </div>
                    <div className="font-mono text-xs text-slate-500">
                      {job?.vehicle?.plate_number ||
                        report?.vehicle?.plate_number ||
                        "—"}
                    </div>
                  </div>
                </div>

                {job?.status && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Job status
                    </span>
                    <span className={statusBadgeClass(job.status)}>
                      {statusLabel(job.status)}
                    </span>
                  </div>
                )}

                <div className="space-y-2 border-t border-slate-100 pt-3 text-xs">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Requested service
                    </span>
                    <div className="mt-0.5 font-bold text-slate-900">
                      {job?.appointment?.service?.name || "Inspection"}
                    </div>
                  </div>
                  {odometer !== null && odometer !== undefined && (
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Odometer reading
                      </span>
                      <div className="mt-0.5 font-mono font-semibold text-slate-800">
                        {odometer.toLocaleString()} km
                      </div>
                    </div>
                  )}
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Check-in
                    </span>
                    <div className="mt-0.5 text-slate-700">
                      {job?.checked_in_at
                        ? new Date(job.checked_in_at).toLocaleString()
                        : "Checked in"}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 p-3 text-xs">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Customer complaint
                  </div>
                  <p className="mt-1 leading-5 text-slate-700">
                    {job?.complaint || "No complaint recorded."}
                  </p>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 text-xs">
                  <div>
                    <span className="font-bold text-slate-900">
                      {findings.length}{" "}
                      {findings.length === 1 ? "finding" : "findings"}
                    </span>
                    <span className="text-slate-500">
                      {safetyCount > 0
                        ? ` · ${safetyCount} safety concern${safetyCount === 1 ? "" : "s"}`
                        : " · no critical flags"}
                    </span>
                  </div>
                </div>

                {job?.vehicle_id && (
                  <button
                    type="button"
                    onClick={() => void openHistory()}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-blue-400 hover:text-blue-700"
                  >
                    View vehicle history
                  </button>
                )}
              </aside>

              {/* Right Main Workspace */}
              <div className="space-y-5">
                {!readOnly && (
                  <section className="sf-card p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="sf-kicker">
                          Quick inspection presets
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Insert standard findings or confirm no extra issues to
                          inspect faster.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {QUICK_TEMPLATES.map((tpl) => (
                          <button
                            key={tpl.label}
                            type="button"
                            onClick={() => {
                              setIsDirty(true);
                              setFindings((current) => [
                                ...current.filter(
                                  (item) =>
                                    item.component.trim() ||
                                    item.description.trim() ||
                                    item.result.trim(),
                                ),
                                ...tpl.rows.map((r) => ({ ...r })),
                              ]);
                            }}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                              tpl.label === "+ No Extra Issues"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                : "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                            }`}
                          >
                            {tpl.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </section>
                )}

                {findings.map((finding, index) => {
                  const isSafety = ["high", "critical"].includes(
                    finding.severity,
                  );
                  return (
                    <article
                      className={`sf-card p-5 ${SEVERITY_BORDER[finding.severity]}`}
                      key={finding.id || `new-${index}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <h2 className="font-bold text-slate-900">
                            Finding {index + 1}
                          </h2>
                          {isSafety && (
                            <span className="sf-status sf-status-danger">
                              Safety concern
                            </span>
                          )}
                        </div>
                        {!readOnly && findings.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsDirty(true);
                              setFindings((items) =>
                                items.filter((_, i) => i !== index),
                              );
                            }}
                            className="rounded-lg border border-red-100 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-100"
                          >
                            Remove finding
                          </button>
                        )}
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
                            {(
                              ["low", "medium", "high", "critical"] as const
                            ).map((level) => {
                              const selected = finding.severity === level;
                              const activeStyle =
                                level === "critical"
                                  ? "border-red-600 bg-red-600 text-white"
                                  : level === "high"
                                    ? "border-orange-600 bg-orange-600 text-white"
                                    : level === "medium"
                                      ? "border-amber-500 bg-amber-500 text-white"
                                      : "border-blue-600 bg-blue-600 text-white";
                              return (
                                <button
                                  key={level}
                                  type="button"
                                  disabled={readOnly}
                                  onClick={() =>
                                    update(index, "severity", level)
                                  }
                                  className={`rounded-lg border px-2 py-2 text-xs font-bold capitalize transition ${
                                    selected
                                      ? activeStyle
                                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                  }`}
                                >
                                  {level}
                                </button>
                              );
                            })}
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

                        <div className="text-xs font-bold text-slate-600">
                          Source *
                          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                            {(
                              [
                                ["requested_service", "Requested service"],
                                ["discovered_issue", "Discovered issue"],
                              ] as const
                            ).map(([value, label]) => (
                              <button
                                key={value}
                                type="button"
                                disabled={readOnly}
                                onClick={() => update(index, "source", value)}
                                className={`rounded-lg border px-2.5 py-2 text-xs font-bold transition ${
                                  finding.source === value
                                    ? "border-slate-900 bg-slate-900 text-white"
                                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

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
                    onClick={() => {
                      setIsDirty(true);
                      setFindings((items) => [...items, blank()]);
                    }}
                    className="w-full rounded-2xl border border-dashed border-blue-300 bg-blue-50/50 py-3.5 text-xs font-bold text-blue-700 hover:bg-blue-50"
                  >
                    + Add another inspection finding
                  </button>
                )}

                {!readOnly && (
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
                          Save a draft anytime or submit directly to advisor.
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={saving || loading}
                        onClick={save}
                        className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-blue-400 disabled:opacity-50"
                      >
                        {saving ? "Saving..." : "Save draft"}
                      </button>
                      <button
                        type="button"
                        disabled={saving || loading || findings.length === 0}
                        onClick={submit}
                        className="sf-primary rounded-lg px-5 py-2.5 text-xs font-bold disabled:opacity-50"
                      >
                        Submit report
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setHistoryOpen(false)}
        >
          <div
            className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="sf-kicker">Vehicle repair history</div>
                <h2 className="mt-1 text-xl font-bold text-slate-900">
                  {historyData
                    ? `${historyData.year} ${historyData.make} ${historyData.model}`
                    : `${job?.vehicle?.year || ""} ${job?.vehicle?.make || ""} ${job?.vehicle?.model || ""}`}
                </h2>
                <p className="text-xs text-slate-500">
                  Plate:{" "}
                  <span className="font-mono font-bold">
                    {historyData?.plate_number || job?.vehicle?.plate_number}
                  </span>
                  {historyData?.customer_name
                    ? ` · Owner: ${historyData.customer_name}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold"
              >
                Close
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {historyLoading ? (
                <p className="text-xs text-slate-500">Loading history...</p>
              ) : historyError ? (
                <div className="rounded-xl bg-red-50 p-3 text-xs text-red-700">
                  {historyError}
                </div>
              ) : !historyData?.jobs?.length ? (
                <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
                  No repair history recorded for this vehicle yet.
                </p>
              ) : (
                historyData.jobs.map((hj) => (
                  <div
                    key={hj.id}
                    className="rounded-xl border border-slate-200 p-4 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-blue-600">
                        {hj.job_number}
                      </span>
                      <span className={statusBadgeClass(hj.status)}>
                        {statusLabel(hj.status)}
                      </span>
                    </div>
                    {hj.complaint && (
                      <p className="mt-2 text-slate-700">
                        <b>Concern:</b> {hj.complaint}
                      </p>
                    )}
                    {hj.work_performed && (
                      <p className="mt-1 text-slate-700">
                        <b>Work done:</b> {hj.work_performed}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Submit inspection report?"
        description="Your latest changes will be saved, locked, and sent directly to the Service Advisor to prepare the estimate."
        confirmLabel="Submit report"
        busy={saving}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmSubmit()}
      />
    </StaffFrame>
  );
}
