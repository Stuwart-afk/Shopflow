"use client";

import VehiclePhoto from "./VehiclePhoto";
import MechanicWorkloadDialog from "./MechanicWorkloadDialog";
import CustomerHistoryDialog from "./CustomerHistoryDialog";
import { readDraft } from "@/lib/estimateDraft";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import {
  getErrorMessage,
  type Customer,
  type RepairJob,
  type StaffUser,
  type StaffWorkspace,
} from "@/lib/types";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import StaffFrame from "@/components/StaffFrame";
import VehicleDeliveryDialog from "@/components/VehicleDeliveryDialog";
import { printReleaseSlip } from "@/lib/printReleaseSlip";
import {
  allEstimateItems,
  decisionLabel,
  formatPeso,
  statusBadgeClass,
  statusLabel,
} from "@/lib/workflow";

type Kind =
  "appointments" | "jobs" | "mechanics" | "customers" | "estimates" | "quality";

type Props = {
  role: "admin" | "advisor";
  active: string;
  kind: Kind;
  title: string;
  description: string;
  embedded?: boolean;
};

import {
  closed,
  readyEstimate,
  repairLoad,
  late,
  tasks,
  returned,
  shopDate,
  assignable,
} from "@/lib/advisor";
import { useReviewClock } from "./CompletionEstimate";
const qcStages = [
  ["completed_for_quality_check", "Awaiting QC"],
  ["quality_check", "In inspection"],
  ["in_progress", "Returned"],
  ["ready_for_pickup", "Ready for pickup"],
  ["delivered", "Delivered"],
];
const jobFilters = {
  active: "All active",
  tasks: "Needs attention",
  hold: "On hold",
  late: "Overdue",
  unassigned: "Awaiting assignment",
  history: "History",
} as const;
type JobScope = keyof typeof jobFilters;
const scopes = Object.keys(jobFilters) as JobScope[];
const emptyLabels: Record<JobScope, string> = {
  active: "No active repair jobs",
  tasks: "No jobs need attention",
  hold: "No jobs on hold",
  late: "No overdue repairs",
  unassigned: "No approved jobs awaiting assignment",
  history: "No repair history yet",
};
function groupJobs(jobs: RepairJob[], search: string, now: number) {
  const groups: Record<JobScope, RepairJob[]> = {
    active: [],
    tasks: [],
    hold: [],
    late: [],
    unassigned: [],
    history: [],
  };
  const q = search.trim().toLowerCase();
  for (const j of jobs) {
    if (
      q &&
      ![
        j.job_number,
        j.vehicle?.make,
        j.vehicle?.model,
        j.vehicle?.plate_number,
        j.appointment?.customer?.user?.name,
        j.assigned_mechanic?.name,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    )
      continue;
    if (closed(j)) {
      groups.history.push(j);
      continue;
    }
    groups.active.push(j);
    if (tasks(j, now).length) groups.tasks.push(j);
    if (j.status === "on_hold") groups.hold.push(j);
    if (late(j, now)) groups.late.push(j);
    if (assignable(j)) groups.unassigned.push(j);
  }
  return groups;
}
function emptyJobMessage(
  scope: JobScope,
  stage: string,
  searching: boolean,
  hasHistory: boolean,
) {
  if (searching)
    return {
      heading: "No matching repair jobs",
      detail:
        scope !== "history" && hasHistory
          ? "Matching jobs are in History."
          : "Try another job number, plate or name, or clear the filters.",
    };
  if (stage)
    return {
      heading: "No jobs in this stage",
      detail: "Choose All active to see the other stages.",
    };
  const heading = emptyLabels[scope];
  if (scope === "active")
    return {
      heading,
      detail: hasHistory
        ? "Delivered and cancelled jobs are in History."
        : "Create a repair job from an appointment to see it here.",
    };
  if (scope === "history")
    return {
      heading,
      detail: "Delivered and cancelled jobs will appear here.",
    };
  return { heading, detail: "Check All active for other workshop jobs." };
}
const historyLanes = [
  { key: "delivered", title: "Delivered", statuses: ["delivered"] },
  { key: "cancelled", title: "Cancelled", statuses: ["cancelled"] },
];
const BOARD_LANES = [
  {
    key: "intake",
    title: "Intake & inspection",
    statuses: ["received", "inspection"],
  },
  { key: "approval", title: "Approval", statuses: ["awaiting_approval"] },
  { key: "scheduled", title: "Awaiting repair", statuses: ["scheduled"] },
  { key: "in_progress", title: "In repair", statuses: ["in_progress"] },
  { key: "on_hold", title: "On hold", statuses: ["on_hold"] },
  {
    key: "qc",
    title: "Quality check",
    statuses: ["completed_for_quality_check", "quality_check"],
  },
  { key: "ready", title: "Ready for pickup", statuses: ["ready_for_pickup"] },
] as const;

export default function OperationsPage({
  role,
  active,
  kind,
  title,
  description,
  embedded = false,
}: Props) {
  const basePath = role === "admin" ? "/admin" : "/advisor";
  const [data, setData] = useState<StaffWorkspace>({
    appointments: [],
    jobs: [],
    mechanics: [],
    customers: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [jobViewMode, setJobViewMode] = useState<"board" | "table">("board");
  const [jobSearch, setJobSearch] = useState("");
  const [scope, setScope] = useState<JobScope>("active");
  const [stage, setStage] = useState("");
  const now = useReviewClock();
  const [qcTab, selectQc] = useState("active");
  const [jobPage, setJobPage] = useState(1);
  const [jobPageSize, setJobPageSize] = useState(10);

  const [estimateSearch, setEstimateSearch] = useState("");
  const [drafts, setDrafts] = useState<string[]>([]);
  const [estimateStatus, setEstimateStatus] = useState("all");
  const [estimateStage, setEstimateStage] = useState("all");
  const [showClosedEstimates, setShowClosedEstimates] = useState(false);
  const [estimateDate, setEstimateDate] = useState("all");
  const [estimateSort, setEstimateSort] = useState("event_desc");
  const [estimatePage, setEstimatePage] = useState(1);
  const [estimatePageSize, setEstimatePageSize] = useState(10);

  const [assignmentJob, setAssignmentJob] = useState<RepairJob | null>(null);
  const [assignmentMechanicId, setAssignmentMechanicId] = useState("");
  const [assignmentError, setAssignmentError] = useState("");
  const [assignmentSaving, setAssignmentSaving] = useState(false);

  const [deliveryJob, setDeliveryJob] = useState<RepairJob | null>(null);
  const [deliverySaving, setDeliverySaving] = useState(false);
  const [deliveryError, setDeliveryError] = useState("");
  const [returnJob, setReturnJob] = useState<RepairJob | null>(null);
  const [returnReason, setReturnReason] = useState("");
  const [directorySearch, setDirectorySearch] = useState("");
  const [listSearch, setListSearch] = useState("");
  const [listFilter, setListFilter] = useState("all");
  const [listSort, setListSort] = useState("default");
  const [listPage, setListPage] = useState(1);
  const [listPageSize, setListPageSize] = useState(10);
  const [selectedMechanicModal, setSelectedMechanicModal] =
    useState<StaffUser | null>(null);
  const [selectedCustomerModal, setSelectedCustomerModal] =
    useState<Customer | null>(null);
  const [boardDetailJob, setBoardDetailJob] = useState<RepairJob | null>(null);
  const [boardLaneModal, setBoardLaneModal] = useState<{
    title: string;
    statuses: readonly string[];
  } | null>(null);
  const [boardLaneSearch, setBoardLaneSearch] = useState("");
  const [boardLanePage, setBoardLanePage] = useState(1);
  const todayKey = shopDate(new Date(now));

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (boardDetailJob) {
        setBoardDetailJob(null);
      } else if (boardLaneModal) {
        setBoardLaneModal(null);
      } else if (selectedMechanicModal) {
        setSelectedMechanicModal(null);
      } else if (selectedCustomerModal) {
        setSelectedCustomerModal(null);
      } else if (assignmentJob && !assignmentSaving) {
        setAssignmentJob(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    boardDetailJob,
    boardLaneModal,
    selectedMechanicModal,
    selectedCustomerModal,
    assignmentJob,
    assignmentSaving,
  ]);

  useEffect(() => {
    return () => {
      setBoardDetailJob(null);
      setBoardLaneModal(null);
      setAssignmentJob(null);
      setDeliveryJob(null);
      setReturnJob(null);
      setSelectedMechanicModal(null);
      setSelectedCustomerModal(null);
    };
  }, []);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError("");
      try {
        const fresh = await staffApi.staffWorkspace(kind);
        if (kind === "estimates" && role === "advisor")
          setDrafts(fresh.jobs.filter((j) => !!readDraft(j)).map((j) => j.id));
        setData(fresh);
      } catch (e: unknown) {
        if (!silent) {
          setError(getErrorMessage(e, "Unable to load live operations data."));
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [kind, role],
  );

  const live = useRealtimeSync(
    () => load(true),
    ["appointments", "repair_jobs", "estimates"],
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        const params = new URLSearchParams(window.location.search);
        const stage = params.get("stage") || "";
        if (
          kind === "jobs" &&
          BOARD_LANES.some((l) =>
            (l.statuses as readonly string[]).includes(stage),
          )
        )
          setStage(stage);
        if (kind === "quality" && params.get("queue") === "ready_for_pickup")
          selectQc("ready_for_pickup");
        void load();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [load, kind]);

  const action = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Action failed."));
    }
  };

  const saveDelivery = async (payload: {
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
    if (!deliveryJob) return;
    setDeliverySaving(true);
    setDeliveryError("");
    try {
      await staffApi.completeDelivery(deliveryJob.id, payload);
      setDeliveryJob(null);
      await load();
    } catch (e: unknown) {
      setDeliveryError(getErrorMessage(e, "Unable to record delivery."));
    } finally {
      setDeliverySaving(false);
    }
  };

  const openAssignment = (job: RepairJob, preferred?: string) => {
    setAssignmentJob(job);
    setAssignmentMechanicId(preferred || job.assigned_mechanic_id || "");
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
    } catch (e: unknown) {
      setAssignmentError(getErrorMessage(e, "Unable to assign this mechanic."));
    } finally {
      setAssignmentSaving(false);
    }
  };

  const appointmentRows = useMemo(() => {
    if (kind !== "appointments") return [];
    const q = listSearch.trim().toLowerCase();
    const filtered = (data.appointments || []).filter((a) => {
      if (listFilter !== "all" && a.status !== listFilter) return false;
      if (!q) return true;
      const text =
        `${a.customer?.user?.name || ""} ${a.vehicle?.make || ""} ${a.vehicle?.model || ""} ${a.vehicle?.plate_number || ""} ${a.service?.name || ""}`.toLowerCase();
      return text.includes(q);
    });
    return [...filtered].sort((a, b) => {
      if (listSort === "latest") {
        return new Date(b.start_at).getTime() - new Date(a.start_at).getTime();
      }
      if (listSort === "status") {
        return a.status.localeCompare(b.status);
      }
      return new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
    });
  }, [data.appointments, kind, listFilter, listSearch, listSort]);

  const mechanicRows = useMemo(() => {
    if (kind !== "mechanics") return [];
    const q = directorySearch.trim().toLowerCase();
    const countActive = (id: string) =>
      (data.jobs || []).filter(
        (j) => j.assigned_mechanic_id === id && repairLoad(j),
      ).length;
    const countInProgress = (id: string) =>
      (data.jobs || []).filter(
        (j) => j.assigned_mechanic_id === id && j.status === "in_progress",
      ).length;
    const filtered = (data.mechanics || []).filter((m) => {
      if (listFilter === "free" && countActive(m.id) > 0) return false;
      if (listFilter === "busy" && countActive(m.id) === 0) return false;
      if (listFilter === "in_progress" && countInProgress(m.id) === 0)
        return false;
      if (!q) return true;
      return `${m.name || ""} ${m.email || ""}`.toLowerCase().includes(q);
    });
    return [...filtered].sort((a, b) => {
      if (listSort === "most_active")
        return countActive(b.id) - countActive(a.id);
      if (listSort === "least_active")
        return countActive(a.id) - countActive(b.id);
      return (a.name || "").localeCompare(b.name || "");
    });
  }, [data.jobs, data.mechanics, directorySearch, kind, listFilter, listSort]);

  const customerRows = useMemo(() => {
    if (kind !== "customers") return [];
    const q = directorySearch.trim().toLowerCase();
    const jobCount = (id: string) =>
      (data.jobs || []).filter((j) => j.appointment?.customer_id === id).length;
    const filtered = (data.customers || []).filter((c) => {
      if (listFilter === "with_vehicles" && (c.vehicles?.length ?? 0) === 0)
        return false;
      if (listFilter === "with_jobs" && jobCount(c.id) === 0) return false;
      if (!q) return true;
      const vehiclesText = (c.vehicles || [])
        .map(
          (v) =>
            `${v.year || ""} ${v.make || ""} ${v.model || ""} ${v.plate_number || ""}`,
        )
        .join(" ");
      return `${c.user?.name || c.name || ""} ${c.user?.email || c.email || ""} ${c.phone || c.user?.phone || ""} ${vehiclesText}`
        .toLowerCase()
        .includes(q);
    });
    return [...filtered].sort((a, b) => {
      if (listSort === "most_jobs") return jobCount(b.id) - jobCount(a.id);
      if (listSort === "most_vehicles")
        return (b.vehicles?.length || 0) - (a.vehicles?.length || 0);
      return (a.user?.name || a.name || "").localeCompare(
        b.user?.name || b.name || "",
      );
    });
  }, [data.customers, data.jobs, directorySearch, kind, listFilter, listSort]);

  const groups = useMemo(
    () => groupJobs(kind === "jobs" ? data.jobs : [], jobSearch, now),
    [kind, data.jobs, jobSearch, now],
  );
  const searching = Boolean(jobSearch.trim());
  const hasHistory = groups.history.length > 0;
  const emptyMessage = emptyJobMessage(scope, stage, searching, hasHistory);
  const allActive = scope === "active" && !stage && !searching;
  const showHistory =
    hasHistory && scope !== "history" && (searching || allActive);
  function changeScope(key: JobScope, clear = false) {
    setScope(key);
    setStage("");
    setJobPage(1);
    if (clear) setJobSearch("");
    if (stage) {
      const url = new URL(window.location.href);
      url.searchParams.delete("stage");
      window.history.replaceState(null, "", url);
    }
  }
  const jobRows = useMemo(() => {
    if (kind === "quality") {
      const q = listSearch.trim().toLowerCase();
      const filtered = (data.jobs || []).filter((j) => {
        const eligible =
          [
            "completed_for_quality_check",
            "quality_check",
            "ready_for_pickup",
            "delivered",
          ].includes(j.status) ||
          (j.status === "in_progress" &&
            j.quality_inspections?.[0]?.outcome === "failed");
        if (!eligible) return false;
        if (qcTab === "active" ? j.status === "delivered" : j.status !== qcTab)
          return false;

        if (!q) return true;
        const text =
          `${j.job_number || ""} ${j.vehicle?.make || ""} ${j.vehicle?.model || ""} ${j.vehicle?.plate_number || ""} ${j.appointment?.customer?.user?.name || ""}`.toLowerCase();
        return text.includes(q);
      });
      return [...filtered].sort((a, b) => {
        if (listSort === "oldest") {
          return (
            new Date(a.updated_at || a.created_at || 0).getTime() -
            new Date(b.updated_at || b.created_at || 0).getTime()
          );
        }
        if (listSort === "status") return a.status.localeCompare(b.status);
        return (
          new Date(b.updated_at || b.created_at || 0).getTime() -
          new Date(a.updated_at || a.created_at || 0).getTime()
        );
      });
    }
    if (kind === "jobs")
      return stage
        ? groups[scope].filter((j) => j.status === stage)
        : groups[scope];
    return data.jobs || [];
  }, [data.jobs, kind, groups, scope, stage, qcTab, listSearch, listSort]);

  const activeRowsCount =
    kind === "appointments"
      ? appointmentRows.length
      : kind === "mechanics"
        ? mechanicRows.length
        : kind === "customers"
          ? customerRows.length
          : jobRows.length;

  const estimateFilteredRows = useMemo(() => {
    if (kind !== "estimates") return jobRows;
    const query = estimateSearch.trim().toLowerCase();
    const filtered = jobRows.filter((job) => {
      if (
        showClosedEstimates !== closed(job) ||
        (showClosedEstimates && !job.estimate)
      ) {
        return false;
      }
      if (estimateStage === "inspection" && job.status !== "inspection") {
        return false;
      }
      if (
        estimateStage === "awaiting_approval" &&
        job.status !== "awaiting_approval"
      ) {
        return false;
      }
      if (
        estimateStage === "later" &&
        ["received", "inspection", "awaiting_approval"].includes(job.status)
      ) {
        return false;
      }
      const items = allEstimateItems(job);
      const partial =
        items.some((i) => i.decision === "approved") &&
        items.some(
          (i) => i.decision === "rejected" || i.decision === "deferred",
        );
      const matchesStatus =
        estimateStatus === "all" ||
        (estimateStatus === "draft" && drafts.includes(job.id)) ||
        (estimateStatus === "ready"
          ? readyEstimate(job)
          : estimateStatus === "partial"
            ? partial && job.estimate?.status === "approved"
            : estimateStatus === "additional"
              ? job.additional_findings?.some(
                  (f) => !!f.revision_id || f.status === "under_review",
                )
              : estimateStatus === "waiting"
                ? !job.estimate && !readyEstimate(job)
                : job.estimate?.status === estimateStatus &&
                  !(estimateStatus === "approved" && partial));
      const eventDate =
        job.estimate?.updated_at ||
        job.estimate?.created_at ||
        job.updated_at ||
        job.created_at;
      const event = eventDate ? new Date(eventDate) : null;
      const eventKey = event ? shopDate(event) : "";
      const customer = job.appointment?.customer?.user?.name || "";
      const vehicle = `${job.vehicle?.make || ""} ${job.vehicle?.model || ""} ${job.vehicle?.plate_number || ""}`;
      const searchable =
        `${job.job_number || ""} ${customer} ${vehicle} ${job.estimate?.description || ""}`.toLowerCase();
      return (
        (!query || searchable.includes(query)) &&
        matchesStatus &&
        (estimateDate === "all" ||
          (estimateDate === "today"
            ? todayKey !== null && eventKey === todayKey
            : eventKey >= estimateDate))
      );
    });
    return [...filtered].sort((a, b) => {
      if (estimateSort === "total_desc" || estimateSort === "total_asc") {
        const difference =
          Number(a.estimate?.total_amount || 0) -
          Number(b.estimate?.total_amount || 0);
        return estimateSort === "total_desc" ? -difference : difference;
      }
      if (estimateSort === "job_asc") {
        return String(a.job_number || "").localeCompare(
          String(b.job_number || ""),
        );
      }
      const aDate = new Date(
        a.estimate?.updated_at ||
          a.estimate?.created_at ||
          a.updated_at ||
          a.created_at ||
          0,
      ).getTime();
      const bDate = new Date(
        b.estimate?.updated_at ||
          b.estimate?.created_at ||
          b.updated_at ||
          b.created_at ||
          0,
      ).getTime();
      return estimateSort === "event_asc" ? aDate - bDate : bDate - aDate;
    });
  }, [
    jobRows,
    kind,
    estimateSearch,
    estimateStatus,
    drafts,
    estimateStage,
    showClosedEstimates,
    estimateDate,
    estimateSort,
    todayKey,
  ]);

  const estimatePageCount = Math.max(
    1,
    Math.ceil(estimateFilteredRows.length / estimatePageSize),
  );
  const safeEstimatePage = Math.min(estimatePage, estimatePageCount);
  const visibleEstimateRows = estimateFilteredRows.slice(
    (safeEstimatePage - 1) * estimatePageSize,
    safeEstimatePage * estimatePageSize,
  );

  const listPageCount = Math.max(1, Math.ceil(activeRowsCount / listPageSize));
  const safeListPage = Math.min(listPage, listPageCount);
  const sliceList = <T,>(rows: T[]): T[] =>
    rows.slice((safeListPage - 1) * listPageSize, safeListPage * listPageSize);

  const assignmentItems = allEstimateItems(assignmentJob);
  const assignmentApprovedItems = assignmentItems.filter(
    (item) => item.decision === "approved",
  );
  const assignmentExcludedItems = assignmentItems.filter(
    (item) => item.decision !== "approved",
  );
  const selectedMechanic = (data.mechanics || []).find(
    (mechanic) => mechanic.id === assignmentMechanicId,
  );
  const selectedMechanicWorkload = assignmentMechanicId
    ? (data.jobs || []).filter(
        (job) =>
          job.assigned_mechanic_id === assignmentMechanicId && repairLoad(job),
      ).length
    : 0;

  const pageContent = (
    <>
      <main className="sf-page p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="sf-kicker">
              {role === "admin" ? "A" : "W"} / {active}
            </div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">{title}</h1>
            <p className="mt-1 text-sm text-slate-500">{description}</p>
          </div>
          <div className="flex items-center gap-2.5">
            {live && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                Live
              </span>
            )}
            <button
              onClick={() => void load()}
              disabled={loading}
              className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold"
            >
              {loading ? "Refreshing..." : "Refresh data"}
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-3.5 text-sm text-red-700">
            {error}
          </div>
        )}

        {kind === "jobs" && (
          <>
            <section
              aria-label="Repair job controls"
              className="sf-card mt-5 space-y-3 p-3 sm:p-4"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <input
                  type="search"
                  aria-label="Search repair jobs"
                  value={jobSearch}
                  onChange={(e) => {
                    setJobSearch(e.target.value);
                    setJobPage(1);
                  }}
                  placeholder="Search job #, plate, vehicle, customer, mechanic..."
                  className="sf-input min-w-0 w-full sm:max-w-xl px-3 py-2.5 text-sm"
                />
                <div
                  role="group"
                  aria-label="Display mode"
                  className="flex shrink-0 rounded-xl bg-slate-100 p-1 text-xs font-bold"
                >
                  {(["board", "table"] as const).map((mode) => (
                    <button
                      type="button"
                      key={mode}
                      aria-pressed={jobViewMode === mode}
                      onClick={() => {
                        setJobViewMode(mode);
                        setJobPage(1);
                      }}
                      className="flex-1 whitespace-nowrap rounded-lg px-3 sm:px-4 py-2.5 text-slate-600 aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-sm"
                    >
                      {mode === "board" ? "Board view" : "List view"}
                    </button>
                  ))}
                </div>
              </div>
              <div
                role="group"
                aria-label="Filter repair jobs"
                className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
              >
                {scopes.map((key) => (
                  <button
                    type="button"
                    key={key}
                    aria-label={jobFilters[key]}
                    aria-describedby={`job-count-${key}`}
                    aria-pressed={!stage && scope === key}
                    onClick={() => changeScope(key)}
                    className="group flex min-h-11 items-center justify-between gap-2 rounded-xl border border-slate-200 px-2.5 py-2 text-left text-xs font-semibold text-slate-700 transition hover:border-blue-400 aria-pressed:border-blue-600 aria-pressed:bg-blue-600 aria-pressed:text-white sm:px-3"
                  >
                    {jobFilters[key]}
                    <span
                      id={`job-count-${key}`}
                      className="min-w-5 rounded-full bg-slate-100 px-1.5 py-0.5 text-center tabular-nums group-aria-pressed:bg-white/20"
                    >
                      {loading ? "…" : groups[key].length}
                    </span>
                  </button>
                ))}
                {stage && (
                  <button
                    onClick={() => changeScope("active")}
                    className="rounded-xl bg-blue-100 px-3 py-2 text-xs font-semibold text-blue-800"
                  >
                    {statusLabel(stage)} ×
                  </button>
                )}
              </div>
            </section>
            {loading && !data.jobs.length && (
              <p role="status" className="mt-5 text-sm text-slate-600">
                Loading repair jobs…
              </p>
            )}
            {!loading && !error && !jobRows.length && (
              <section
                role="status"
                className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-blue-100 bg-blue-50 p-4 sm:p-5"
              >
                <div className="mr-auto min-w-0">
                  <h2 className="font-bold text-slate-900">
                    {emptyMessage.heading}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {emptyMessage.detail}
                  </p>
                </div>
                {searching && (
                  <button
                    className="rounded-xl bg-white px-4 py-3 text-sm font-bold text-blue-700"
                    onClick={() =>
                      changeScope(
                        scope === "history" ? "history" : "active",
                        true,
                      )
                    }
                  >
                    Clear filters
                  </button>
                )}
                {showHistory && (
                  <button
                    className="sf-primary px-4 py-3 rounded-xl text-sm font-bold"
                    onClick={() => changeScope("history")}
                  >
                    View history
                  </button>
                )}
                {!searching && !allActive && (
                  <button
                    className="sf-primary px-4 py-3 rounded-xl text-sm font-bold"
                    onClick={() => changeScope("active")}
                  >
                    View all active
                  </button>
                )}
                {allActive && !hasHistory && (
                  <Link
                    className="sf-primary px-4 py-3 rounded-xl text-sm font-bold"
                    href={basePath + "/appointments"}
                  >
                    View appointments
                  </Link>
                )}
              </section>
            )}
            {jobViewMode === "board" &&
            (jobRows.length > 0 || (!loading && !error && allActive)) ? (
              <section aria-label="Repair stages" className="mt-4 pb-2">
                <div
                  className={
                    scope === "history"
                      ? "grid grid-cols-1 gap-4 sm:grid-cols-2"
                      : "grid grid-cols-1 items-start gap-3 sm:grid-cols-2 xl:grid-cols-3 min-[1500px]:grid-cols-4"
                  }
                >
                  {(scope === "history" ? historyLanes : BOARD_LANES).map(
                    (lane) => {
                      const laneJobs = jobRows.filter((j) =>
                        (lane.statuses as readonly string[]).includes(j.status),
                      );
                      if (
                        !laneJobs.length &&
                        (stage || scope !== "active" || searching)
                      )
                        return null;
                      return (
                        <div
                          key={lane.key}
                          className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-slate-50/80 p-3"
                        >
                          <div className="mb-3 flex items-center justify-between px-1">
                            <h2 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                              {lane.title}
                            </h2>
                            <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-slate-600 shadow-2xs">
                              {laneJobs.length}
                            </span>
                          </div>
                          <div className="space-y-2.5">
                            {laneJobs.length === 0 ? (
                              <div className="rounded-xl border border-dashed border-slate-200 bg-white/60 p-3 text-center text-xs text-slate-500">
                                No jobs
                              </div>
                            ) : (
                              <>
                                {laneJobs.slice(0, 3).map((j) => (
                                  <button
                                    key={j.id}
                                    type="button"
                                    onClick={() => setBoardDetailJob(j)}
                                    className="w-full cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-white p-3 text-left shadow-xs transition hover:border-blue-400 hover:shadow-sm"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span
                                        title={j.job_number}
                                        className="truncate font-mono text-xs font-extrabold text-blue-600"
                                      >
                                        {j.job_number}
                                      </span>
                                      <span
                                        className={`${statusBadgeClass(j.status)} shrink-0`}
                                      >
                                        {statusLabel(j.status)}
                                      </span>
                                    </div>
                                    {role === "advisor" && (
                                      <div className="mt-2 text-xs font-bold text-amber-800 empty:hidden">
                                        {tasks(j, now)[0]?.title}
                                      </div>
                                    )}
                                    <div className="mt-2.5 flex items-center gap-2.5">
                                      <VehiclePhoto
                                        vehicle={j.vehicle}
                                        size={44}
                                        className="shrink-0"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <div className="truncate text-xs font-bold text-slate-900">
                                          {j.appointment?.customer?.user
                                            ?.name || "Walk-in customer"}
                                        </div>
                                        <div className="mt-0.5 truncate text-xs text-slate-500">
                                          {j.vehicle?.year
                                            ? `${j.vehicle.year} `
                                            : ""}
                                          {j.vehicle?.make} {j.vehicle?.model}
                                        </div>
                                        {j.vehicle?.plate_number && (
                                          <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                                            {j.vehicle.plate_number}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </button>
                                ))}
                                {laneJobs.length > 3 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBoardLaneSearch("");
                                      setBoardLanePage(1);
                                      setBoardLaneModal({
                                        title: lane.title,
                                        statuses: lane.statuses,
                                      });
                                    }}
                                    className="w-full rounded-xl border border-slate-200 bg-white py-2 text-xs font-bold text-blue-600 transition hover:border-blue-300 hover:bg-blue-50/50"
                                  >
                                    View all {laneJobs.length} jobs
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    },
                  )}
                </div>
              </section>
            ) : null}
          </>
        )}

        {kind === "estimates" && (
          <section className="sf-card mt-6 p-4 lg:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-900">
                  Estimate workspace
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Filter jobs by estimate status, search by plate or customer,
                  and open the split-screen catalog estimate builder.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEstimateSearch("");
                  setEstimateStage("all");
                  setShowClosedEstimates(false);
                  setEstimateStatus("all");
                  setEstimateDate("all");
                  setEstimateSort("event_desc");
                  setEstimatePage(1);
                }}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Reset filters
              </button>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(220px,1.6fr)_160px_170px_180px_110px]">
              <label className="text-xs font-bold text-slate-600">
                Search
                <input
                  value={estimateSearch}
                  onChange={(event) => {
                    setEstimateSearch(event.target.value);
                    setEstimatePage(1);
                  }}
                  className="sf-input mt-2 w-full p-2.5 text-sm font-normal"
                  placeholder="Job, customer, vehicle, estimate..."
                />
              </label>
              <label className="text-xs font-bold text-slate-600">
                Estimate status
                <select
                  value={estimateStatus}
                  onChange={(event) => {
                    setEstimateStatus(event.target.value);
                    setEstimatePage(1);
                  }}
                  className="sf-input mt-2 w-full p-2.5 text-sm font-normal"
                >
                  <option value="all">All statuses</option>
                  <option value="ready">Ready to prepare</option>
                  <option value="waiting">Awaiting inspection</option>
                  <option value="draft">Drafts in this tab</option>
                  <option value="additional">Additional quotations</option>
                  <option value="partial">Partially approved</option>
                  <option value="sent">Awaiting customer</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Job stage
                <select
                  value={estimateStage}
                  onChange={(event) => {
                    setEstimateStage(event.target.value);
                    setEstimatePage(1);
                  }}
                  className="sf-input mt-2 w-full p-2.5 text-sm font-normal"
                >
                  <option value="all">All active stages</option>
                  <option value="inspection">Inspection (editable)</option>
                  <option value="awaiting_approval">Awaiting approval</option>
                  <option value="later">Workshop / QC / Ready</option>
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Activity date
                <select
                  value={estimateDate}
                  onChange={(event) => {
                    setEstimateDate(event.target.value);
                    setEstimatePage(1);
                  }}
                  className="sf-input mt-2 w-full p-2.5 text-sm font-normal"
                >
                  <option value="all">All dates</option>
                  <option value="today">Today only</option>
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Sort by
                <select
                  value={estimateSort}
                  onChange={(event) => {
                    setEstimateSort(event.target.value);
                    setEstimatePage(1);
                  }}
                  className="sf-input mt-2 w-full p-2.5 text-sm font-normal"
                >
                  <option value="event_desc">Newest activity</option>
                  <option value="event_asc">Oldest activity</option>
                  <option value="total_desc">Highest total</option>
                  <option value="total_asc">Lowest total</option>
                  <option value="job_asc">Job number</option>
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Rows
                <select
                  value={estimatePageSize}
                  onChange={(event) => {
                    setEstimatePageSize(Number(event.target.value));
                    setEstimatePage(1);
                  }}
                  className="sf-input mt-2 w-full p-2.5 text-sm font-normal"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </label>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                {estimateFilteredRows.length} matching{" "}
                {estimateFilteredRows.length === 1 ? "record" : "records"}
              </span>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-600">
                <input
                  type="checkbox"
                  checked={showClosedEstimates}
                  onChange={(e) => {
                    setShowClosedEstimates(e.target.checked);
                    setEstimatePage(1);
                  }}
                  className="h-4 w-4 accent-blue-600"
                />
                History only
              </label>
            </div>
          </section>
        )}

        {(kind !== "jobs" ||
          (jobViewMode === "table" && jobRows.length > 0)) && (
          <section className="sf-card mt-6 overflow-x-auto">
            <div className="min-w-0">
              {kind === "appointments" && (
                <>
                  <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
                    <input
                      value={listSearch}
                      onChange={(e) => {
                        setListSearch(e.target.value);
                        setListPage(1);
                      }}
                      placeholder="Search customer, vehicle, plate, service..."
                      className="sf-input min-w-[220px] flex-1 p-2.5 text-sm"
                    />
                    <select
                      value={listFilter}
                      onChange={(e) => {
                        setListFilter(e.target.value);
                        setListPage(1);
                      }}
                      className="sf-input p-2.5 text-xs font-semibold"
                    >
                      <option value="all">All statuses</option>
                      <option value="requested">Requested</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                    <select
                      value={listSort}
                      onChange={(e) => {
                        setListSort(e.target.value);
                        setListPage(1);
                      }}
                      className="sf-input p-2.5 text-xs font-semibold"
                    >
                      <option value="default">Soonest first</option>
                      <option value="latest">Latest first</option>
                      <option value="status">Status A–Z</option>
                    </select>
                    <select
                      value={listPageSize}
                      onChange={(e) => {
                        setListPageSize(Number(e.target.value));
                        setListPage(1);
                      }}
                      className="sf-input p-2.5 text-xs font-semibold"
                    >
                      <option value={10}>10 / page</option>
                      <option value={25}>25 / page</option>
                      <option value={50}>50 / page</option>
                    </select>
                  </div>
                  <div className="sf-table-head hidden grid-cols-[150px_1.4fr_1fr_130px_190px] gap-3 p-4 md:grid">
                    <span>DATE / TIME</span>
                    <span>CUSTOMER / VEHICLE</span>
                    <span>SERVICE</span>
                    <span>STATUS</span>
                    <span>ACTIONS</span>
                  </div>
                  {sliceList(appointmentRows).map((a) => (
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
                      <span>
                        <span className={statusBadgeClass(a.status)}>
                          {statusLabel(a.status)}
                        </span>
                        {a.is_overloaded && (
                          <span className="mt-1 block text-[11px] font-semibold text-amber-700">
                            Over capacity — reschedule advised
                          </span>
                        )}
                      </span>
                      <span className="flex flex-wrap gap-2">
                        {a.status === "requested" && (
                          <button
                            onClick={() =>
                              action(() =>
                                staffApi.confirmAppointment(a.id, a.updated_at),
                              )
                            }
                            className="sf-primary rounded px-2.5 py-1.5 text-xs font-bold"
                          >
                            Confirm
                          </button>
                        )}
                        {a.status === "confirmed" &&
                          !a.repair_job &&
                          new Date(a.no_show_after || a.start_at) <=
                            new Date() && (
                            <button
                              onClick={() =>
                                action(() =>
                                  staffApi.markAppointmentNoShow(
                                    a.id,
                                    undefined,
                                    a.updated_at,
                                  ),
                                )
                              }
                              className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              No-show
                            </button>
                          )}
                        {["requested", "confirmed"].includes(a.status) &&
                          !a.repair_job && (
                            <button
                              onClick={() =>
                                action(() =>
                                  staffApi.cancelAppointment(
                                    a.id,
                                    undefined,
                                    a.updated_at,
                                  ),
                                )
                              }
                              className="rounded border border-slate-200 px-2.5 py-1.5 text-xs"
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
                  {kind === "quality" && (
                    <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
                      <input
                        value={listSearch}
                        onChange={(e) => {
                          setListSearch(e.target.value);
                          setListPage(1);
                        }}
                        placeholder="Search job #, vehicle, plate, customer..."
                        className="sf-input min-w-[220px] flex-1 p-2.5 text-sm"
                      />
                      <div className="flex flex-wrap gap-2">
                        {[["active", "All active"], ...qcStages].map(
                          ([key, label]) => {
                            const count = data.jobs.filter((j) => {
                              const eligible =
                                j.status === "in_progress"
                                  ? returned(j)
                                  : qcStages.some(([s]) => s === j.status);
                              return (
                                eligible &&
                                (key === "active"
                                  ? j.status !== "delivered"
                                  : j.status === key)
                              );
                            }).length;
                            return (
                              <button
                                key={key}
                                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold aria-pressed:bg-blue-600 aria-pressed:text-white"
                                aria-pressed={qcTab === key}
                                onClick={() => {
                                  selectQc(key);
                                  setListPage(1);
                                }}
                              >
                                {label} · {count}
                              </button>
                            );
                          },
                        )}
                      </div>
                      <select
                        value={listSort}
                        onChange={(e) => {
                          setListSort(e.target.value);
                          setListPage(1);
                        }}
                        className="sf-input p-2.5 text-xs font-semibold"
                      >
                        <option value="default">Newest updated</option>
                        <option value="oldest">Oldest updated</option>
                        <option value="status">Status A–Z</option>
                      </select>
                      <select
                        value={listPageSize}
                        onChange={(e) => {
                          setListPageSize(Number(e.target.value));
                          setListPage(1);
                        }}
                        className="sf-input p-2.5 text-xs font-semibold"
                      >
                        <option value={10}>10 / page</option>
                        <option value={25}>25 / page</option>
                        <option value={50}>50 / page</option>
                      </select>
                    </div>
                  )}
                  <div className="sf-table-head hidden grid-cols-[135px_1.4fr_1.1fr_150px_230px] gap-3 px-5 py-3.5 md:grid">
                    <span>JOB</span>
                    <span>VEHICLE / CUSTOMER</span>
                    <span>
                      {kind === "estimates"
                        ? "INSPECTION / ESTIMATE"
                        : kind === "quality"
                          ? "QUALITY RESULT"
                          : "MECHANIC"}
                    </span>
                    <span>STATUS</span>
                    <span>PRIMARY ACTION</span>
                  </div>
                  {(kind === "estimates"
                    ? visibleEstimateRows
                    : kind === "jobs"
                      ? jobRows.slice(
                          (Math.min(
                            jobPage,
                            Math.max(
                              1,
                              Math.ceil(jobRows.length / jobPageSize),
                            ),
                          ) -
                            1) *
                            jobPageSize,
                          Math.min(
                            jobPage,
                            Math.max(
                              1,
                              Math.ceil(jobRows.length / jobPageSize),
                            ),
                          ) * jobPageSize,
                        )
                      : sliceList(jobRows)
                  ).map((j) => {
                    const hasSafetyConcern =
                      j.inspection_report?.findings?.some((f) =>
                        ["high", "critical"].includes(f.severity),
                      );
                    const qc = j.quality_inspections?.[0];
                    return (
                      <div
                        key={j.id}
                        className="grid grid-cols-1 items-center gap-3 border-t border-slate-100 px-5 py-4 text-xs md:grid-cols-[135px_1.4fr_1.1fr_150px_230px]"
                      >
                        <div>
                          <Link
                            href={`${basePath}/repair-jobs/${j.id}`}
                            className="font-mono font-bold text-blue-600 hover:underline"
                          >
                            {j.job_number}
                          </Link>
                        </div>
                        <div className="flex items-center gap-3">
                          <VehiclePhoto
                            vehicle={j.vehicle}
                            size={40}
                            className="shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <b className="block truncate text-slate-900">
                              {j.vehicle?.make} {j.vehicle?.model}
                            </b>
                            <small className="block truncate text-slate-500">
                              {j.appointment?.customer?.user?.name} ·{" "}
                              <span className="font-mono">
                                {j.vehicle?.plate_number}
                              </span>
                            </small>
                          </div>
                        </div>

                        <div>
                          {kind === "estimates" ? (
                            <div className="space-y-1">
                              <div className="sf-money font-bold text-slate-900">
                                {j.estimate
                                  ? `${formatPeso(j.estimate.total_amount)} · ${statusLabel(j.estimate.status)}`
                                  : readyEstimate(j)
                                    ? "Ready to prepare"
                                    : "Awaiting inspection"}
                              </div>
                              {j.inspection_report?.status === "submitted" && (
                                <div
                                  className={`text-xs font-semibold ${
                                    hasSafetyConcern
                                      ? "text-red-700"
                                      : "text-emerald-700"
                                  }`}
                                >
                                  {hasSafetyConcern
                                    ? "Safety concerns found in inspection"
                                    : "Initial inspection submitted"}
                                </div>
                              )}
                            </div>
                          ) : kind === "quality" ? (
                            <div className="space-y-1">
                              {qc ? (
                                <div>
                                  <b>Attempt #{qc.attempt_number}</b> ·{" "}
                                  <span
                                    className={statusBadgeClass(
                                      qc.outcome || qc.status,
                                    )}
                                  >
                                    {statusLabel(qc.outcome || qc.status)}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-slate-500">
                                  Awaiting inspector start
                                </span>
                              )}
                              {qc?.checklist_items
                                ?.filter((c) => c.result === "fail")
                                .map((c) => (
                                  <div
                                    key={c.id}
                                    className="text-xs text-red-700"
                                  >
                                    {c.label}: {c.failure_reason}
                                  </div>
                                ))}
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <b className="text-slate-800">
                                {j.assigned_mechanic?.name || "Unassigned"}
                              </b>
                              <button
                                type="button"
                                onClick={() => openAssignment(j)}
                                disabled={
                                  ![
                                    "scheduled",
                                    "awaiting_approval",
                                    "in_progress",
                                    "on_hold",
                                  ].includes(j.status) ||
                                  allEstimateItems(j).some(
                                    (i) =>
                                      !i.decision || i.decision === "pending",
                                  ) ||
                                  !allEstimateItems(j).some(
                                    (item) => item.decision === "approved",
                                  )
                                }
                                className="block font-bold text-blue-600 disabled:cursor-not-allowed disabled:text-slate-400"
                              >
                                {j.assigned_mechanic
                                  ? "Review scope / reassign"
                                  : "Assign mechanic"}
                              </button>
                            </div>
                          )}
                        </div>

                        <div>
                          <span className={statusBadgeClass(j.status)}>
                            {kind === "quality" &&
                            j.status === "in_progress" &&
                            qc?.outcome === "failed"
                              ? "Corrections in progress"
                              : j.status === "awaiting_approval" &&
                                  j.estimate?.status === "approved"
                                ? "Awaiting assignment"
                                : statusLabel(j.status)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {kind === "estimates" &&
                            (readyEstimate(j) ? (
                              <Link
                                href={`${basePath}/repair-jobs/${j.id}/estimate`}
                                className="sf-primary rounded-lg px-3 py-1.5 text-xs font-bold"
                              >
                                {drafts.includes(j.id)
                                  ? "Resume draft →"
                                  : "Prepare estimate →"}
                              </Link>
                            ) : j.estimate ? (
                              <Link
                                href={`${basePath}/repair-jobs/${j.id}/estimate`}
                                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-blue-400"
                              >
                                View estimate →
                              </Link>
                            ) : null)}
                          {role === "admin" &&
                            kind === "quality" &&
                            j.status === "completed_for_quality_check" && (
                              <button
                                type="button"
                                onClick={() => setReturnJob(j)}
                                className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800"
                              >
                                Return to work
                              </button>
                            )}
                          {kind === "quality" &&
                            j.status === "ready_for_pickup" &&
                            qc?.outcome === "passed" && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeliveryJob(j);
                                  setDeliveryError("");
                                }}
                                className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                              >
                                Record delivery →
                              </button>
                            )}
                          {j.status === "delivered" && (
                            <button
                              type="button"
                              onClick={() => printReleaseSlip(j)}
                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                            >
                              View / Print receipt
                            </button>
                          )}
                          <Link
                            href={`${basePath}/repair-jobs/${j.id}`}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-blue-400"
                          >
                            Open hub →
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}

              {kind === "jobs" &&
                jobViewMode === "table" &&
                !loading &&
                jobRows.length > 0 &&
                (() => {
                  const jobPageCount = Math.max(
                    1,
                    Math.ceil(jobRows.length / jobPageSize),
                  );
                  const safeJobPage = Math.min(jobPage, jobPageCount);
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs text-slate-500">
                      <span>
                        Showing {(safeJobPage - 1) * jobPageSize + 1}–
                        {Math.min(safeJobPage * jobPageSize, jobRows.length)} of{" "}
                        {jobRows.length}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="Repair jobs per page"
                          value={jobPageSize}
                          onChange={(event) => {
                            setJobPageSize(Number(event.target.value));
                            setJobPage(1);
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-600"
                        >
                          <option value={10}>10 / page</option>
                          <option value={25}>25 / page</option>
                          <option value={50}>50 / page</option>
                          <option value={100}>100 / page</option>
                        </select>
                        <button
                          type="button"
                          disabled={safeJobPage === 1}
                          onClick={() =>
                            setJobPage((page) => Math.max(1, page - 1))
                          }
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-600 disabled:opacity-40"
                        >
                          Previous
                        </button>
                        <span className="min-w-20 text-center font-semibold text-slate-700">
                          Page {safeJobPage} of {jobPageCount}
                        </span>
                        <button
                          type="button"
                          disabled={safeJobPage >= jobPageCount}
                          onClick={() =>
                            setJobPage((page) =>
                              Math.min(jobPageCount, page + 1),
                            )
                          }
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-600 disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  );
                })()}

              {kind === "mechanics" && (
                <>
                  <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
                    <input
                      value={directorySearch}
                      onChange={(e) => {
                        setDirectorySearch(e.target.value);
                        setListPage(1);
                      }}
                      placeholder="Search mechanic by name or email..."
                      className="sf-input min-w-[220px] flex-1 p-2.5 text-sm"
                    />
                    <select
                      value={listFilter}
                      onChange={(e) => {
                        setListFilter(e.target.value);
                        setListPage(1);
                      }}
                      className="sf-input p-2.5 text-xs font-semibold"
                    >
                      <option value="all">All mechanics</option>
                      <option value="free">Available (0 active)</option>
                      <option value="busy">Has active jobs</option>
                      <option value="in_progress">In progress now</option>
                    </select>
                    <select
                      value={listSort}
                      onChange={(e) => {
                        setListSort(e.target.value);
                        setListPage(1);
                      }}
                      className="sf-input p-2.5 text-xs font-semibold"
                    >
                      <option value="default">Name A–Z</option>
                      <option value="most_active">Most active jobs</option>
                      <option value="least_active">Least active jobs</option>
                    </select>
                    <select
                      value={listPageSize}
                      onChange={(e) => {
                        setListPageSize(Number(e.target.value));
                        setListPage(1);
                      }}
                      className="sf-input p-2.5 text-xs font-semibold"
                    >
                      <option value={10}>10 / page</option>
                      <option value={25}>25 / page</option>
                      <option value={50}>50 / page</option>
                    </select>
                  </div>
                  <div className="sf-table-head hidden grid-cols-[1.3fr_1.3fr_1.4fr_auto] gap-3 px-5 py-3.5 md:grid">
                    <span>MECHANIC</span>
                    <span>CONTACT</span>
                    <span>WORKLOAD</span>
                    <span>DETAILS</span>
                  </div>
                  {sliceList(mechanicRows).map((m) => {
                    const mechJobs = (data.jobs || []).filter(
                      (j) => j.assigned_mechanic_id === m.id,
                    );
                    const activeCount = mechJobs.filter(repairLoad).length;
                    const inProgressCount = mechJobs.filter(
                      (j) => j.status === "in_progress",
                    ).length;
                    const completedCount = mechJobs.filter(
                      (j) => j.status === "delivered",
                    ).length;
                    return (
                      <div
                        key={m.id}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelectedMechanicModal(m);
                          }
                        }}
                        onClick={() => setSelectedMechanicModal(m)}
                        className="grid cursor-pointer grid-cols-1 items-center gap-3 border-t border-slate-100 px-5 py-4 text-xs transition hover:bg-slate-50/80 md:grid-cols-[1.3fr_1.3fr_1.4fr_auto]"
                      >
                        <span>
                          <b>{m.name}</b>
                          <small className="block text-slate-500">
                            Mechanic account
                          </small>
                        </span>
                        <span className="text-slate-600">{m.email}</span>
                        <span className="flex flex-wrap gap-1.5">
                          <span className="sf-status">
                            {activeCount} assigned
                          </span>
                          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-semibold text-blue-700">
                            {inProgressCount} in progress
                          </span>
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                            {completedCount} delivered
                          </span>
                          {[
                            "scheduled",
                            "on_hold",
                            "quality_check",
                            "ready_for_pickup",
                          ].map((status) => (
                            <span
                              className="rounded-lg bg-slate-100 p-1"
                              key={status}
                            >
                              {
                                mechJobs.filter(
                                  (j) =>
                                    j.status === status ||
                                    (status === "quality_check" &&
                                      j.status ===
                                        "completed_for_quality_check"),
                                ).length
                              }{" "}
                              {status === "quality_check"
                                ? "QC"
                                : statusLabel(status)}
                            </span>
                          ))}
                        </span>
                        <span className="font-bold text-blue-600">
                          Review workload →
                        </span>
                      </div>
                    );
                  })}
                </>
              )}

              {kind === "customers" && (
                <>
                  <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
                    <input
                      value={directorySearch}
                      onChange={(e) => {
                        setDirectorySearch(e.target.value);
                        setListPage(1);
                      }}
                      placeholder="Search customer by name, email, phone, or plate #..."
                      className="sf-input min-w-[220px] flex-1 p-2.5 text-sm"
                    />
                    <select
                      value={listFilter}
                      onChange={(e) => {
                        setListFilter(e.target.value);
                        setListPage(1);
                      }}
                      className="sf-input p-2.5 text-xs font-semibold"
                    >
                      <option value="all">All customers</option>
                      <option value="with_vehicles">Has vehicles</option>
                      <option value="with_jobs">Has repair history</option>
                    </select>
                    <select
                      value={listSort}
                      onChange={(e) => {
                        setListSort(e.target.value);
                        setListPage(1);
                      }}
                      className="sf-input p-2.5 text-xs font-semibold"
                    >
                      <option value="default">Name A–Z</option>
                      <option value="most_jobs">Most repair jobs</option>
                      <option value="most_vehicles">Most vehicles</option>
                    </select>
                    <select
                      value={listPageSize}
                      onChange={(e) => {
                        setListPageSize(Number(e.target.value));
                        setListPage(1);
                      }}
                      className="sf-input p-2.5 text-xs font-semibold"
                    >
                      <option value={10}>10 / page</option>
                      <option value={25}>25 / page</option>
                      <option value={50}>50 / page</option>
                    </select>
                  </div>
                  <div className="sf-table-head hidden grid-cols-[1.2fr_1.3fr_1.3fr_1fr_auto] gap-3 px-5 py-3.5 md:grid">
                    <span>CUSTOMER</span>
                    <span>CONTACT</span>
                    <span>VEHICLES</span>
                    <span>REPAIR HISTORY</span>
                    <span>PROFILE</span>
                  </div>
                  {sliceList(customerRows).map((c) => {
                    const customerJobs = (data.jobs || []).filter(
                      (j) => j.appointment?.customer_id === c.id,
                    );
                    return (
                      <div
                        key={c.id}
                        onClick={() => setSelectedCustomerModal(c)}
                        className="grid cursor-pointer grid-cols-1 items-center gap-3 border-t border-slate-100 px-5 py-4 text-xs transition hover:bg-slate-50/80 md:grid-cols-[1.2fr_1.3fr_1.3fr_1fr_auto]"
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
                        <span className="text-slate-600">
                          {c.vehicles?.length ? (
                            <>
                              <b>{c.vehicles.length}</b>{" "}
                              <span className="text-slate-500">
                                (
                                {c.vehicles
                                  .map((v) => v.plate_number)
                                  .filter(Boolean)
                                  .join(", ") || "No plate"}
                                )
                              </span>
                            </>
                          ) : (
                            "0 registered"
                          )}
                        </span>
                        <span>
                          <span className="sf-status">
                            {customerJobs.length}{" "}
                            {customerJobs.length === 1 ? "job" : "jobs"}
                          </span>
                        </span>
                        <span className="font-bold text-blue-600">
                          View history →
                        </span>
                      </div>
                    );
                  })}
                </>
              )}

              {["appointments", "quality", "mechanics", "customers"].includes(
                kind,
              ) &&
                !loading &&
                activeRowsCount > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs text-slate-500">
                    <span>
                      Showing {(safeListPage - 1) * listPageSize + 1}–
                      {Math.min(safeListPage * listPageSize, activeRowsCount)}{" "}
                      of {activeRowsCount}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={safeListPage === 1}
                        onClick={() =>
                          setListPage((p) =>
                            Math.max(1, Math.min(p, listPageCount) - 1),
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-600 disabled:opacity-40"
                      >
                        Previous
                      </button>
                      <span className="min-w-20 text-center font-semibold text-slate-700">
                        Page {safeListPage} of {listPageCount}
                      </span>
                      <button
                        type="button"
                        disabled={safeListPage >= listPageCount}
                        onClick={() =>
                          setListPage((p) =>
                            Math.min(
                              listPageCount,
                              Math.min(p, listPageCount) + 1,
                            ),
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-600 disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}

              {kind === "estimates" &&
                !loading &&
                estimateFilteredRows.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs text-slate-500">
                    <span>
                      Showing {(safeEstimatePage - 1) * estimatePageSize + 1}–
                      {Math.min(
                        safeEstimatePage * estimatePageSize,
                        estimateFilteredRows.length,
                      )}{" "}
                      of {estimateFilteredRows.length}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={safeEstimatePage === 1}
                        onClick={() =>
                          setEstimatePage((page) =>
                            Math.max(1, Math.min(page, estimatePageCount) - 1),
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-600 disabled:opacity-40"
                      >
                        Previous
                      </button>
                      <span className="min-w-20 text-center font-semibold text-slate-700">
                        Page {safeEstimatePage} of {estimatePageCount}
                      </span>
                      <button
                        type="button"
                        disabled={safeEstimatePage >= estimatePageCount}
                        onClick={() =>
                          setEstimatePage((page) =>
                            Math.min(
                              estimatePageCount,
                              Math.min(page, estimatePageCount) + 1,
                            ),
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-600 disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}

              {!loading &&
                (kind === "estimates"
                  ? estimateFilteredRows.length === 0
                  : activeRowsCount === 0) && (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No records found for this workspace.
                  </div>
                )}
            </div>
          </section>
        )}

        {assignmentJob && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="assignment-title"
            onClick={() => {
              if (!assignmentSaving) setAssignmentJob(null);
            }}
          >
            <div
              className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl lg:p-7"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="sf-kicker">Mechanic assignment</div>
                  <h2 id="assignment-title" className="mt-2 text-2xl font-bold">
                    {assignmentJob.assigned_mechanic
                      ? "Reassign mechanic"
                      : "Assign mechanic"}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {assignmentJob.job_number} · {assignmentJob.vehicle?.make}{" "}
                    {assignmentJob.vehicle?.model} ·{" "}
                    {assignmentJob.vehicle?.plate_number}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAssignmentJob(null)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold"
                >
                  Close
                </button>
              </div>
              <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">
                Only customer-approved estimate items are authorized work.
                Inspection findings provide context and never authorize
                additional repairs.
              </div>
              <section className="mt-5">
                <h3 className="text-sm font-bold text-slate-900">
                  Approved work scope
                </h3>
                {assignmentApprovedItems.length ? (
                  <div className="mt-2 space-y-2">
                    {assignmentApprovedItems.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm"
                      >
                        <div className="flex flex-wrap justify-between gap-2">
                          <b>{item.description}</b>
                          <span className="font-semibold text-emerald-800">
                            Approved · {item.item_type}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          Qty {item.quantity} ·{" "}
                          {formatPeso(
                            Number(item.quantity || 0) *
                              Number(item.unit_price || 0),
                          )}{" "}
                          · Source:{" "}
                          {item.source_label || "Documented requirement"}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                    No approved items in the current estimate revision.
                    Assignment is blocked.
                  </p>
                )}
              </section>
              {assignmentExcludedItems.length > 0 && (
                <section className="mt-5">
                  <h3 className="text-sm font-bold text-slate-900">
                    Excluded estimate items
                  </h3>
                  <div className="mt-2 space-y-2">
                    {assignmentExcludedItems.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-amber-100 bg-amber-50 p-3 text-sm"
                      >
                        <div className="flex flex-wrap justify-between gap-2">
                          <b>{item.description}</b>
                          <span className="font-semibold text-amber-800">
                            {decisionLabel(item.decision)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              <div className="mt-5 grid gap-3 rounded-xl bg-slate-50 p-4 md:grid-cols-2">
                <label className="text-xs font-bold text-slate-600">
                  Active mechanic
                  <select
                    value={assignmentMechanicId}
                    onChange={(event) =>
                      setAssignmentMechanicId(event.target.value)
                    }
                    className="sf-input mt-2 w-full p-3 text-sm font-normal"
                  >
                    <option value="">Choose an active mechanic</option>
                    {(data.mechanics || []).map((mechanic) => (
                      <option key={mechanic.id} value={mechanic.id}>
                        {mechanic.name} ·{" "}
                        {
                          (data.jobs || []).filter(
                            (job) =>
                              job.assigned_mechanic_id === mechanic.id &&
                              repairLoad(job),
                          ).length
                        }{" "}
                        active jobs
                      </option>
                    ))}
                  </select>
                </label>
                <div className="self-end text-sm text-slate-600">
                  {selectedMechanic ? (
                    <>
                      <b>{selectedMechanic.name}</b>
                      <p className="mt-1">
                        Current workload: {selectedMechanicWorkload} active{" "}
                        {selectedMechanicWorkload === 1 ? "job" : "jobs"}
                      </p>
                    </>
                  ) : (
                    "Select an active mechanic to review their workload."
                  )}
                </div>
              </div>
              {assignmentError && (
                <div className="mt-4 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
                  {assignmentError}
                </div>
              )}
              <div className="mt-6 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAssignmentJob(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    assignmentSaving ||
                    !assignmentMechanicId ||
                    assignmentApprovedItems.length === 0 ||
                    assignmentItems.some(
                      (i) => !i.decision || i.decision === "pending",
                    ) ||
                    (assignmentJob.status !== "awaiting_approval" &&
                      assignmentMechanicId ===
                        assignmentJob.assigned_mechanic_id)
                  }
                  onClick={saveAssignment}
                  className="sf-primary rounded-lg px-4 py-2 text-xs font-bold disabled:opacity-50"
                >
                  {assignmentSaving
                    ? "Saving..."
                    : assignmentJob.assigned_mechanic
                      ? "Confirm reassignment"
                      : "Confirm assignment"}
                </button>
              </div>
            </div>
          </div>
        )}

        {deliveryJob && (
          <VehicleDeliveryDialog
            job={deliveryJob}
            isSaving={deliverySaving}
            error={deliveryError}
            onClose={() => {
              if (!deliverySaving) setDeliveryJob(null);
            }}
            onSubmit={saveDelivery}
          />
        )}

        {boardLaneModal &&
          (() => {
            const laneModalPageSize = 10;
            const q = boardLaneSearch.trim().toLowerCase();
            const allLaneJobs = jobRows.filter((j) =>
              boardLaneModal.statuses.includes(j.status),
            );
            const filteredLaneJobs = q
              ? allLaneJobs.filter((j) =>
                  `${j.job_number || ""} ${j.vehicle?.make || ""} ${j.vehicle?.model || ""} ${j.vehicle?.plate_number || ""} ${j.appointment?.customer?.user?.name || ""}`
                    .toLowerCase()
                    .includes(q),
                )
              : allLaneJobs;
            const lanePageCount = Math.max(
              1,
              Math.ceil(filteredLaneJobs.length / laneModalPageSize),
            );
            const safeLanePage = Math.min(boardLanePage, lanePageCount);
            const visibleLaneJobs = filteredLaneJobs.slice(
              (safeLanePage - 1) * laneModalPageSize,
              safeLanePage * laneModalPageSize,
            );
            return (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
                role="dialog"
                aria-modal="true"
                onClick={() => setBoardLaneModal(null)}
              >
                <div
                  className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl"
                  onClick={(event) => event.stopPropagation()}
                >
                  <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                    <div className="flex items-center gap-2.5">
                      <h2 className="text-base font-bold text-slate-900">
                        {boardLaneModal.title}
                      </h2>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                        {filteredLaneJobs.length}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label="Close lane jobs dialog"
                      onClick={() => setBoardLaneModal(null)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                    >
                      Close
                    </button>
                  </div>
                  <div className="border-b border-slate-100 px-5 py-3">
                    <input
                      value={boardLaneSearch}
                      onChange={(event) => {
                        setBoardLaneSearch(event.target.value);
                        setBoardLanePage(1);
                      }}
                      placeholder="Filter lane by job #, customer, vehicle, or plate..."
                      className="sf-input w-full px-3.5 py-2 text-xs"
                    />
                  </div>
                  <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
                    {visibleLaneJobs.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No jobs in this lane match &ldquo;{boardLaneSearch}
                        &rdquo;.
                      </div>
                    ) : (
                      visibleLaneJobs.map((j) => (
                        <button
                          key={j.id}
                          type="button"
                          onClick={() => setBoardDetailJob(j)}
                          className="flex w-full cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition hover:border-blue-400 hover:bg-blue-50/30"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <VehiclePhoto
                              vehicle={j.vehicle}
                              size={44}
                              className="shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-extrabold text-blue-600">
                                  {j.job_number}
                                </span>
                                <span className={statusBadgeClass(j.status)}>
                                  {statusLabel(j.status)}
                                </span>
                              </div>
                              <div className="mt-1 truncate text-sm font-bold text-slate-900">
                                {j.appointment?.customer?.user?.name ||
                                  "Walk-in customer"}
                              </div>
                              <div className="mt-0.5 truncate text-xs text-slate-500">
                                {j.vehicle?.year ? `${j.vehicle.year} ` : ""}
                                {j.vehicle?.make} {j.vehicle?.model}
                                {j.vehicle?.plate_number
                                  ? ` · ${j.vehicle.plate_number}`
                                  : ""}
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 text-xs font-bold text-blue-600">
                            Details →
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                  {filteredLaneJobs.length > laneModalPageSize && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs text-slate-500">
                      <span>
                        Showing {(safeLanePage - 1) * laneModalPageSize + 1}–
                        {Math.min(
                          safeLanePage * laneModalPageSize,
                          filteredLaneJobs.length,
                        )}{" "}
                        of {filteredLaneJobs.length}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={safeLanePage === 1}
                          onClick={() =>
                            setBoardLanePage((p) => Math.max(1, p - 1))
                          }
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1 font-bold text-slate-600 disabled:opacity-40"
                        >
                          Previous
                        </button>
                        <span className="font-semibold text-slate-700">
                          Page {safeLanePage} of {lanePageCount}
                        </span>
                        <button
                          type="button"
                          disabled={safeLanePage >= lanePageCount}
                          onClick={() =>
                            setBoardLanePage((p) =>
                              Math.min(lanePageCount, p + 1),
                            )
                          }
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1 font-bold text-slate-600 disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

        {selectedMechanicModal && (
          <MechanicWorkloadDialog
            mechanic={selectedMechanicModal}
            jobs={data.jobs || []}
            basePath={basePath}
            onClose={() => setSelectedMechanicModal(null)}
            openAssignment={openAssignment}
          />
        )}

        {selectedCustomerModal && (
          <CustomerHistoryDialog
            customer={selectedCustomerModal}
            jobs={data.jobs || []}
            basePath={basePath}
            onClose={() => setSelectedCustomerModal(null)}
          />
        )}

        {boardDetailJob &&
          (() => {
            const activeJob =
              (data.jobs || []).find((j) => j.id === boardDetailJob.id) ||
              boardDetailJob;
            return (
              <div
                className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4"
                role="dialog"
                aria-modal="true"
                onClick={() => setBoardDetailJob(null)}
              >
                <div
                  className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-blue-600">
                          {activeJob.job_number}
                        </span>
                        <span className={statusBadgeClass(activeJob.status)}>
                          {statusLabel(activeJob.status)}
                        </span>
                      </div>
                      <h2 className="mt-2 text-lg font-bold text-slate-900">
                        {activeJob.appointment?.customer?.user?.name ||
                          "Walk-in customer"}
                      </h2>
                      <p className="mt-0.5 text-sm text-slate-500">
                        {activeJob.vehicle?.year
                          ? `${activeJob.vehicle.year} `
                          : ""}
                        {activeJob.vehicle?.make} {activeJob.vehicle?.model}
                        {activeJob.vehicle?.plate_number
                          ? ` · ${activeJob.vehicle.plate_number}`
                          : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBoardDetailJob(null)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                    >
                      Close
                    </button>
                  </div>

                  <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-600">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-500">
                        Assigned mechanic
                      </span>
                      <span className="font-bold text-slate-900">
                        {activeJob.assigned_mechanic?.name || "Unassigned"}
                      </span>
                    </div>
                    {activeJob.estimate && (
                      <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5">
                        <span className="font-semibold text-slate-500">
                          Estimate
                        </span>
                        <span className="sf-money font-bold text-slate-900">
                          {formatPeso(activeJob.estimate.total_amount)} (
                          {statusLabel(activeJob.estimate.status)})
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`${basePath}/repair-jobs/${activeJob.id}`}
                      onClick={() => {
                        setBoardDetailJob(null);
                        setBoardLaneModal(null);
                      }}
                      className="sf-primary rounded-lg px-4 py-2 text-xs font-bold"
                    >
                      Open hub →
                    </Link>
                    {activeJob.status === "delivered" && (
                      <button
                        type="button"
                        onClick={() => printReleaseSlip(activeJob)}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                      >
                        View / Print receipt
                      </button>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      {activeJob.status === "received" &&
                        !activeJob.checked_in_at && (
                          <button
                            type="button"
                            onClick={() => {
                              void action(() =>
                                staffApi.checkInRepairJob(activeJob.id),
                              );
                              setBoardDetailJob(null);
                            }}
                            className="rounded-lg bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100"
                          >
                            Check in
                          </button>
                        )}
                      {readyEstimate(activeJob) && (
                        <Link
                          href={`${basePath}/repair-jobs/${activeJob.id}/estimate`}
                          onClick={() => {
                            setBoardDetailJob(null);
                            setBoardLaneModal(null);
                          }}
                          className="rounded-lg bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100"
                        >
                          Estimate →
                        </Link>
                      )}
                      {activeJob.status === "awaiting_approval" &&
                        !allEstimateItems(activeJob).some(
                          (i) => !i.decision || i.decision === "pending",
                        ) &&
                        allEstimateItems(activeJob).some(
                          (item) => item.decision === "approved",
                        ) && (
                          <button
                            type="button"
                            onClick={() => {
                              setBoardDetailJob(null);
                              openAssignment(activeJob);
                            }}
                            className="rounded-lg bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                          >
                            Assign mechanic
                          </button>
                        )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
      </main>
      {returnJob && (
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
              Return {returnJob.job_number} to mechanic?
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              This job will move back to In Progress so the mechanic can update
              the repair before quality inspection.
            </p>
            <label className="mt-4 block text-xs font-bold text-slate-600">
              Reason / instructions for mechanic
              <textarea
                autoFocus
                rows={3}
                value={returnReason}
                onChange={(event) => setReturnReason(event.target.value)}
                placeholder="Explain what needs to be re-checked or corrected..."
                className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setReturnJob(null);
                  setReturnReason("");
                }}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = returnJob;
                  const reasonText = returnReason.trim();
                  setReturnJob(null);
                  setReturnReason("");
                  if (target) {
                    void action(() =>
                      staffApi.updateRepairJobStatus(
                        target.id,
                        "in_progress",
                        reasonText || undefined,
                      ),
                    );
                  }
                }}
                className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700"
              >
                Return to work
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  if (embedded) return pageContent;
  return (
    <StaffFrame role={role} active={active}>
      {pageContent}
    </StaffFrame>
  );
}
