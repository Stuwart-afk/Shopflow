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
  if (!Array.isArray(revisions) || revisions.length === 0) return [];
  return revisions[revisions.length - 1]?.items ?? [];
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

export function jobPriorityRank(job: any): number {
  if (isQcReturnedJob(job)) return 0;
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
