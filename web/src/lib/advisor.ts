import type { RepairJob, Appointment } from "./types";
import { allEstimateItems } from "./workflow";

const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Manila" });
export const shopDate = (value: Date | string = new Date()) =>
  day.format(new Date(value));
export const closed = (j: RepairJob) =>
  ["delivered", "cancelled"].includes(j.status);
export const repairLoad = (j: RepairJob) =>
  ["scheduled", "in_progress", "on_hold"].includes(j.status);
export const readyEstimate = (j: RepairJob) =>
  j.status === "inspection" &&
  j.inspection_report?.status === "submitted" &&
  !j.estimate;
export const needsArrival = (a: Appointment) =>
  a.status === "confirmed" && !a.repair_job;
export const returned = (j: RepairJob) =>
  j.status === "in_progress" &&
  j.quality_inspections?.[0]?.outcome === "failed";
export const late = (j: RepairJob, now: number) =>
  repairLoad(j) &&
  !!j.estimated_completion_at &&
  Date.parse(j.estimated_completion_at) < now;
export const pendingFindings = (j: RepairJob) =>
  ["in_progress", "on_hold"].includes(j.status)
    ? (j.additional_findings ?? []).filter((f) =>
        ["pending_review", "under_review", "clearance_required"].includes(
          f.status,
        ),
      )
    : [];
export const pendingTime = (j: RepairJob) =>
  repairLoad(j) && j.completion_proposal?.state === "pending";
export function assignable(j: RepairJob) {
  const items = allEstimateItems(j);
  return (
    j.status === "awaiting_approval" &&
    !!j.checked_in_at &&
    !j.assigned_mechanic_id &&
    items.some((i) => i.decision === "approved") &&
    !items.some((i) => !i.decision || i.decision === "pending")
  );
}
export function age(at?: string, now = Date.now()) {
  if (!at || !Number.isFinite(Date.parse(at))) return "";
  const minutes = Math.max(0, Math.floor((now - Date.parse(at)) / 60000));
  return minutes < 1
    ? "Just now"
    : minutes < 60
      ? minutes + " min ago"
      : minutes < 1440
        ? Math.floor(minutes / 60) + " hr ago"
        : Math.floor(minutes / 1440) + " d ago";
}
export function tasks(j: RepairJob, now: number) {
  const result: {
    job: RepairJob;
    title: string;
    target: string;
    priority: number;
    at?: string;
  }[] = [];
  const add = (
    title: string,
    target: string,
    priority: number,
    at = j.updated_at ?? j.created_at,
  ) => result.push({ job: j, title, target, priority, at });
  const findings = pendingFindings(j);
  if (findings.length)
    add(
      "Review additional findings",
      "findings",
      findings.some((f) => f.blocking) ? 0 : 1,
      findings.map((f) => f.created_at).sort()[0],
    );
  if (returned(j)) add("Monitor QC correction", "quality", 0);
  if (pendingTime(j))
    add(
      "Review finish time",
      "completion",
      1,
      j.completion_proposal?.created_at,
    );
  if (j.status === "on_hold" && !findings.length)
    add("Review hold", "mechanic", 1);
  if (late(j, now) && !pendingTime(j))
    add("Follow up overdue repair", "mechanic", 1);
  if (readyEstimate(j))
    add(
      "Prepare estimate",
      "quote",
      2,
      j.inspection_report?.submitted_at ?? undefined,
    );
  if (
    ["received", "inspection"].includes(j.status) &&
    !!j.checked_in_at &&
    !j.assigned_inspector_id &&
    j.inspection_report?.status !== "submitted"
  )
    add("Assign inspector", "inspection", 2);
  if (j.status === "completed_for_quality_check" && !j.assigned_inspector_id)
    add("Assign QC inspector", "quality", 2);
  if (j.status === "received" && !j.checked_in_at)
    add("Check in vehicle", "overview", 2);
  if (assignable(j)) add("Assign mechanic", "mechanic", 2);
  if (j.status === "ready_for_pickup")
    add(
      j.quality_inspections?.[0]?.outcome === "passed"
        ? "Record delivery"
        : "Review QC record",
      "quality",
      2,
    );
  return result;
}
export function jobLink(id: string, target: string) {
  const base = "/advisor/repair-jobs/" + encodeURIComponent(id);
  return (
    base +
    (target === "quote"
      ? "/estimate"
      : target
        ? "?focus=" + encodeURIComponent(target)
        : "")
  );
}

export function nextStep(job: RepairJob) {
  if (returned(job)) return "Await mechanic corrections and resubmission";
  if (pendingFindings(job).length) return "Review the mechanic’s findings";
  if (pendingTime(job)) return "Review the proposed finish time";
  if (readyEstimate(job))
    return "Review the inspection and prepare a quotation";
  if (assignable(job)) return "Assign approved work to a mechanic";
  switch (job.status) {
    case "received":
    case "inspection":
      if (!job.checked_in_at) return "Check in the vehicle";
      return job.assigned_inspector_id
        ? "Await the inspection report"
        : "Assign an inspector";
    case "awaiting_approval": {
      const items = allEstimateItems(job);
      if (items.some((i) => !i.decision || i.decision === "pending"))
        return "Await customer decisions";
      return items.some((i) => i.decision === "approved")
        ? "Confirm the mechanic for approved work"
        : "Review the customer’s decision";
    }
    case "scheduled":
      return "Await the mechanic’s repair start";
    case "on_hold":
      return "Review the hold and coordinate the next step";
    case "in_progress":
      return "Monitor repair progress";
    case "completed_for_quality_check":
      return job.assigned_inspector_id
        ? "Await final inspection"
        : "Assign a QC inspector";
    case "quality_check":
      return "Await the final inspection report";
    case "ready_for_pickup":
      return job.quality_inspections?.[0]?.outcome === "passed"
        ? "Verify the recipient and record delivery"
        : "Verify the final inspection record";
    default:
      return "Review the service record";
  }
}
