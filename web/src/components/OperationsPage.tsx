"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import StaffFrame from "@/components/StaffFrame";
import VehicleDeliveryDialog from "@/components/VehicleDeliveryDialog";

const labels: Record<string, string> = {
  requested: "Requested",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  received: "Received",
  inspection: "Inspection",
  awaiting_approval: "Awaiting approval",
  scheduled: "Scheduled",
  in_progress: "In progress",
  completed_for_quality_check: "Quality inspection pending",
  quality_check: "Final inspection in progress",
  ready_for_pickup: "Ready for pickup",
  delivered: "Delivered",
  on_hold: "On hold",
};
type Kind =
  | "appointments"
  | "jobs"
  | "mechanics"
  | "customers"
  | "estimates"
  | "quality";

type Props = {
  role: "admin" | "advisor";
  active: string;
  kind: Kind;
  title: string;
  description: string;
};

const currentEstimateItems = (job: any) => {
  const revisions = job?.estimate?.revisions || [];
  return revisions[revisions.length - 1]?.items || [];
};

const scheduleBlockReason = (job: any): string | null => {
  const items = currentEstimateItems(job);
  if (!job.assigned_mechanic_id) return "Assign an active mechanic before scheduling.";
  if (!items.length || !items.some((item: any) => item.decision === "approved"))
    return "At least one item in the current estimate must be customer-approved.";
  if (items.some((item: any) => item.decision === "pending"))
    return "Resolve all pending estimate decisions before scheduling.";
  return null;
};

const decisionLabel = (decision?: string) => {
  if (decision === "approved") return "Approved";
  if (decision === "rejected") return "Rejected · not authorized";
  if (decision === "deferred") return "Deferred · not authorized";
  return "Pending · not authorized";
};

export default function OperationsPage({
  role,
  active,
  kind,
  title,
  description,
}: Props) {
  const [data, setData] = useState<any>({
    appointments: [],
    jobs: [],
    mechanics: [],
    customers: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [estimateJob, setEstimateJob] = useState<any>(null);
  const [estimateReport, setEstimateReport] = useState<any>(null);
  const [estimateDescription, setEstimateDescription] = useState("");
  const [estimateItems, setEstimateItems] = useState<any[]>([]);
  const [catalogServices, setCatalogServices] = useState<any[]>([]);
  const [catalogParts, setCatalogParts] = useState<any[]>([]);
  const [overlapConfirmed, setOverlapConfirmed] = useState(false);
  const [estimateError, setEstimateError] = useState("");
  const [estimateSaving, setEstimateSaving] = useState(false);
  const [estimateSearch, setEstimateSearch] = useState("");
  const [estimateStatus, setEstimateStatus] = useState("all");
  const [estimateDate, setEstimateDate] = useState("today");
  const [estimateSort, setEstimateSort] = useState("event_desc");
  const [estimatePage, setEstimatePage] = useState(1);
  const [estimatePageSize, setEstimatePageSize] = useState(10);
  const [assignmentJob, setAssignmentJob] = useState<any>(null);
  const [assignmentMechanicId, setAssignmentMechanicId] = useState("");
  const [assignmentError, setAssignmentError] = useState("");
  const [assignmentSaving, setAssignmentSaving] = useState(false);
  const [schedulingJobId, setSchedulingJobId] = useState<string | null>(null);
  const [deliveryJob, setDeliveryJob] = useState<any>(null);
  const [deliverySaving, setDeliverySaving] = useState(false);
  const [deliveryError, setDeliveryError] = useState("");
  const [todayKey, setTodayKey] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await staffApi.staffWorkspace());
    } catch (e: any) {
      setError(
        e?.response?.data?.message || "Unable to load live operations data.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    const today = new Date();
    setTodayKey(
      `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`,
    );
  }, []);
  const action = async (fn: () => Promise<any>) => {
    try {
      await fn();
      await load();
    } catch (e: any) {
      setError(e?.response?.data?.message || "Action failed.");
    }
  };
  const markAsScheduled = async (jobId: string) => {
    setSchedulingJobId(jobId);
    await action(() => staffApi.updateRepairJobStatus(jobId, "scheduled"));
    setSchedulingJobId(null);
  };
  const saveDelivery = async (payload: {
    recipient_type: "registered_customer" | "authorized_representative";
    recipient_name: string;
    recipient_relationship?: string;
    identity_verification_method: "government_id_sighted" | "customer_account_match" | "pickup_authorization" | "other";
    advisor_confirmed_identity: boolean;
  }) => {
    if (!deliveryJob) return;
    setDeliverySaving(true);
    setDeliveryError("");
    try {
      await staffApi.completeDelivery(deliveryJob.id, payload);
      setDeliveryJob(null);
      await load();
    } catch (e: any) {
      setDeliveryError(e?.response?.data?.message || "Unable to record delivery.");
    } finally {
      setDeliverySaving(false);
    }
  };
  const openAssignment = (job: any) => {
    setAssignmentJob(job);
    setAssignmentMechanicId(job.assigned_mechanic_id || "");
    setAssignmentError("");
  };
  const saveAssignment = async () => {
    if (!assignmentJob || !assignmentMechanicId) return;
    setAssignmentSaving(true);
    setAssignmentError("");
    try {
      await staffApi.assignRepairJob(assignmentJob.id, assignmentMechanicId);
      setAssignmentJob(null);
      await load();
    } catch (e: any) {
      setAssignmentError(e?.response?.data?.message || "Unable to assign this mechanic.");
    } finally {
      setAssignmentSaving(false);
    }
  };
  const blankEstimateItem = (job: any, itemType: "labor" | "part" = "labor") => ({
    description: "",
    quantity: 1,
    unit_price: 0,
    item_type: itemType,
    catalog_service_id: itemType === "labor" ? "" : undefined,
    catalog_part_id: itemType === "part" ? "" : undefined,
    source_type: "requested_service",
    source_id: job.appointment?.service?.id || "",
    source_label: job.appointment?.service?.name || "Requested service",
  });
  const openEstimateEditor = async (job: any) => {
    setEstimateJob(job);
    setEstimateError("");
    try {
      const [activeServices, activeParts] = await Promise.all([staffApi.servicesActive(), staffApi.partsActive()]);
      setCatalogServices(activeServices);
      setCatalogParts(activeParts);
    } catch (e: any) {
      setEstimateError(e?.response?.data?.message || "Active catalog entries could not be loaded.");
    }
    setOverlapConfirmed(false);
    setEstimateDescription(job.estimate?.description || `Estimate for ${job.job_number}`);
    setEstimateItems(
      job.estimate?.items?.length
        ? job.estimate.items.map((item: any) => ({
            ...item,
            quantity: Number(item.quantity),
            unit_price: Number(item.unit_price),
            source_type: item.source_type || "documented_requirement",
            source_label: item.source_label || "Legacy estimate item",
          }))
        : [blankEstimateItem(job, "labor")],
    );
    setEstimateReport(null);
    if (job.inspection_report?.status === "submitted") {
      try {
        setEstimateReport(await staffApi.getInspectionReport(job.id));
      } catch {
        setEstimateError("The submitted inspection report could not be loaded.");
      }
    }
  };
  const saveEstimate = async () => {
    if (!estimateJob || !estimateItems.length) return;
    if (estimateItems.some((item) => !item.catalog_service_id && !item.catalog_part_id)) {
      setEstimateError("Select an active catalog service or part for every estimate line.");
      return;
    }
    const hasOilChange = estimateItems.some((item) => item.catalog_service_id && item.description === "Engine Oil Change");
    const hasOilFilter = estimateItems.some((item) => item.catalog_service_id && item.description === "Oil Filter Replacement");
    if (hasOilChange && hasOilFilter && !overlapConfirmed) {
      setEstimateError("Engine Oil Change and Oil Filter Replacement may overlap. Review both labor lines and explicitly confirm to continue.");
      return;
    }
    if (estimateItems.some((item) => !item.source_label?.trim() || Number(item.quantity) < 1)) {
      setEstimateError("Complete each catalog item, quantity, and source before sending.");
      return;
    }
    setEstimateSaving(true);
    setEstimateError("");
    try {
      await staffApi.createEstimate(estimateJob.id, {
        description: estimateDescription.trim(),
        labor_amount: 0,
        parts_amount: 0,
        items: estimateItems.map((item) => ({
          description: item.description.trim(),
          quantity: Number(item.quantity),
          unit_price: Number(item.unit_price),
          item_type: item.item_type,
          source_type: item.source_type,
          source_id: item.source_id || undefined,
          source_label: item.source_label.trim(),
          catalog_service_id: item.catalog_service_id || undefined,
          catalog_part_id: item.catalog_part_id || undefined,
        })),
      });
      setEstimateJob(null);
      await load();
    } catch (e: any) {
      setEstimateError(e?.response?.data?.message || "Unable to send estimate.");
    } finally {
      setEstimateSaving(false);
    }
  };
  const rows = useMemo(
    () =>
      kind === "appointments"
        ? data.appointments
              : kind === "jobs" || kind === "estimates" || kind === "quality"
          ? data.jobs.filter((j: any) =>
              kind === "estimates"
                  ? true
                  : kind === "quality"
                  ? ["completed_for_quality_check", "quality_check", "ready_for_pickup", "delivered"].includes(j.status) ||
                    (j.status === "in_progress" && j.quality_inspections?.[0]?.outcome === "failed")
                  : true,
            )
          : kind === "mechanics"
            ? data.mechanics
            : data.customers,
    [data, kind],
  );
  const estimateFilteredRows = useMemo(() => {
    if (kind !== "estimates") return rows;
    const query = estimateSearch.trim().toLowerCase();
    const filtered = rows.filter((job: any) => {
      const eventDate = job.estimate?.updated_at || job.estimate?.created_at || job.updated_at || job.created_at;
      const event = eventDate ? new Date(eventDate) : null;
      const eventKey = event ? `${event.getFullYear()}-${String(event.getMonth() + 1).padStart(2, "0")}-${String(event.getDate()).padStart(2, "0")}` : "";
      const customer = job.appointment?.customer?.user?.name || "";
      const vehicle = `${job.vehicle?.make || ""} ${job.vehicle?.model || ""} ${job.vehicle?.plate_number || ""}`;
      const searchable = `${job.job_number || ""} ${customer} ${vehicle} ${job.estimate?.description || ""}`.toLowerCase();
      return (
        (!query || searchable.includes(query)) &&
        (estimateStatus === "all" || (job.estimate?.status || "no_estimate") === estimateStatus) &&
        (estimateDate === "all" || (estimateDate === "today" ? todayKey !== null && eventKey === todayKey : eventKey >= estimateDate))
      );
    });
    return [...filtered].sort((a: any, b: any) => {
      if (estimateSort === "total_desc" || estimateSort === "total_asc") {
        const difference = Number(a.estimate?.total_amount || 0) - Number(b.estimate?.total_amount || 0);
        return estimateSort === "total_desc" ? -difference : difference;
      }
      if (estimateSort === "job_asc") return String(a.job_number || "").localeCompare(String(b.job_number || ""));
      const aDate = new Date(a.estimate?.updated_at || a.estimate?.created_at || a.updated_at || a.created_at || 0).getTime();
      const bDate = new Date(b.estimate?.updated_at || b.estimate?.created_at || b.updated_at || b.created_at || 0).getTime();
      return estimateSort === "event_asc" ? aDate - bDate : bDate - aDate;
    });
  }, [rows, kind, estimateSearch, estimateStatus, estimateDate, estimateSort, todayKey]);
  const estimatePageCount = Math.max(1, Math.ceil(estimateFilteredRows.length / estimatePageSize));
  const visibleEstimateRows = estimateFilteredRows.slice((estimatePage - 1) * estimatePageSize, estimatePage * estimatePageSize);
  useEffect(() => {
    setEstimatePage(1);
  }, [estimateSearch, estimateStatus, estimateDate, estimateSort, estimatePageSize]);
  const laborTotal = estimateItems
    .filter((item) => item.item_type === "labor")
    .reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unit_price || 0), 0);
  const partsTotal = estimateItems
    .filter((item) => item.item_type === "part")
    .reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unit_price || 0), 0);
  const oilChangeOverlap = estimateItems.some((item) => item.catalog_service_id && item.description === "Engine Oil Change") && estimateItems.some((item) => item.catalog_service_id && item.description === "Oil Filter Replacement");
  const assignmentItems = currentEstimateItems(assignmentJob);
  const assignmentApprovedItems = assignmentItems.filter((item: any) => item.decision === "approved");
  const assignmentExcludedItems = assignmentItems.filter((item: any) => item.decision !== "approved");
  const selectedMechanic = data.mechanics.find((mechanic: any) => mechanic.id === assignmentMechanicId);
  const selectedMechanicWorkload = assignmentMechanicId
    ? data.jobs.filter((job: any) => job.assigned_mechanic_id === assignmentMechanicId && !["delivered", "cancelled"].includes(job.status)).length
    : 0;
  return (
    <StaffFrame role={role} active={active}>
      <main className="sf-page p-5 lg:p-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="sf-kicker">
              {role === "admin" ? "A" : "W"} / {active}
            </div>
            <h1 className="mt-2 text-3xl font-bold">{title}</h1>
            <p className="mt-1 text-sm text-slate-500">{description}</p>
          </div>
          <button
            onClick={load}
            disabled={loading}
            className="sf-primary rounded-lg px-4 py-2 text-xs font-bold"
          >
            {loading ? "Refreshing..." : "Refresh data"}
          </button>
        </div>
        {error && (
          <div className="mt-6 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {kind === "estimates" && (
          <section className="sf-card mt-6 p-4 lg:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-900">Estimate workspace</div>
                <p className="mt-1 text-xs text-slate-500">Review estimate activity, customer status, and preparation work.</p>
              </div>
              <button type="button" onClick={() => { setEstimateSearch(""); setEstimateStatus("all"); setEstimateDate("today"); setEstimateSort("event_desc"); setEstimatePage(1); }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">Reset filters</button>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(220px,1.6fr)_160px_170px_180px_110px]">
              <label className="text-xs font-bold text-slate-600">Search<input value={estimateSearch} onChange={(event) => setEstimateSearch(event.target.value)} className="sf-input mt-2 w-full p-2.5 text-sm" placeholder="Job, customer, vehicle, estimate..." /></label>
              <label className="text-xs font-bold text-slate-600">Status<select value={estimateStatus} onChange={(event) => setEstimateStatus(event.target.value)} className="sf-input mt-2 w-full p-2.5 text-sm"><option value="all">All statuses</option><option value="sent">Sent</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="no_estimate">Needs estimate</option></select></label>
              <label className="text-xs font-bold text-slate-600">Activity date<select value={estimateDate} onChange={(event) => setEstimateDate(event.target.value)} className="sf-input mt-2 w-full p-2.5 text-sm"><option value="today">Today</option><option value="all">All dates</option></select></label>
              <label className="text-xs font-bold text-slate-600">Sort by<select value={estimateSort} onChange={(event) => setEstimateSort(event.target.value)} className="sf-input mt-2 w-full p-2.5 text-sm"><option value="event_desc">Newest activity</option><option value="event_asc">Oldest activity</option><option value="total_desc">Highest total</option><option value="total_asc">Lowest total</option><option value="job_asc">Job number</option></select></label>
              <label className="text-xs font-bold text-slate-600">Rows<select value={estimatePageSize} onChange={(event) => setEstimatePageSize(Number(event.target.value))} className="sf-input mt-2 w-full p-2.5 text-sm"><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option></select></label>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span>{estimateFilteredRows.length} matching {estimateFilteredRows.length === 1 ? "record" : "records"}</span><span>Default view: today’s estimate activity</span></div>
          </section>
        )}
        <section className="sf-card mt-8 overflow-x-auto">
          <div className="min-w-0">
            {kind === "appointments" && (
              <>
                <div className="sf-table-head hidden grid-cols-[150px_1.4fr_1fr_130px_190px] gap-3 p-4 md:grid">
                  <span>DATE / TIME</span>
                  <span>CUSTOMER / VEHICLE</span>
                  <span>SERVICE</span>
                  <span>STATUS</span>
                  <span>ACTIONS</span>
                </div>
                {rows.map((a: any) => (
                  <div
                    key={a.id}
                    className="grid grid-cols-1 items-center gap-3 border-t border-slate-100 p-4 text-xs md:grid-cols-[150px_1.4fr_1fr_130px_190px]"
                  >
                    <span className="font-semibold text-blue-600">
                      {new Date(a.start_at).toLocaleString()}
                    </span>
                    <span>
                      <b>{a.customer?.user?.name || "Customer"}</b>
                      <small className="block text-slate-500">
                        {a.vehicle?.make} {a.vehicle?.model} ·{" "}
                        {a.vehicle?.plate_number}
                      </small>
                    </span>
                    <span>{a.service?.name || "Service"}</span>
                    <span className="sf-status">
                      {labels[a.status] || a.status}
                    </span>
                    <span className="flex flex-wrap gap-2">
                      {a.status === "requested" && (
                        <button
                          onClick={() =>
                            action(() => staffApi.confirmAppointment(a.id))
                          }
                          className="sf-primary rounded px-2 py-1 text-[11px] font-bold"
                        >
                          Confirm
                        </button>
                      )}
                      {["requested", "confirmed"].includes(a.status) && (
                        <button
                          onClick={() =>
                            action(() => staffApi.cancelAppointment(a.id))
                          }
                          className="rounded border border-slate-200 px-2 py-1 text-[11px]"
                        >
                          Cancel
                        </button>
                      )}
                    </span>
                  </div>
                ))}
              </>
            )}
            {(kind === "jobs" ||
              kind === "estimates" ||
              kind === "quality") && (
              <>
                <div className="sf-table-head hidden grid-cols-[130px_1.4fr_1fr_150px_210px] gap-3 p-4 md:grid">
                  <span>JOB</span>
                  <span>VEHICLE / CUSTOMER</span>
                  <span>MECHANIC</span>
                  <span>STATUS</span>
                  <span>WORKFLOW</span>
                </div>
                {(kind === "estimates" ? visibleEstimateRows : rows).map((j: any) => (
                  <div
                    key={j.id}
                    className="grid grid-cols-1 items-center gap-3 border-t border-slate-100 p-4 text-xs md:grid-cols-[130px_1.4fr_1fr_150px_210px]"
                  >
                    <span className="font-mono font-bold text-blue-600">
                      {j.job_number}
                    </span>
                    <span>
                      <b>
                        {j.vehicle?.make} {j.vehicle?.model}
                      </b>
                      <small className="block text-slate-500">
                        {j.appointment?.customer?.user?.name} ·{" "}
                        {j.vehicle?.plate_number}
                      </small>
                    </span>
                    <span>
                      <div className="flex flex-col items-start gap-1">
                        <b>{j.assigned_mechanic?.name || "Unassigned"}</b>
                        <button
                          type="button"
                          onClick={() => openAssignment(j)}
                          disabled={["delivered", "cancelled"].includes(j.status) || !currentEstimateItems(j).some((item: any) => item.decision === "approved")}
                          className="font-bold text-blue-600 disabled:cursor-not-allowed disabled:text-slate-400"
                        >
                          {j.assigned_mechanic ? "Review scope / reassign" : "Review scope / assign"}
                        </button>
                        <small className="text-slate-500">
                          {data.jobs.filter((candidate: any) => candidate.assigned_mechanic_id === j.assigned_mechanic_id && j.assigned_mechanic_id && !["delivered", "cancelled"].includes(candidate.status)).length} active jobs for this mechanic
                        </small>
                        {!currentEstimateItems(j).some((item: any) => item.decision === "approved") && !["delivered", "cancelled"].includes(j.status) && (
                          <small className="text-amber-700">Customer approval is required before assignment.</small>
                        )}
                      </div>
                    </span>
                    <span className="sf-status">
                      {kind === "quality" && j.status === "in_progress" && j.quality_inspections?.[0]?.outcome === "failed"
                        ? "Corrections in progress"
                        : labels[j.status] || j.status}
                    </span>
                    <span className="text-slate-500">
                      {j.estimate
                        ? `Estimate ₱${Number(j.estimate.total_amount).toLocaleString()} · ${j.estimate.status}`
                        : "No estimate prepared"}
                      {kind === "estimates" && j.inspection_report?.status === "submitted" && (
                        <span className="mt-1 block font-semibold text-amber-700">
                          {j.inspection_report.findings?.some((f: any) => ["high", "critical"].includes(f.severity))
                            ? "Safety concerns found in inspection"
                            : "Inspection reviewed"}
                        </span>
                      )}
                      {j.inspection_report?.status === "submitted" && (
                        <a
                          className="mt-1 block font-bold text-emerald-700"
                          href={`/advisor/repair-jobs/${j.id}/inspection`}
                        >
                          View inspection report →
                        </a>
                      )}
                      {kind === "estimates" && (
                        <button
                          type="button"
                          onClick={() => openEstimateEditor(j)}
                          className="mt-1 block font-bold text-blue-600"
                        >
                          {j.estimate ? "Revise estimate →" : "Prepare estimate →"}
                        </button>
                      )}
                      <a
                        className="mt-1 block font-bold text-blue-600"
                        href={`${role === "admin" ? "/admin/dashboard" : "/advisor/dashboard"}#repair-jobs`}
                      >
                        Open workflow →
                      </a>
                      {kind === "jobs" && j.status === "awaiting_approval" && (() => {
                        const reason = scheduleBlockReason(j);
                        return (
                          <div className="mt-2">
                            <button
                              type="button"
                              disabled={Boolean(reason) || schedulingJobId === j.id}
                              onClick={() => void markAsScheduled(j.id)}
                              className="block rounded bg-blue-600 px-3 py-2 font-bold text-white disabled:cursor-not-allowed disabled:bg-slate-300"
                            >
                              {schedulingJobId === j.id ? "Scheduling…" : "Mark as scheduled"}
                            </button>
                            <small className="mt-1 block text-slate-500">
                              {reason || "Changes the repair-job status only; the appointment date and time stay unchanged."}
                            </small>
                          </div>
                        );
                      })()}
                      {kind === "quality" && j.status === "completed_for_quality_check" && (
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Return ${j.job_number} to the assigned mechanic for more work?`)) {
                              action(() => staffApi.updateRepairJobStatus(j.id, "in_progress"));
                            }
                          }}
                          className="mt-2 block font-bold text-amber-700"
                        >
                          Return to work →
                        </button>
                      )}
                      {kind === "quality" && j.status === "ready_for_pickup" && j.quality_inspections?.[0]?.outcome === "passed" && (
                        <button
                          type="button"
                          onClick={() => { setDeliveryJob(j); setDeliveryError(""); }}
                          className="mt-2 block rounded bg-emerald-700 px-3 py-2 font-bold text-white hover:bg-emerald-800"
                        >
                          Review final work & record delivery
                        </button>
                      )}
                      {kind === "quality" && j.status === "delivered" && j.delivery && (
                        <div className="mt-2 rounded-lg border border-emerald-100 bg-emerald-50 p-2 text-[11px] text-emerald-900">
                          <b>Delivered {new Date(j.delivery.delivered_at).toLocaleString()}</b>
                          <div>Recipient: {j.delivery.recipient_name} · {j.delivery.recipient_type === "registered_customer" ? "Registered customer" : "Authorized representative"}</div>
                          {j.delivery.advisor?.name && <div>Responsible advisor: {j.delivery.advisor.name}</div>}
                          <div>Identity attested · {j.delivery.identity_verification_method.replaceAll("_", " ")}</div>
                        </div>
                      )}
                      {kind === "quality" && j.quality_inspections?.[0] && (
                        <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px]">
                          <b>Attempt {j.quality_inspections[0].attempt_number}</b>
                          <span className="ml-1 text-slate-600">
                            · {j.quality_inspections[0].outcome || j.quality_inspections[0].status}
                          </span>
                          {j.quality_inspections[0].checklist_items?.filter((check: any) => check.result === "fail").map((check: any) => (
                            <div key={check.id} className="mt-1 text-red-700">
                              {check.label}: {check.failure_reason}
                            </div>
                          ))}
                        </div>
                      )}
                    </span>
                  </div>
                ))}
              </>
            )}
            {kind === "mechanics" && (
              <>
                <div className="sf-table-head hidden grid-cols-[1.5fr_1.5fr_1fr] gap-3 p-4 md:grid">
                  <span>MECHANIC</span>
                  <span>CONTACT</span>
                  <span>ACTIVE JOBS</span>
                </div>
                {rows.map((m: any) => (
                  <div
                    key={m.id}
                    className="grid grid-cols-1 gap-3 border-t border-slate-100 p-4 text-xs md:grid-cols-[1.5fr_1.5fr_1fr]"
                  >
                    <span>
                      <b>{m.name}</b>
                      <small className="block text-slate-500">
                        Mechanic account
                      </small>
                    </span>
                    <span>{m.email}</span>
                    <span className="sf-status">
                      {
                        data.jobs.filter(
                          (j: any) =>
                            j.assigned_mechanic_id === m.id &&
                            !["delivered", "cancelled"].includes(j.status),
                        ).length
                      }{" "}
                      active jobs
                    </span>
                  </div>
                ))}
              </>
            )}
            {kind === "customers" && (
              <>
                <div className="sf-table-head hidden grid-cols-[1.4fr_1.5fr_1fr_1fr] gap-3 p-4 md:grid">
                  <span>CUSTOMER</span>
                  <span>CONTACT</span>
                  <span>VEHICLES</span>
                  <span>ACCOUNT</span>
                </div>
                {rows.map((c: any) => (
                  <div
                    key={c.id}
                    className="grid grid-cols-1 gap-3 border-t border-slate-100 p-4 text-xs md:grid-cols-[1.4fr_1.5fr_1fr_1fr]"
                  >
                    <span>
                      <b>{c.user?.name || c.name}</b>
                    </span>
                    <span>
                      {c.user?.email || c.email}
                      <small className="block text-slate-500">
                        {c.phone || c.user?.phone || "No phone recorded"}
                      </small>
                    </span>
                    <span>{c.vehicles?.length ?? 0} registered</span>
                    <span className="sf-status">Active profile</span>
                  </div>
                ))}
              </>
            )}
            {kind === "estimates" && !loading && estimateFilteredRows.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-4 text-xs text-slate-500">
                <span>Showing {((estimatePage - 1) * estimatePageSize) + 1}–{Math.min(estimatePage * estimatePageSize, estimateFilteredRows.length)} of {estimateFilteredRows.length}</span>
                <div className="flex items-center gap-2"><button type="button" disabled={estimatePage === 1} onClick={() => setEstimatePage((page) => Math.max(1, page - 1))} className="rounded-lg border border-slate-200 px-3 py-2 font-bold text-slate-600 disabled:cursor-not-allowed disabled:opacity-40">Previous</button><span className="min-w-20 text-center font-semibold text-slate-700">Page {estimatePage} of {estimatePageCount}</span><button type="button" disabled={estimatePage >= estimatePageCount} onClick={() => setEstimatePage((page) => Math.min(estimatePageCount, page + 1))} className="rounded-lg border border-slate-200 px-3 py-2 font-bold text-slate-600 disabled:cursor-not-allowed disabled:opacity-40">Next</button></div>
              </div>
            )}
            {!loading && (kind === "estimates" ? estimateFilteredRows.length === 0 : rows.length === 0) && (
              <div className="p-8 text-sm text-slate-500">
                No records found for this workspace.
              </div>
            )}
          </div>
        </section>
        {estimateJob && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
            <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl lg:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="sf-kicker">W / estimate preparation</div>
                  <h2 className="mt-2 text-2xl font-bold">{estimateJob.estimate ? "Revise estimate" : "Prepare estimate"}</h2>
                  <p className="mt-1 text-sm text-slate-500">{estimateJob.job_number} · {estimateJob.vehicle?.make} {estimateJob.vehicle?.model} · {estimateJob.appointment?.customer?.user?.name || "Customer"}</p>
                </div>
                <button type="button" onClick={() => setEstimateJob(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">Close</button>
              </div>
              <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">
                High and critical inspection findings are safety concerns for review. They are not repair authorization; only the customer can authorize the current estimate.
              </div>
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm"><span className="font-bold text-slate-700">Customer-requested service:</span> <span className="text-slate-600">{estimateJob.appointment?.service?.name || "Not recorded"}</span><p className="mt-1 text-xs text-slate-500">Requested-service estimate items must reference this service.</p></div>
              {estimateReport && <div className="mt-5 rounded-xl border border-amber-100 bg-amber-50 p-4"><div className="text-xs font-bold uppercase text-amber-800">Submitted inspection findings</div><div className="mt-3 grid gap-3 md:grid-cols-2">{estimateReport.findings?.map((finding: any) => <div key={finding.id} className="rounded-lg bg-white p-3 text-sm"><div className="flex justify-between gap-2"><b>{finding.component}</b><span className={`text-xs font-bold uppercase ${["high", "critical"].includes(finding.severity) ? "text-red-700" : "text-amber-700"}`}>{finding.severity}{["high", "critical"].includes(finding.severity) ? " · SAFETY CONCERN" : ""}</span></div><p className="mt-1 text-slate-600">{finding.description}</p><p className="mt-1 text-xs text-slate-500">Recommendation: {finding.recommendation}</p></div>)}</div></div>}
              {estimateError && <div className="mt-4 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">{estimateError}</div>}
              {oilChangeOverlap && <label className="mt-4 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><input type="checkbox" checked={overlapConfirmed} onChange={(event) => setOverlapConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 accent-amber-600" /><span><b>Confirm overlapping labor lines</b><span className="mt-1 block text-xs">I reviewed Engine Oil Change and Oil Filter Replacement and confirm both should remain in this estimate.</span></span></label>}
              <label className="mt-5 block text-xs font-bold text-slate-600">Estimate description<textarea value={estimateDescription} onChange={(event) => setEstimateDescription(event.target.value)} className="sf-input mt-2 min-h-20 w-full p-3 text-sm" placeholder="Summarize the proposed work" /></label>
              <div className="mt-5 space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">Catalog-backed proposed repairs</h3><div className="flex gap-3"><button type="button" onClick={() => setEstimateItems((items) => [...items, blankEstimateItem(estimateJob, "labor")])} className="text-xs font-bold text-blue-600">+ Add labor</button><button type="button" onClick={() => setEstimateItems((items) => [...items, blankEstimateItem(estimateJob, "part")])} className="text-xs font-bold text-blue-600">+ Add part</button></div></div>
                {estimateItems.map((item, index) => <div key={index} className="rounded-xl border border-slate-200 p-4"><div className="grid gap-3 md:grid-cols-[2fr_110px_130px_140px]">
                  <label className="text-xs font-bold text-slate-600">{item.item_type === "labor" ? "Catalog labor service" : "Catalog part"}<select value={item.item_type === "labor" ? item.catalog_service_id || "" : item.catalog_part_id || ""} onChange={(event) => { const selected = (item.item_type === "labor" ? catalogServices : catalogParts).find((entry: any) => entry.id === event.target.value); setEstimateItems((items) => items.map((current, itemIndex) => itemIndex === index ? { ...current, description: selected?.name || "", unit_price: Number(selected?.labor_price || selected?.unit_price || 0), catalog_service_id: item.item_type === "labor" ? event.target.value : undefined, catalog_part_id: item.item_type === "part" ? event.target.value : undefined } : current)); }} className="sf-input mt-2 w-full p-3 text-sm"><option value="">Choose an active {item.item_type === "labor" ? "service" : "part"}</option>{(item.item_type === "labor" ? catalogServices : catalogParts).map((entry: any) => <option key={entry.id} value={entry.id}>{entry.name} · ₱{Number(entry.labor_price || entry.unit_price || 0).toFixed(2)}</option>)}</select></label>
                  <span className="text-xs font-bold text-slate-600">Type<span className="sf-input mt-2 block w-full p-3 text-sm text-slate-500">{item.item_type === "labor" ? "Labor" : "Part"}</span></span>
                  <label className="text-xs font-bold text-slate-600">Quantity<input type="number" min="1" value={item.quantity} onChange={(event) => setEstimateItems((items) => items.map((current, itemIndex) => itemIndex === index ? { ...current, quantity: Number(event.target.value) } : current))} className="sf-input mt-2 w-full p-3 text-sm" /></label>
                  <label className="text-xs font-bold text-slate-600">Catalog price<input type="text" readOnly value={`₱${Number(item.unit_price || 0).toFixed(2)}`} className="sf-input mt-2 w-full bg-slate-50 p-3 text-sm text-slate-600" /></label>
                </div><div className="mt-3 grid gap-3 md:grid-cols-2"><label className="text-xs font-bold text-slate-600">Source<select value={item.source_type} onChange={(event) => setEstimateItems((items) => items.map((current, itemIndex) => itemIndex === index ? { ...current, source_type: event.target.value, source_id: event.target.value === "requested_service" ? estimateJob.appointment?.service?.id || "" : "", source_label: event.target.value === "requested_service" ? estimateJob.appointment?.service?.name || "Requested service" : "" } : current))} className="sf-input mt-2 w-full p-3 text-sm"><option value="requested_service">Customer-requested service</option><option value="inspection_finding">Initial inspection finding</option><option value="documented_requirement">Other documented requirement</option></select></label><label className="text-xs font-bold text-slate-600">Source description{item.source_type === "inspection_finding" ? <select value={item.source_id || ""} onChange={(event) => { const finding = estimateReport?.findings?.find((candidate: any) => candidate.id === event.target.value); setEstimateItems((items) => items.map((current, itemIndex) => itemIndex === index ? { ...current, source_id: event.target.value, source_label: finding ? `${finding.component}: ${finding.result}` : "" } : current)); }} className="sf-input mt-2 w-full p-3 text-sm"><option value="">Select submitted finding</option>{estimateReport?.findings?.map((finding: any) => <option key={finding.id} value={finding.id}>{finding.component} · {finding.severity}</option>)}</select> : <input value={item.source_label} onChange={(event) => setEstimateItems((items) => items.map((current, itemIndex) => itemIndex === index ? { ...current, source_label: event.target.value } : current))} className="sf-input mt-2 w-full p-3 text-sm" placeholder="Describe the documented requirement" />}</label></div></div>)}
              </div>
              <div className="mt-5 grid gap-3 rounded-xl bg-slate-50 p-4 text-sm md:grid-cols-3"><div><span className="text-slate-500">Labor</span><strong className="ml-2">₱{laborTotal.toLocaleString()}</strong></div><div><span className="text-slate-500">Parts</span><strong className="ml-2">₱{partsTotal.toLocaleString()}</strong></div><div><span className="text-slate-500">Total</span><strong className="ml-2 text-lg">₱{(laborTotal + partsTotal).toLocaleString()}</strong></div></div>
              {estimateJob.estimate?.revisions?.length > 0 && <div className="mt-4 text-xs text-slate-500">Previous decisions are preserved in estimate history. This revision requires a new customer decision.</div>}
              <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setEstimateJob(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold">Cancel</button><button type="button" disabled={estimateSaving} onClick={saveEstimate} className="sf-primary rounded-lg px-4 py-2 text-xs font-bold">{estimateSaving ? "Sending..." : estimateJob.estimate ? "Send revised estimate" : "Send estimate"}</button></div>
            </div>
          </div>
        )}
        {assignmentJob && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="assignment-title">
            <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl lg:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="sf-kicker">W / mechanic assignment</div>
                  <h2 id="assignment-title" className="mt-2 text-2xl font-bold">
                    {assignmentJob.assigned_mechanic ? "Reassign mechanic" : "Assign mechanic"}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">{assignmentJob.job_number} · {assignmentJob.vehicle?.make} {assignmentJob.vehicle?.model} · {assignmentJob.vehicle?.plate_number}</p>
                </div>
                <button type="button" onClick={() => setAssignmentJob(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">Close</button>
              </div>
              <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">
                Only customer-approved estimate items are authorized work. Inspection findings provide context and never authorize additional repairs.
              </div>
              <section className="mt-5">
                <h3 className="text-sm font-bold text-slate-900">Approved work scope</h3>
                {assignmentApprovedItems.length ? (
                  <div className="mt-2 space-y-2">
                    {assignmentApprovedItems.map((item: any) => (
                      <div key={item.id} className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm">
                        <div className="flex flex-wrap justify-between gap-2"><b>{item.description}</b><span className="font-semibold text-emerald-800">Approved · {item.item_type}</span></div>
                        <p className="mt-1 text-xs text-slate-600">Qty {item.quantity} · ₱{Number(item.quantity * item.unit_price).toLocaleString()} · Source: {item.source_label || "Documented requirement"}</p>
                      </div>
                    ))}
                  </div>
                ) : <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">No approved items in the current estimate revision. Assignment is blocked.</p>}
              </section>
              <section className="mt-5">
                <h3 className="text-sm font-bold text-slate-900">Excluded estimate items</h3>
                {assignmentExcludedItems.length ? (
                  <div className="mt-2 space-y-2">
                    {assignmentExcludedItems.map((item: any) => (
                      <div key={item.id} className="rounded-lg border border-amber-100 bg-amber-50 p-3 text-sm">
                        <div className="flex flex-wrap justify-between gap-2"><b>{item.description}</b><span className="font-semibold text-amber-800">{decisionLabel(item.decision)}</span></div>
                        <p className="mt-1 text-xs text-slate-600">Not part of the mechanic’s authorized scope.</p>
                      </div>
                    ))}
                  </div>
                ) : <p className="mt-2 text-sm text-slate-500">No pending, rejected, or deferred items.</p>}
              </section>
              <section className="mt-5">
                <h3 className="text-sm font-bold text-slate-900">Submitted inspection findings</h3>
                {assignmentJob.inspection_report?.status === "submitted" && assignmentJob.inspection_report.findings?.length ? (
                  <div className="mt-2 space-y-2">
                    {assignmentJob.inspection_report.findings.map((finding: any) => (
                      <div key={finding.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                        <div className="flex flex-wrap justify-between gap-2"><b>{finding.component}</b><span className={`text-xs font-bold uppercase ${["high", "critical"].includes(finding.severity) ? "text-red-700" : "text-slate-600"}`}>{finding.severity}</span></div>
                        <p className="mt-1 text-slate-600">{finding.description}</p>
                        <p className="mt-1 text-slate-600">{finding.result}</p>
                        <p className="mt-1 text-xs text-slate-500">Recommendation: {finding.recommendation}</p>
                      </div>
                    ))}
                  </div>
                ) : <p className="mt-2 text-sm text-slate-500">No submitted inspection report is available.</p>}
              </section>
              <div className="mt-5 grid gap-3 rounded-xl bg-slate-50 p-4 md:grid-cols-2">
                <label className="text-xs font-bold text-slate-600">Active mechanic
                  <select value={assignmentMechanicId} onChange={(event) => setAssignmentMechanicId(event.target.value)} className="sf-input mt-2 w-full p-3 text-sm">
                    <option value="">Choose an active mechanic</option>
                    {data.mechanics.map((mechanic: any) => (
                      <option key={mechanic.id} value={mechanic.id}>{mechanic.name} · {data.jobs.filter((job: any) => job.assigned_mechanic_id === mechanic.id && !["delivered", "cancelled"].includes(job.status)).length} active jobs</option>
                    ))}
                  </select>
                </label>
                <div className="self-end text-sm text-slate-600">
                  {selectedMechanic ? <><b>{selectedMechanic.name}</b><p className="mt-1">Current workload: {selectedMechanicWorkload} active {selectedMechanicWorkload === 1 ? "job" : "jobs"}</p></> : "Select an active mechanic to review their workload."}
                </div>
              </div>
              {assignmentError && <div className="mt-4 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">{assignmentError}</div>}
              <div className="mt-6 flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => setAssignmentJob(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold">Cancel</button>
                <button type="button" disabled={assignmentSaving || !assignmentMechanicId || assignmentApprovedItems.length === 0 || assignmentMechanicId === assignmentJob.assigned_mechanic_id} onClick={saveAssignment} className="sf-primary rounded-lg px-4 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50">{assignmentSaving ? "Saving..." : assignmentJob.assigned_mechanic ? "Confirm reassignment" : "Confirm assignment"}</button>
              </div>
            </div>
          </div>
        )}
        {deliveryJob && (
          <VehicleDeliveryDialog
            job={deliveryJob}
            isSaving={deliverySaving}
            error={deliveryError}
            onClose={() => { if (!deliverySaving) setDeliveryJob(null); }}
            onSubmit={saveDelivery}
          />
        )}
      </main>
    </StaffFrame>
  );
}
