"use client";

import VehiclePhoto from "./VehiclePhoto";
import { QcEvidence } from "./InspectionPhotos";
import { Attention, ReviewTimeline, FinishSummary } from "./JobReviews";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import StaffFrame from "@/components/StaffFrame";
import VehicleDeliveryDialog from "@/components/VehicleDeliveryDialog";
import SuccessModal from "@/components/SuccessModal";
import { staffApi } from "@/lib/api";
import {
  getErrorMessage,
  type EstimateItem,
  type RepairJob,
  type StaffUser,
} from "@/lib/types";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import { printReleaseSlip } from "@/lib/printReleaseSlip";
import {
  WORKFLOW_STAGES,
  allEstimateItems,
  currentEstimateRevision,
  decisionLabel,
  formatPeso,
  stageIndex,
  statusBadgeClass,
  statusLabel,
} from "@/lib/workflow";

import { repairLoad, returned, assignable, nextStep } from "@/lib/advisor";
type HubTab = "overview" | "inspection" | "estimate" | "mechanic" | "quality";

export default function RepairJobDetailHub({
  jobId,
  focus,
  role = "advisor",
}: {
  jobId: string;
  focus?: string;
  role?: "admin" | "advisor";
}) {
  const basePath = role === "admin" ? "/admin" : "/advisor";
  const jobsHref =
    role === "admin" ? "/admin/operations" : "/advisor/repair-jobs";
  const dashboardHref = `${basePath}/dashboard`;
  const frameActive = role === "admin" ? "Live operations" : "Repair jobs";
  const [job, setJob] = useState<RepairJob | null>(null);
  const [mechanics, setMechanics] = useState<StaffUser[]>([]);
  const [inspectors, setInspectors] = useState<StaffUser[]>([]);
  const [allJobs, setAllJobs] = useState<RepairJob[]>([]);
  const [tab, setTab] = useState<HubTab>("overview");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mechanicId, setMechanicId] = useState("");
  const [inspectorId, setInspectorId] = useState("");
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [deliveryError, setDeliveryError] = useState("");
  const [returnConfirmOpen, setReturnConfirmOpen] = useState(false);
  const [returnReason, setReturnReason] = useState("");

  const assignments = useRef({ mechanic: "", inspector: "" });
  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      if (!silent) setError("");
      try {
        const [workspace, jobList, inspectorList] = await Promise.all([
          staffApi.staffWorkspace("roster"),
          staffApi.repairJobs(jobId),
          staffApi.inspectors(),
        ]);
        const merged = jobList.find((entry) => entry.id === jobId);
        if (!merged) {
          setError("Repair job not found.");
          setJob(null);
          return;
        }
        setJob(merged);
        setAllJobs(workspace.jobs || jobList || []);
        setMechanics(workspace.mechanics || []);
        setInspectors(inspectorList || []);
        const mechanic = merged.assigned_mechanic_id || "";
        const inspector =
          merged.assigned_inspector?.id || merged.assigned_inspector_id || "";
        if (!silent || assignments.current.mechanic !== mechanic)
          setMechanicId(mechanic);
        if (!silent || assignments.current.inspector !== inspector)
          setInspectorId(inspector);
        assignments.current = { mechanic, inspector };
        if (!silent) {
          const requested =
            focus === "completion" || focus === "findings" ? "mechanic" : focus;
          const target =
            requested === "overview" ||
            requested === "quality" ||
            requested === "estimate" ||
            requested === "inspection" ||
            requested === "mechanic"
              ? requested
              : returned(merged)
                ? "quality"
                : ["inspection", "received"].includes(merged.status)
                  ? "inspection"
                  : merged.status === "awaiting_approval"
                    ? assignable(merged)
                      ? "mechanic"
                      : "estimate"
                    : repairLoad(merged)
                      ? "mechanic"
                      : merged.status === "cancelled"
                        ? "overview"
                        : "quality";
          setTab(target);
        }
      } catch (e: unknown) {
        if (!silent) setError(getErrorMessage(e, "Unable to load repair job."));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [jobId, focus],
  );

  // Dispatch needs current workload across jobs. Other tabs only need this job.
  useRealtimeSync(
    () => load(true),
    ["repair_jobs", "estimates"],
    tab === "mechanic" ? undefined : jobId,
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const runAction = async (
    fn: () => Promise<unknown>,
    successMessage: string,
  ) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await fn();
      setNotice(successMessage);
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Action failed."));
    } finally {
      setSaving(false);
    }
  };

  const items = useMemo(() => allEstimateItems(job), [job]);
  const revision = useMemo(() => currentEstimateRevision(job), [job]);
  const lifoRevisions = useMemo(
    () => [...(job?.estimate?.revisions || [])].reverse(),
    [job?.estimate?.revisions],
  );
  const [expandedStatements, setExpandedStatements] = useState<
    Record<string, boolean>
  >({});
  const approvedItems = useMemo(
    () => items.filter((item) => item.decision === "approved"),
    [items],
  );
  const rejectedItems = useMemo(
    () => items.filter((item) => item.decision === "rejected"),
    [items],
  );
  const deferredItems = useMemo(
    () => items.filter((item) => item.decision === "deferred"),
    [items],
  );
  const pendingItems = useMemo(
    () => items.filter((item) => !item.decision || item.decision === "pending"),
    [items],
  );

  const latestMechanicProposal = useMemo(() => {
    const notes = job?.notes || [];
    const lastRevTime = revision?.created_at
      ? new Date(revision.created_at).getTime()
      : 0;
    return (
      [...notes]
        .reverse()
        .find(
          (n) =>
            n.note?.startsWith("[MECHANIC_PROPOSAL]") &&
            new Date(n.created_at).getTime() > lastRevTime,
        ) || null
    );
  }, [job?.notes, revision]);
  const findingHint = job?.additional_findings?.some(
    (f) => f.status === "awaiting_customer",
  )
    ? "Awaiting customer decision"
    : job?.additional_findings?.some((f) => f.status === "clearance_required")
      ? "Advisor clearance required"
      : job?.additional_findings?.some((f) => f.status === "pending_review")
        ? "Review new findings"
        : job?.work_started_at
          ? "No new quotation requested"
          : null;
  const canPrepareOrReviseEstimate =
    (job?.additional_findings?.some(
      (f) => f.mine && f.status === "under_review",
    ) &&
      job.estimate?.status !== "sent") ||
    (job?.status === "inspection" &&
      job.inspection_report?.status === "submitted") ||
    (job?.status === "on_hold" &&
      job?.inspection_report?.status === "submitted" &&
      Boolean(latestMechanicProposal));
  const currentStage = stageIndex(job?.status);
  const latestQc = job?.quality_inspections?.[0] || null;
  const approvedTotal = approvedItems.reduce(
    (sum, item) =>
      sum + Number(item.quantity || 0) * Number(item.unit_price || 0),
    0,
  );

  const mechanicWorkload = (id: string) =>
    allJobs.filter(
      (candidate) =>
        candidate.assigned_mechanic_id === id && repairLoad(candidate),
    ).length;

  const handleDeliverySubmit = async (payload: {
    recipient_type: "registered_customer" | "authorized_representative";
    recipient_name: string;
    recipient_relationship?: string;
    identity_verification_method:
      | "government_id_sighted"
      | "customer_account_match"
      | "pickup_authorization"
      | "other";
    advisor_confirmed_identity: boolean;
  }) => {
    if (!job) return;
    setSaving(true);
    setDeliveryError("");
    try {
      await staffApi.completeDelivery(job.id, payload);
      setDeliveryOpen(false);
      setNotice("Vehicle delivery recorded.");
      await load();
    } catch (e: unknown) {
      setDeliveryError(getErrorMessage(e, "Unable to record delivery."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <StaffFrame role={role} active={frameActive}>
      <main className="sf-page p-5 lg:p-8 xl:p-10">
        <div className="sf-no-print flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs font-bold">
            <Link href={jobsHref} className="text-blue-600 hover:underline">
              ← Back to {role === "admin" ? "live operations" : "repair jobs"}
            </Link>
            <span className="text-slate-300">/</span>
            <Link
              href={dashboardHref}
              className="text-slate-500 hover:text-blue-600"
            >
              Overview
            </Link>
          </div>
          <div className="flex items-center gap-2">
            {job && (
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-blue-400"
              >
                Print Job Sheet
              </button>
            )}
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-blue-400"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-3.5 text-sm text-red-700">
            {error}
          </div>
        )}
        <SuccessModal
          open={Boolean(notice)}
          title="Repair Job Updated"
          message={notice}
          onClose={() => setNotice("")}
        />

        {loading ? (
          <div className="sf-card mt-6 p-8 text-sm text-slate-500">
            Loading repair job hub...
          </div>
        ) : !job ? null : (
          <>
            <section className="sf-card mt-5 p-5 lg:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-sm font-extrabold text-blue-600">
                      {job.job_number}
                    </span>
                    <span className={statusBadgeClass(job.status)}>
                      {job.status === "awaiting_approval" &&
                      !pendingItems.length &&
                      approvedItems.length > 0
                        ? "Awaiting assignment"
                        : statusLabel(job.status)}
                    </span>
                    {latestQc?.outcome === "failed" &&
                      job.status === "in_progress" && (
                        <span className="sf-status sf-status-danger">
                          Returned from QC (Attempt {latestQc.attempt_number})
                        </span>
                      )}
                  </div>
                  <h1 className="mt-2 text-2xl font-bold text-slate-900 lg:text-3xl">
                    <VehiclePhoto vehicle={job.vehicle} size={76} />
                    {job.vehicle?.year} {job.vehicle?.make} {job.vehicle?.model}{" "}
                    ·{" "}
                    <span className="font-mono">
                      {job.vehicle?.plate_number}
                    </span>
                  </h1>
                  <p className="mt-1 text-sm text-slate-500">
                    Customer:{" "}
                    <b className="text-slate-700">
                      {job.appointment?.customer?.user?.name || "Customer"}
                    </b>{" "}
                    · Requested service:{" "}
                    <b className="text-slate-700">
                      {job.appointment?.service?.name || "Service"}
                    </b>
                  </p>
                  <FinishSummary job={job} />
                </div>

                <div className="flex flex-wrap gap-2">
                  {job.status === "received" && !job.checked_in_at && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void runAction(
                          () => staffApi.checkInRepairJob(job.id),
                          "Vehicle checked in.",
                        )
                      }
                      className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold"
                    >
                      Check in vehicle
                    </button>
                  )}
                  {(["received", "inspection"].includes(job.status) ||
                    (job.status === "on_hold" && canPrepareOrReviseEstimate)) &&
                    (!canPrepareOrReviseEstimate ? (
                      <span
                        title={
                          job.status === "on_hold"
                            ? "Locked until the assigned mechanic submits an additional-work proposal"
                            : "Waiting for Vehicle Inspector to submit findings"
                        }
                        className="cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-400"
                      >
                        {findingHint ?? "Estimate locked (awaiting inspection)"}
                      </span>
                    ) : (
                      <Link
                        href={`${basePath}/repair-jobs/${job.id}/estimate`}
                        className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold"
                      >
                        {job.estimate
                          ? "Add new proposed findings →"
                          : "Prepare catalog estimate →"}
                      </Link>
                    ))}
                  {job.status === "awaiting_approval" &&
                    (approvedItems.length && !pendingItems.length ? (
                      <button
                        type="button"
                        onClick={() => setTab("mechanic")}
                        className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold"
                      >
                        {job.assigned_mechanic_id
                          ? "Confirm mechanic for revised work"
                          : "Assign mechanic"}
                      </button>
                    ) : (
                      <span className="text-xs font-bold text-amber-800">
                        {pendingItems.length
                          ? "Awaiting customer decision"
                          : "No work authorized"}
                      </span>
                    ))}
                  {job.status === "ready_for_pickup" &&
                    latestQc?.outcome === "passed" && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeliveryError("");
                          setDeliveryOpen(true);
                        }}
                        className="rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800"
                      >
                        Review & record delivery →
                      </button>
                    )}
                  {job.status === "delivered" && (
                    <button
                      type="button"
                      onClick={() => printReleaseSlip(job)}
                      className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-blue-400"
                    >
                      Print release slip
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-6 overflow-x-auto pb-1">
                <div className="grid min-w-[760px] grid-cols-9 gap-2">
                  {WORKFLOW_STAGES.map((stage, idx) => {
                    const isDone =
                      currentStage > idx || job.status === "delivered";
                    const isActive =
                      currentStage === idx && job.status !== "delivered";
                    return (
                      <div
                        key={stage.key}
                        className={`rounded-xl border px-2.5 py-2 text-center text-xs font-bold transition ${
                          isActive
                            ? "border-blue-600 bg-blue-600 text-white shadow-xs"
                            : isDone
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-slate-200 bg-slate-50 text-slate-400"
                        }`}
                      >
                        <div className="text-xs opacity-80">
                          {isDone
                            ? "✓ Done"
                            : isActive
                              ? "Active"
                              : `Step ${idx + 1}`}
                        </div>
                        <div className="mt-0.5 truncate">{stage.short}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-100 bg-blue-50 px-5 py-4 text-sm text-blue-950">
              <div>
                <div className="mb-1 text-xs font-bold uppercase tracking-widest text-blue-700">
                  Next step
                </div>
                <b>{nextStep(job)}</b>
              </div>
              {(
                <div className="flex flex-wrap gap-3 text-xs font-bold text-blue-700">
                  {job.appointment?.customer_id && (
                    <Link
                      href={basePath+"/customers/" + job.appointment.customer_id}
                    >
                      Customer profile ↗
                    </Link>
                  )}
                  {job.vehicle_id && (
                    <Link href={basePath+"/vehicles/" + job.vehicle_id}>
                      Vehicle history ↗
                    </Link>
                  )}
                </div>
              )}
            </div>
            <div className="mt-6 grid items-start gap-5 xl:grid-rows-[auto_1fr] xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.75fr)]">
              <div className="min-w-0 space-y-5 xl:col-start-1 xl:row-start-1 xl:row-span-2">
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["overview", "1. Intake & overview"],
                      ["inspection", "2. Initial inspection"],
                      ["estimate", "3. Estimate & approvals"],
                      ["mechanic", "4. Mechanic & work"],
                      ["quality", "5. Quality & delivery"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTab(key)}
                      className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                        tab === key
                          ? "bg-slate-900 text-white shadow-xs"
                          : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {tab === "overview" && (
                  <section className="sf-card space-y-5 p-5 lg:p-6">
                    <div>
                      <div className="sf-kicker">
                        Customer complaint & intake
                      </div>
                      <h2 className="mt-1 text-lg font-bold text-slate-900">
                        Reported concern
                      </h2>
                      <p className="mt-2 whitespace-pre-wrap rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
                        {job.complaint || "No complaint recorded."}
                      </p>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <InfoBox
                        label="Requested service"
                        value={job.appointment?.service?.name || "—"}
                        sub={
                          job.appointment?.booked_minutes || job.appointment?.service?.estimated_duration_minutes
                            ? `${job.appointment.booked_minutes||job.appointment.service!.estimated_duration_minutes} minutes`
                            : undefined
                        }
                      />
                      <InfoBox
                        label="Appointment schedule"
                        value={
                          job.appointment?.start_at
                            ? new Date(
                                job.appointment.start_at,
                              ).toLocaleString()
                            : "Walk-in / direct"
                        }
                        sub={
                          job.checked_in_at
                            ? `Checked in: ${new Date(job.checked_in_at).toLocaleString()}`
                            : "Not checked in yet"
                        }
                      />
                    </div>
                  </section>
                )}

                {tab === "inspection" && (
                  <section className="sf-card space-y-5 p-5 lg:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="sf-kicker">
                          Step 4 · Initial inspection
                        </div>
                        <h2 className="mt-1 text-lg font-bold text-slate-900">
                          Inspector assignment & findings
                        </h2>
                        <p className="mt-1 text-xs text-slate-500">
                          Inspection findings are diagnostic recommendations
                          only and never authorize repair work on their own.
                        </p>
                      </div>
                      {job.inspection_report?.status === "submitted" && (
                        <Link
                          href={`${basePath}/repair-jobs/${job.id}/inspection`}
                          className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-blue-600 hover:border-blue-400"
                        >
                          Full read-only report →
                        </Link>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                        <label className="text-xs font-bold text-slate-600">
                          Assigned vehicle inspector
                          <select
                            disabled={
                              !job.checked_in_at ||
                              saving ||
                              job.inspection_report?.status === "submitted"
                            }
                            value={inspectorId}
                            onChange={(event) =>
                              setInspectorId(event.target.value)
                            }
                            className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                          >
                            <option value="">Select inspector</option>
                            {inspectors.map((person) => (
                              <option key={person.id} value={person.id}>
                                {person.name} · {person.active_jobs} active jobs
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          disabled={
                            !job.checked_in_at ||
                            !inspectorId ||
                            saving ||
                            inspectorId ===
                              (job.assigned_inspector?.id ||
                                job.assigned_inspector_id) ||
                            job.inspection_report?.status === "submitted"
                          }
                          onClick={() =>
                            void runAction(
                              () =>
                                staffApi.assignInspector(job.id, inspectorId),
                              "Inspector assigned.",
                            )
                          }
                          className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold disabled:opacity-45"
                        >
                          Save inspector
                        </button>
                      </div>
                      {!job.checked_in_at && (
                        <p className="mt-2 text-xs text-amber-700">
                          Check in the vehicle first before assigning an
                          inspector.
                        </p>
                      )}
                    </div>

                    {job.inspection_report?.no_issue_note &&
                    job.inspection_report.status === "submitted" ? (
                      <p>
                        No issue found · {job.inspection_report.no_issue_note}
                      </p>
                    ) : job.inspection_report?.status === "submitted" &&
                      job.inspection_report?.findings?.length ? (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span>
                            Submitted by{" "}
                            <b className="text-slate-800">
                              {job.inspection_report.submitter?.name ||
                                job.assigned_inspector?.name ||
                                "Inspector"}
                            </b>
                          </span>
                          <span
                            className={statusBadgeClass(
                              job.inspection_report.status,
                            )}
                          >
                            {statusLabel(job.inspection_report.status)}
                          </span>
                        </div>
                        {job.inspection_report.findings.map((finding, idx) => (
                          <div
                            key={finding.id || idx}
                            className="rounded-xl border border-slate-200 p-4 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <b className="text-sm text-slate-900">
                                {idx + 1}. {finding.component}
                              </b>
                              <span
                                className={statusBadgeClass(finding.severity)}
                              >
                                {finding.severity}
                              </span>
                            </div>
                            <p className="mt-2 text-slate-700">
                              {finding.description}
                            </p>
                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                              {finding.result && (
                                <div>
                                  <span className="font-bold text-slate-500">
                                    Result:
                                  </span>{" "}
                                  {finding.result}
                                </div>
                              )}
                              <div>
                                <span className="font-bold text-slate-500">
                                  Recommendation:
                                </span>{" "}
                                {finding.recommendation}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                        {job.assigned_inspector
                          ? `Waiting for ${job.assigned_inspector.name} to submit the initial inspection report.`
                          : "Assign an inspector to begin the initial inspection."}
                      </div>
                    )}
                  </section>
                )}

                {tab === "estimate" && (
                  <section className="sf-card space-y-5 p-5 lg:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="sf-kicker">
                          Step 5 & 6 · Catalog estimate
                        </div>
                        <h2 className="mt-1 text-lg font-bold text-slate-900">
                          Estimate & customer authorization
                        </h2>
                        <p className="mt-1 text-xs text-slate-500">
                          {job.estimate
                            ? `Revision ${revision?.revision_number || 1} · ${statusLabel(job.estimate.status)}`
                            : "No estimate sent yet."}
                        </p>
                      </div>
                      {job.status === "awaiting_approval" ? (
                        approvedItems.length > 0 &&
                        pendingItems.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => setTab("mechanic")}
                            className="sf-primary rounded-lg px-4 py-2 text-xs font-bold"
                          >
                            {job.assigned_mechanic_id
                              ? "Review assignment →"
                              : "Assign mechanic →"}
                          </button>
                        ) : (
                          <span className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800">
                            Awaiting customer decision
                          </span>
                        )
                      ) : !canPrepareOrReviseEstimate ? (
                        <span className="rounded-lg border border-slate-200 bg-slate-100 px-4 py-2 text-xs font-bold text-slate-400">
                          {findingHint ?? "Awaiting inspector findings"}
                        </span>
                      ) : (
                        <Link
                          href={`${basePath}/repair-jobs/${job.id}/estimate`}
                          className="sf-primary rounded-lg px-4 py-2 text-xs font-bold"
                        >
                          {job.estimate
                            ? "Add new proposed findings →"
                            : "Prepare estimate →"}
                        </Link>
                      )}
                    </div>

                    {latestMechanicProposal && (
                      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-950">
                        <div className="font-bold text-sm">
                          Mechanic Additional-Work Proposal
                        </div>
                        <p className="mt-1">
                          {latestMechanicProposal.note
                            .replace("[MECHANIC_PROPOSAL]", "")
                            .trim()}
                        </p>
                      </div>
                    )}

                    {!job.estimate ? (
                      <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                        Prepare a catalog-backed estimate once inspection
                        findings are ready.
                      </div>
                    ) : (
                      <>
                        <div className="grid gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-3">
                          <div>
                            <span className="text-slate-500">
                              Proposed total
                            </span>
                            <div className="sf-money mt-0.5 text-base font-bold text-slate-900">
                              {formatPeso(job.estimate.total_amount)}
                            </div>
                          </div>
                          <div>
                            <span className="text-slate-500">
                              Approved authorized total
                            </span>
                            <div className="sf-money mt-0.5 text-base font-bold text-emerald-700">
                              {formatPeso(approvedTotal)}
                            </div>
                          </div>
                          <div>
                            <span className="text-slate-500">
                              Pending decisions
                            </span>
                            <div className="mt-0.5 text-base font-bold text-slate-900">
                              {pendingItems.length} items
                            </div>
                          </div>
                        </div>

                        {lifoRevisions.length > 0 && (
                          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                Estimate statements · Newest first (
                                {lifoRevisions.length})
                              </div>
                              {lifoRevisions.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const allOpen = lifoRevisions.every(
                                      (r, i) =>
                                        expandedStatements[r.id] ??
                                        (i === 0 || r.status === "sent"),
                                    );
                                    const next: Record<string, boolean> = {};
                                    for (const r of lifoRevisions) {
                                      next[r.id] = !allOpen;
                                    }
                                    setExpandedStatements(next);
                                  }}
                                  className="text-xs font-semibold text-blue-600 hover:underline"
                                >
                                  {lifoRevisions.every(
                                    (r, i) =>
                                      expandedStatements[r.id] ??
                                      (i === 0 || r.status === "sent"),
                                  )
                                    ? "Collapse all"
                                    : "Expand all"}
                                </button>
                              )}
                            </div>
                            <div className="space-y-2">
                              {lifoRevisions.map((rev, index) => {
                                const isOpen =
                                  expandedStatements[rev.id] ??
                                  (index === 0 || rev.status === "sent");
                                const revItems = rev.items || [];
                                return (
                                  <div
                                    key={rev.id}
                                    className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70"
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedStatements((prev) => ({
                                          ...prev,
                                          [rev.id]: !isOpen,
                                        }))
                                      }
                                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs hover:bg-slate-100/70"
                                    >
                                      <div>
                                        <span className="font-bold text-slate-900">
                                          {rev.revision_number === 1
                                            ? "Statement #1 · Initial estimate"
                                            : `Statement #${rev.revision_number} · New proposed findings`}
                                        </span>
                                        <span className="ml-2 text-slate-500">
                                          {revItems.length} item(s) ·{" "}
                                          {formatPeso(rev.total_amount)}
                                          {index === 0 &&
                                          lifoRevisions.length > 1
                                            ? " · Latest"
                                            : ""}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <span
                                          className={statusBadgeClass(
                                            rev.status,
                                          )}
                                        >
                                          {statusLabel(rev.status)}
                                        </span>
                                        <span className="text-slate-400">
                                          {isOpen ? "▴" : "▾"}
                                        </span>
                                      </div>
                                    </button>
                                    {isOpen && (
                                      <div className="divide-y divide-slate-100 border-t border-slate-200 bg-white">
                                        {revItems.map((item) => (
                                          <div
                                            key={item.id}
                                            className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs"
                                          >
                                            <div>
                                              <div className="font-semibold text-slate-900">
                                                {item.description}
                                              </div>
                                              <div className="text-slate-500">
                                                {item.item_type} · Qty{" "}
                                                {item.quantity} ×{" "}
                                                {formatPeso(item.unit_price)}
                                                {item.source_label
                                                  ? ` · ${item.source_label}`
                                                  : ""}
                                              </div>
                                            </div>
                                            <div className="flex items-center gap-2">
                                              <span className="sf-money font-semibold text-slate-800">
                                                {formatPeso(
                                                  Number(item.quantity || 0) *
                                                    Number(
                                                      item.unit_price || 0,
                                                    ),
                                                )}
                                              </span>
                                              <span
                                                className={statusBadgeClass(
                                                  item.decision || "pending",
                                                )}
                                              >
                                                {statusLabel(
                                                  item.decision || "pending",
                                                )}
                                              </span>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        <EstimateBucket
                          title={`Approved · Authorized work (${approvedItems.length})`}
                          tone="emerald"
                          empty="No items approved by the customer yet."
                          items={approvedItems}
                          defaultOpen
                        />
                        <EstimateBucket
                          title={`Pending customer decision (${pendingItems.length})`}
                          tone="amber"
                          empty="No pending items."
                          items={pendingItems}
                          defaultOpen
                        />
                        <EstimateBucket
                          title={`Rejected · Do not perform (${rejectedItems.length})`}
                          tone="red"
                          empty="No rejected items."
                          items={rejectedItems}
                        />
                        <EstimateBucket
                          title={`Deferred · Recommendations only (${deferredItems.length})`}
                          tone="slate"
                          empty="No deferred items."
                          items={deferredItems}
                        />
                      </>
                    )}
                  </section>
                )}

                {tab === "mechanic" && (
                  <section className="sf-card space-y-5 p-5 lg:p-6">
                    {[
                      "awaiting_approval",
                      "scheduled",
                      "in_progress",
                      "on_hold",
                    ].includes(job.status) && (
                      <>
                        <div>
                          <div className="sf-kicker">
                            Step 7 & 8 · Workshop execution
                          </div>
                          <h2 className="mt-1 text-lg font-bold text-slate-900">
                            Mechanic assignment & authorized work
                          </h2>
                          <p className="mt-1 text-xs text-slate-500">
                            Only customer-approved estimate items are included
                            in the mechanic’s work order.
                          </p>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                          <div className="text-xs font-bold text-slate-700">
                            Scheduling & assignment readiness
                          </div>
                          <div className="grid gap-2 text-xs sm:grid-cols-2">
                            <div
                              className={`rounded-lg p-2.5 ${approvedItems.length > 0 && pendingItems.length === 0 ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}
                            >
                              {approvedItems.length > 0 &&
                              pendingItems.length === 0
                                ? "✓"
                                : "○"}{" "}
                              Customer decisions resolved (
                              {approvedItems.length} approved)
                            </div>
                            <div
                              className={`rounded-lg p-2.5 ${job.assigned_mechanic_id ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}
                            >
                              {job.assigned_mechanic_id ? "✓" : "○"} Mechanic:{" "}
                              {job.assigned_mechanic?.name || "Unassigned"}
                            </div>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                            <label className="text-xs font-bold text-slate-600">
                              Assign active mechanic
                              <select
                                disabled={
                                  ![
                                    "scheduled",
                                    "awaiting_approval",
                                    "in_progress",
                                    "on_hold",
                                  ].includes(job.status) ||
                                  pendingItems.length > 0 ||
                                  approvedItems.length === 0 ||
                                  saving
                                }
                                value={mechanicId}
                                onChange={(event) =>
                                  setMechanicId(event.target.value)
                                }
                                className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                              >
                                <option value="">
                                  Choose an active mechanic
                                </option>
                                {mechanics.map((mechanic) => (
                                  <option key={mechanic.id} value={mechanic.id}>
                                    {mechanic.name} ·{" "}
                                    {mechanicWorkload(mechanic.id)} active jobs
                                  </option>
                                ))}
                              </select>
                            </label>
                            <button
                              type="button"
                              disabled={
                                saving ||
                                !mechanicId ||
                                approvedItems.length === 0 ||
                                pendingItems.length > 0 ||
                                (job.status !== "awaiting_approval" &&
                                  mechanicId === job.assigned_mechanic_id)
                              }
                              onClick={() =>
                                void runAction(
                                  () =>
                                    staffApi.assignRepairJob(
                                      job.id,
                                      mechanicId,
                                    ),
                                  "Mechanic assigned to approved scope.",
                                )
                              }
                              className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold disabled:opacity-45"
                            >
                              {job.assigned_mechanic
                                ? job.status === "awaiting_approval"
                                  ? "Confirm assignment"
                                  : "Reassign mechanic"
                                : "Assign mechanic"}
                            </button>
                          </div>

                          {job.status === "awaiting_approval" && (
                            <p className="text-xs text-slate-600">
                              Once all decisions are in, assignment moves
                              approved work to Awaiting repair. The mechanic
                              submits a time and starts work.
                            </p>
                          )}
                        </div>
                      </>
                    )}
                    <div className="space-y-3">
                      <h3 className="text-sm font-bold text-slate-900">
                        Mechanic work log & parts used
                      </h3>
                      <div className="rounded-xl border border-slate-200 p-4 text-xs">
                        <div className="font-bold uppercase text-slate-400">
                          Work performed summary
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-700">
                          {job.work_performed ||
                            "No mechanic work summary recorded yet."}
                        </p>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="rounded-xl border border-slate-200 p-4 text-xs">
                          <div className="font-bold uppercase text-slate-400">
                            Labor recorded
                          </div>
                          {job.labor_entries?.length ? (
                            <ul className="mt-2 space-y-1.5 text-slate-700">
                              {job.labor_entries.map((entry) => (
                                <li key={entry.id}>
                                  <b>{entry.description}</b> ·{" "}
                                  {entry.minutes_worked} min
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="mt-2 text-slate-500">
                              No labor entries logged.
                            </p>
                          )}
                        </div>
                        <div className="rounded-xl border border-slate-200 p-4 text-xs">
                          <div className="font-bold uppercase text-slate-400">
                            Parts used
                          </div>
                          {job.parts_used?.length ? (
                            <ul className="mt-2 space-y-1.5 text-slate-700">
                              {job.parts_used.map((part) => (
                                <li key={part.id}>
                                  {part.quantity} × <b>{part.part_name}</b>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="mt-2 text-slate-500">
                              No parts logged.
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </section>
                )}

                {tab === "quality" && (
                  <section className="sf-card space-y-5 p-5 lg:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="sf-kicker">
                          Step 9 & 10 · QC & customer handover
                        </div>
                        <h2 className="mt-1 text-lg font-bold text-slate-900">
                          Final quality inspection & delivery
                        </h2>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {role === "admin" &&
                          job.status === "completed_for_quality_check" && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => setReturnConfirmOpen(true)}
                              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800"
                            >
                              Return to mechanic
                            </button>
                          )}
                        {job.status === "ready_for_pickup" &&
                          latestQc?.outcome === "passed" && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeliveryError("");
                                setDeliveryOpen(true);
                              }}
                              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                            >
                              Record vehicle delivery →
                            </button>
                          )}
                      </div>
                    </div>

                    {returned(job) && (
                      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
                        <b>
                          Returned to{" "}
                          {job.assigned_mechanic?.name ||
                            "the assigned mechanic"}{" "}
                          for correction
                        </b>
                        <p>
                          Waiting for corrected work and a new inspection.
                          Vehicle release is blocked.
                        </p>
                      </div>
                    )}
                    {job.work_performed && (
                      <section className="rounded-xl border border-slate-200 p-4 text-sm">
                        <h3 className="font-bold">
                          Mechanic handoff · {job.assigned_mechanic?.name}
                        </h3>
                        <p className="my-2 whitespace-pre-wrap break-words">
                          {job.work_performed}
                        </p>
                        <button
                          className="text-xs font-bold text-blue-700"
                          onClick={() => setTab("mechanic")}
                        >
                          View parts and labor →
                        </button>
                      </section>
                    )}
                    {job.status === "completed_for_quality_check" && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-bold text-slate-700">
                            Final QC Inspector (pre-assigned from initial check)
                          </div>
                          <span className="text-xs font-semibold text-slate-600">
                            Current:{" "}
                            <b className="text-slate-900">
                              {job.assigned_inspector?.name || "Unassigned"}
                            </b>
                          </span>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                          <label className="text-xs font-bold text-slate-600">
                            Confirm or reassign inspector
                            <select
                              disabled={saving}
                              value={inspectorId}
                              onChange={(event) =>
                                setInspectorId(event.target.value)
                              }
                              className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                            >
                              <option value="">
                                Choose an active inspector
                              </option>
                              {inspectors
                                .filter(
                                  (insp) =>
                                    insp.id !== job.assigned_mechanic_id,
                                )
                                .map((insp) => (
                                  <option key={insp.id} value={insp.id}>
                                    {insp.name}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <button
                            type="button"
                            disabled={
                              saving ||
                              !inspectorId ||
                              inspectorId === job.assigned_inspector_id
                            }
                            onClick={() =>
                              void runAction(
                                () =>
                                  staffApi.assignInspector(job.id, inspectorId),
                                "Final QC inspector updated and notified.",
                              )
                            }
                            className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold disabled:opacity-45"
                          >
                            {job.assigned_inspector_id
                              ? "Reassign QC inspector"
                              : "Assign QC inspector"}
                          </button>
                        </div>
                      </div>
                    )}

                    {latestQc ? (
                      <div className="rounded-xl border border-slate-200 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <b className="text-sm text-slate-900">
                              QC Attempt #{latestQc.attempt_number}
                            </b>
                            <div className="text-xs text-slate-500">
                              Inspector:{" "}
                              {latestQc.inspector?.name || "Assigned inspector"}
                            </div>
                          </div>
                          <span
                            className={statusBadgeClass(
                              latestQc.outcome || latestQc.status,
                            )}
                          >
                            {statusLabel(latestQc.outcome || latestQc.status)}
                          </span>
                        </div>
                        {(latestQc.checklist_items?.length ?? 0) > 0 && (
                          <div className="mt-4 grid gap-2 sm:grid-cols-2">
                            {(latestQc.checklist_items || []).map((check) => (
                              <div
                                key={check.id}
                                className={`rounded-lg border p-3 text-xs ${
                                  check.result === "fail"
                                    ? "border-red-200 bg-red-50"
                                    : "border-slate-200 bg-slate-50"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <b>{check.label}</b>
                                  <span
                                    className={statusBadgeClass(
                                      check.result || "draft",
                                    )}
                                  >
                                    {check.result
                                      ? statusLabel(check.result)
                                      : "Pending"}
                                  </span>
                                </div>
                                {!!check._count?.photos &&
                                  latestQc.status === "submitted" && (
                                    <QcEvidence job={job.id} id={check.id} />
                                  )}
                                {check.failure_reason && (
                                  <p className="mt-1.5 text-red-700">
                                    {check.failure_reason}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                        Final quality inspection begins once the mechanic
                        submits completed repairs.
                      </div>
                    )}

                    {job.delivery && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
                        <div className="text-sm font-bold">
                          Delivered ·{" "}
                          {new Date(job.delivery.delivered_at).toLocaleString()}
                        </div>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          <div>
                            <b>Recipient:</b> {job.delivery.recipient_name} (
                            {job.delivery.recipient_type ===
                            "registered_customer"
                              ? "Registered customer"
                              : job.delivery.recipient_relationship ||
                                "Authorized representative"}
                            )
                          </div>
                          <div>
                            <b>Verification:</b>{" "}
                            {job.delivery.identity_verification_method.replaceAll(
                              "_",
                              " ",
                            )}
                          </div>
                          {job.delivery.advisor?.name && (
                            <div>
                              <b>Released by:</b> {job.delivery.advisor.name}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </section>
                )}
              </div>

              <Attention
                focus={focus}
                key={job.id}
                job={job}
                basePath={basePath}
                refresh={() => load(true)}
              />
              <aside className="min-w-0 space-y-4 xl:col-start-2">
                <div className="sf-card p-5 text-xs">
                  <div className="sf-kicker">Vehicle & customer</div>
                  <div className="mt-3 space-y-2.5">
                    <RailRow
                      label="Customer"
                      value={
                        job.appointment?.customer?.user?.name || "Customer"
                      }
                    />
                    <RailRow
                      label="Email"
                      value={job.appointment?.customer?.user?.email || "—"}
                    />
                    <RailRow
                      label="Vehicle"
                      value={`${job.vehicle?.year || ""} ${job.vehicle?.make || ""} ${job.vehicle?.model || ""}`.trim()}
                    />
                    <RailRow
                      label="Plate"
                      value={job.vehicle?.plate_number || "—"}
                    />
                    <RailRow
                      label="Odometer"
                      value={
                        job.odometer_reading != null
                          ? `${Number(job.odometer_reading).toLocaleString()} km`
                          : "Not recorded"
                      }
                    />
                  </div>
                </div>

                <div className="sf-card p-5 text-xs">
                  <div className="sf-kicker">Assigned team</div>
                  <div className="mt-3 space-y-2.5">
                    <RailRow
                      label="Inspector"
                      value={
                        job.assigned_inspector?.name ||
                        job.inspection_report?.submitter?.name ||
                        "Unassigned"
                      }
                    />
                    <RailRow
                      label="Mechanic"
                      value={job.assigned_mechanic?.name || "Unassigned"}
                    />
                  </div>
                </div>

                {!!job.notes?.length && (
                  <details className="sf-card p-5 text-xs">
                    <summary className="cursor-pointer font-semibold">
                      Workshop notes and earlier messages ({job.notes.length})
                    </summary>
                    {job.notes.map((n) => (
                      <div key={n.id} className="mt-3 break-words">
                        <b>{n.author?.name || "Workshop"}</b> -{" "}
                        {new Date(n.created_at).toLocaleString()}
                        <p>{n.note}</p>
                      </div>
                    ))}
                  </details>
                )}
                <ReviewTimeline
                  job={job}
                  basePath={basePath}
                  refresh={() => load(true)}
                />
              </aside>
            </div>
          </>
        )}
      </main>

      {deliveryOpen && job && (
        <VehicleDeliveryDialog
          job={job}
          isSaving={saving}
          error={deliveryError}
          onClose={() => {
            if (!saving) setDeliveryOpen(false);
          }}
          onSubmit={handleDeliverySubmit}
        />
      )}
      {returnConfirmOpen && job && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <span className="inline-flex rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-800">
              Return to mechanic
            </span>
            <h2 className="mt-3 text-lg font-bold text-slate-900">
              Return {job.job_number} to mechanic?
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              The repair job will move back to In Progress so the mechanic can
              make corrections before final inspection.
            </p>
            <label className="mt-4 block text-xs font-bold text-slate-600">
              Reason / instructions for mechanic
              <textarea
                autoFocus
                rows={3}
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="Explain what needs to be re-checked or corrected..."
                className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setReturnConfirmOpen(false);
                  setReturnReason("");
                }}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const reasonText = returnReason.trim();
                  setReturnConfirmOpen(false);
                  setReturnReason("");
                  void runAction(
                    () =>
                      staffApi.updateRepairJobStatus(
                        job.id,
                        "in_progress",
                        reasonText || undefined,
                      ),
                    "Job returned to mechanic.",
                  );
                }}
                className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {saving ? "Returning..." : "Return to mechanic"}
              </button>
            </div>
          </div>
        </div>
      )}
    </StaffFrame>
  );
}

function InfoBox({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 p-4 text-xs">
      <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
        {label}
      </div>
      <div className="mt-1 text-sm font-bold text-slate-900">{value}</div>
      {sub && <div className="mt-0.5 text-slate-500">{sub}</div>}
    </div>
  );
}

function RailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-slate-500">{label}</span>
      <b className="text-right text-slate-800">{value}</b>
    </div>
  );
}

function EstimateBucket({
  title,
  tone,
  empty,
  items,
  defaultOpen = false,
}: {
  title: string;
  tone: "emerald" | "amber" | "red" | "slate";
  empty: string;
  items: EstimateItem[];
  defaultOpen?: boolean;
}) {
  const [toggled, setToggled] = useState<boolean | null>(null);
  const [filter, setFilter] = useState("");
  const isOpen = toggled ?? (defaultOpen && items.length > 0);
  const bucketTotal = items.reduce(
    (sum, item) =>
      sum + Number(item.quantity || 0) * Number(item.unit_price || 0),
    0,
  );
  const query = filter.trim().toLowerCase();
  const visibleItems = query
    ? items.filter((item) =>
        `${item.description || ""} ${item.source_label || ""}`
          .toLowerCase()
          .includes(query),
      )
    : items;

  const borderClass =
    tone === "emerald"
      ? "border-emerald-200 bg-emerald-50/60"
      : tone === "amber"
        ? "border-amber-200 bg-amber-50/60"
        : tone === "red"
          ? "border-red-200 bg-red-50/50"
          : "border-slate-200 bg-slate-50";

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <button
        type="button"
        onClick={() => setToggled(!isOpen)}
        className="flex w-full items-center justify-between gap-3 bg-slate-50/80 px-4 py-2.5 text-left hover:bg-slate-100/80"
      >
        <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
          {title}
        </h3>
        <div className="flex items-center gap-2.5">
          {items.length > 0 && (
            <span className="sf-money text-xs font-bold text-slate-700">
              {formatPeso(bucketTotal)}
            </span>
          )}
          <span className="text-xs text-slate-400">{isOpen ? "▴" : "▾"}</span>
        </div>
      </button>
      {isOpen && (
        <div className="border-t border-slate-100 p-3">
          {items.length === 0 ? (
            <p className="text-xs text-slate-400">{empty}</p>
          ) : (
            <>
              {items.length > 5 && (
                <input
                  type="text"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Filter items..."
                  className="mb-2.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500"
                />
              )}
              {visibleItems.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No items match that filter.
                </p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {visibleItems.map((item) => (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3 text-xs ${borderClass}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <b className="text-sm text-slate-900">
                          {item.description}
                        </b>
                        <span className="sf-money font-bold text-slate-900">
                          {formatPeso(
                            Number(item.quantity || 0) *
                              Number(item.unit_price || 0),
                          )}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-slate-600">
                        <span>
                          {item.item_type === "labor"
                            ? "Catalog labor"
                            : "Catalog part"}{" "}
                          · Qty {item.quantity} · Source:{" "}
                          {item.source_label || "Documented requirement"}
                        </span>
                        <span className="font-semibold">
                          {decisionLabel(item.decision)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
