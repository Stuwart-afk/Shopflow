export const MECHANIC_STATUS_LABELS: Record<string, string> = {
  received: "Received",
  inspection: "Inspection",
  awaiting_approval: "Awaiting approval",
  scheduled: "Scheduled",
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

function getLatestAdvisorReturnNote(job: any): { reason: string; createdAt: number } | null {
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

export function jobPriorityRank(job: any): number {
  if (isReturnedJob(job)) return 0;
  if (job?.status === "in_progress") return 1;
  if (job?.status === "scheduled") return 2;
  if (job?.status === "on_hold") return 3;
  if (
    ["completed_for_quality_check", "quality_check"].includes(job?.status)
  ) {
    return 4;
  }
  return 5;
}

export function sortMechanicJobs(jobs: any[]): any[] {
  return [...jobs].sort((a, b) => {
    const rankDiff = jobPriorityRank(a) - jobPriorityRank(b);
    if (rankDiff !== 0) return rankDiff;
    return (
      new Date(a?.updated_at || a?.created_at || 0).getTime() -
      new Date(b?.updated_at || b?.created_at || 0).getTime()
    );
  });
}
