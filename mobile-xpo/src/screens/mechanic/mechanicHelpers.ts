export const MECHANIC_STATUS_LABELS: Record<string, string> = {
  received: "Received",
  inspection: "Inspection",
  awaiting_approval: "Awaiting approval",
  scheduled: "Awaiting repair",
  in_progress: "In progress",
  completed_for_quality_check: "Final QC pending",
  quality_check: "Final QC active",
  ready_for_pickup: "Ready for pickup",
  delivered: "Delivered",
  on_hold: "On hold",
  cancelled: "Cancelled",
};

export function currentEstimateItems(job: any): any[] {
  const revisions = job?.estimate?.revisions;
  if (Array.isArray(revisions) && revisions.length > 0) {
    return revisions.flatMap((rev: any) => rev.items ?? []);
  }
  return Array.isArray(job?.estimate?.items) ? job.estimate.items : [];
}

export function approvedEstimateItems(job: any): any[] {
  return currentEstimateItems(job).filter(
    (item: any) => item.decision === "approved",
  );
}

export function excludedEstimateItems(job: any): any[] {
  return currentEstimateItems(job).filter(
    (item: any) => item.decision !== "approved",
  );
}

export function decisionLabel(decision?: string): string {
  switch (decision) {
    case "approved":
      return "Approved work";
    case "rejected":
      return "Rejected · not authorized";
    case "deferred":
      return "Deferred · not authorized";
    default:
      return "Pending · not authorized";
  }
}

export function isQcReturnedJob(job: any): boolean {
  return (
    job?.status === "in_progress" &&
    job?.quality_inspections?.[0]?.outcome === "failed"
  );
}

function getLatestAdvisorReturnNote(
  job: any,
): { reason: string; createdAt: number } | null {
  const prefix = "Returned to mechanic by advisor:";
  const notes = Array.isArray(job?.notes) ? job.notes : [];
  let latest: { reason: string; createdAt: number } | null = null;
  for (const note of notes) {
    const text = typeof note?.note === "string" ? note.note : "";
    if (!text.startsWith(prefix)) continue;
    const ts = note?.created_at ? new Date(note.created_at).getTime() : 0;
    if (!latest || ts >= latest.createdAt) {
      latest = {
        reason: text.slice(prefix.length).trim(),
        createdAt: ts,
      };
    }
  }
  return latest;
}

export function advisorReturnReason(job: any): string | null {
  const latest = getLatestAdvisorReturnNote(job);
  return latest?.reason || null;
}

export function isAdvisorReturnedJob(job: any): boolean {
  if (job?.status !== "in_progress" || isQcReturnedJob(job)) return false;
  const latest = getLatestAdvisorReturnNote(job);
  if (!latest) return false;
  const latestQcTs = job?.quality_inspections?.[0]?.created_at
    ? new Date(job.quality_inspections[0].created_at).getTime()
    : 0;
  return latest.createdAt >= latestQcTs;
}

export function isReturnedJob(job: any): boolean {
  return isQcReturnedJob(job) || isAdvisorReturnedJob(job);
}

export type TimingJob = {
  eta_review?:string; eta_minutes?:number;
  id: string;
  status: string;
  estimated_completion_at?: string | null;
  suggested_completion_at?: string | null;
  completion_proposal?: {
    state: "pending" | "confirmed" | "clarification";
    at: string;
    feedback?: string;
  } | null;
};

export function manilaTime(at: string) {
  return new Date(at).toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}
export function timingState(
  job: TimingJob,
  now = Date.now(),
): {
  label: string;
  tone: "danger" | "warning" | "success" | "muted";
  at: string | null;
} {
  if(job.eta_review==="required")return {label:"Review finish time",tone:"warning",at:null};
  const p = job.completion_proposal;
  const published = job.estimated_completion_at;
  if (
    p?.state === "pending" &&
    published &&
    Date.parse(published) <= now &&
    Date.parse(p.at) > now
  )
    return { label: "Overdue / revision sent", tone: "danger", at: published };
  if (p?.state === "clarification")
    return { label: "Update requested", tone: "warning", at: p.at };
  if (p?.state === "pending") {
    return Date.parse(p.at) <= now
      ? { label: "Proposal expired", tone: "danger", at: p.at }
      : { label: "Awaiting advisor", tone: "warning", at: p.at };
  }
  if (published)
    return Date.parse(published) <= now
      ? { label: "Overdue", tone: "danger", at: published }
      : { label: "Confirmed", tone: "success", at: published };
  return { label: "Time needed", tone: "muted", at: null };
}
export function summaryMinimum(hasRecords: boolean) {
  return hasRecords ? 10 : 25;
}
export function qcRequirement(job: any) {
  if (!approvedEstimateItems(job).length)
    return "No authorized work. Contact your advisor.";
  const logged = new Set([...(job.parts_used ?? []), ...(job.labor_entries ?? [])]
    .map(entry => entry.estimate_revision_item_id));
  const supplemental = new Set(job.additional_findings?.map((f: {revision_id?: string}) => f.revision_id).filter(Boolean));
  if (job.estimate?.revisions?.some((rev: any) => supplemental.has(rev.id) &&
    rev.items?.some((item: any) => item.decision === "approved" && !logged.has(item.id)))) {
    return "Record each approved additional part and labor item before QC.";
  }
  const recorded = job.parts_used?.length || job.labor_entries?.length;
  const min = summaryMinimum(Boolean(recorded));
  if ((job.work_performed?.trim().length || 0) >= min) return null;
  return recorded
    ? "Save a work summary of at least 10 characters before QC."
    : "For QC, log work and a summary. If no parts or labor were needed, explain why in 25+ characters.";
}

export function jobPriorityRank(job: any, now = Date.now()): number {
  if (isReturnedJob(job)) return 0;
  if (["scheduled", "in_progress", "on_hold"].includes(job.status)) {
    const timing = timingState(job, now);
    if (
      timing.tone === "danger" ||
      job.completion_proposal?.state === "clarification"
    )
      return 1;
    if (job.status === "in_progress") return 2;
    return job.status === "scheduled" ? 3 : 4;
  }
  return ["completed_for_quality_check", "quality_check"].includes(job.status)
    ? 5
    : 6;
}

export function sortMechanicJobs(jobs: any[]): any[] {
  const now = Date.now();
  return [...jobs].sort((a, b) => {
    const rankDiff = jobPriorityRank(a, now) - jobPriorityRank(b, now);
    if (rankDiff !== 0) return rankDiff;
    return (
      new Date(a?.updated_at || a?.created_at || 0).getTime() -
      new Date(b?.updated_at || b?.created_at || 0).getTime()
    );
  });
}
