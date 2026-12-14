import type { EstimateItem, EstimateRevision, RepairJob } from "@/lib/types";

export const STATUS_LABELS: Record<string, string> = {
  requested: "Requested",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  no_show: "No-show",
  expired: "Expired",
  received: "Received",
  inspection: "Inspection",
  awaiting_approval: "Awaiting approval",
  scheduled: "Scheduled",
  in_progress: "In progress",
  completed_for_quality_check: "QC pending",
  quality_check: "Final inspection",
  ready_for_pickup: "Ready for pickup",
  delivered: "Delivered",
  on_hold: "On hold",
  sent: "Sent",
  approved: "Approved",
  rejected: "Rejected",
  deferred: "Deferred",
  draft: "Draft",
  submitted: "Submitted",
  passed: "Passed",
  failed: "Failed",
};

export const WORKFLOW_STAGES = [
  { key: "received", label: "Received", short: "Received" },
  { key: "inspection", label: "Initial inspection", short: "Inspection" },
  { key: "awaiting_approval", label: "Customer approval", short: "Approval" },
  { key: "scheduled", label: "Scheduled", short: "Scheduled" },
  { key: "in_progress", label: "In progress", short: "Repair" },
  { key: "completed_for_quality_check", label: "QC queued", short: "QC Queue" },
  { key: "quality_check", label: "Final inspection", short: "Final QC" },
  { key: "ready_for_pickup", label: "Ready for pickup", short: "Ready" },
  { key: "delivered", label: "Delivered", short: "Delivered" },
] as const;

export function statusLabel(status?: string | null): string {
  if (!status) return "Unknown";
  return STATUS_LABELS[status] || status.replaceAll("_", " ");
}

export function statusBadgeClass(status?: string | null): string {
  switch (status) {
    case "confirmed":
    case "approved":
    case "passed":
    case "ready_for_pickup":
    case "delivered":
    case "submitted":
      return "sf-status sf-status-success";
    case "requested":
    case "awaiting_approval":
    case "completed_for_quality_check":
    case "on_hold":
    case "sent":
      return "sf-status sf-status-warning";
    case "cancelled":
    case "expired":
    case "no_show":
    case "rejected":
    case "failed":
    case "critical":
    case "high":
      return "sf-status sf-status-danger";
    case "deferred":
    case "draft":
      return "sf-status sf-status-neutral";
    default:
      return "sf-status";
  }
}

export function formatPeso(value: unknown): string {
  const numeric = Number(value || 0);
  return `₱${numeric.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function currentEstimateRevision(
  job?: Pick<RepairJob, "estimate"> | null,
): EstimateRevision | null {
  const revisions = job?.estimate?.revisions || [];
  return revisions.length ? revisions[revisions.length - 1] : null;
}

export function currentEstimateItems(
  job?: Pick<RepairJob, "estimate"> | null,
): EstimateItem[] {
  const revision = currentEstimateRevision(job);
  if (revision?.items) return revision.items;
  return job?.estimate?.items || [];
}

export function allEstimateItems(
  job?: Pick<RepairJob, "estimate"> | null,
): EstimateItem[] {
  const revisions = job?.estimate?.revisions || [];
  if (revisions.length) {
    return revisions.flatMap((rev) => rev.items || []);
  }
  return job?.estimate?.items || [];
}

export function scheduleBlockReason(
  job?: Pick<RepairJob, "assigned_mechanic_id" | "estimate"> | null,
): string | null {
  const items = allEstimateItems(job);
  if (!job?.assigned_mechanic_id) {
    return "Assign an active mechanic before scheduling.";
  }
  if (!items.length || !items.some((item) => item.decision === "approved")) {
    return "At least one item in the current estimate must be customer-approved.";
  }
  if (items.some((item) => !item.decision || item.decision === "pending")) {
    return "Resolve all pending estimate decisions before scheduling.";
  }
  return null;
}

export function decisionLabel(decision?: string): string {
  if (decision === "approved") return "Approved";
  if (decision === "rejected") return "Rejected · not authorized";
  if (decision === "deferred") return "Deferred · not authorized";
  return "Pending · not authorized";
}

export function stageIndex(status?: string | null): number {
  const index = WORKFLOW_STAGES.findIndex((stage) => stage.key === status);
  return index;
}
