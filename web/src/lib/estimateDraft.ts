import type { RepairJob } from "./types";
import { readyEstimate } from "./advisor";
export type EstimateDraftItem = {
  key: string;
  description: string;
  quantity: number;
  unit_price: number;
  item_type: "labor" | "part";
  catalog_service_id?: string;
  catalog_part_id?: string;
  source_type:
    "requested_service" | "inspection_finding" | "documented_requirement";
  source_id?: string;
  source_label: string;
};

type Draft = {
  description: string;
  items: EstimateDraftItem[];
  stamp?: string | null;
};
const prefix = "shopflow:quote:";
function key(job: RepairJob) {
  const user = JSON.parse(localStorage.getItem("user") || "null");
  if (!user?.id) throw new Error("Sign in to save estimates.");
  return prefix + user.id + ":" + job.id;
}
export function readDraft(job: RepairJob): Draft | null {
  if (!readyEstimate(job)) return null;
  try {
    const raw = sessionStorage.getItem(key(job));
    if (!raw) return null;
    const draft = JSON.parse(raw);
    return draft?.stamp === job.inspection_report?.submitted_at &&
      Array.isArray(draft.items) &&
      typeof draft.description === "string"
      ? draft
      : null;
  } catch {
    return null;
  }
}
export function saveDraft(
  job: RepairJob,
  description: string,
  items: EstimateDraftItem[],
) {
  if (!readyEstimate(job))
    throw new Error("This job is no longer ready for an estimate.");
  sessionStorage.setItem(
    key(job),
    JSON.stringify({
      description,
      items,
      stamp: job.inspection_report?.submitted_at,
    }),
  );
}
export function forgetDraft(job: RepairJob) {
  try {
    sessionStorage.removeItem(key(job));
  } catch {
    /* Storage may be disabled. */
  }
}
export function clearQuoteDrafts() {
  try {
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith(prefix))
      .forEach((k) => sessionStorage.removeItem(k));
  } catch {
    /* Storage may be disabled. */
  }
}
