"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { RepairJob, AdditionalFinding } from "@/lib/types";
import { statusLabel } from "@/lib/workflow";
import CompletionEstimate, {
  formatTime,
  useReviewClock,
} from "./CompletionEstimate";
import FindingReview from "./FindingReview";

type Props = { job: RepairJob; basePath: string; refresh: () => Promise<void> };
function actionable(job: RepairJob, f: AdditionalFinding) {
  return (
    ["in_progress", "on_hold"].includes(job.status) &&
    ["pending_review", "under_review", "clearance_required"].includes(f.status)
  );
}
function Dialog({
  title,
  job,
  close,
  children,
}: {
  title: string;
  job: RepairJob;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label={title}
      className="m-auto max-h-[90dvh] w-[min(94vw,600px)] overflow-hidden rounded-3xl bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 p-5">
          <div>
            <p className="sf-kicker">
              {job.job_number} · {job.vehicle?.plate_number}
            </p>
            <h2 className="mt-1 text-lg font-bold">{title}</h2>
          </div>
          <button
            aria-label="Close review"
            onClick={close}
            className="size-10 shrink-0 rounded-full bg-slate-100 text-xl hover:bg-slate-200"
          >
            ×
          </button>
        </header>
        <div className="overflow-y-auto overscroll-contain p-5 [overflow-wrap:anywhere]">
          {children}
        </div>
      </div>
    </dialog>
  );
}
function Request({
  job,
  title,
  detail,
  clock = false,
  children,
}: {
  job: RepairJob;
  title: string;
  detail: string;
  clock?: boolean;
  children: ReactNode;
}) {
  const [open, set] = useState(false);
  return (
    <>
      <button
        onClick={() => set(true)}
        aria-haspopup="dialog"
        aria-label={"Review " + title.toLowerCase()}
        className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-blue-600"
      >
        <span
          className={
            "grid size-9 shrink-0 place-items-center rounded-xl " +
            (clock ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-800")
          }
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {clock ? (
              <>
                <circle cx="12" cy="12" r="9" />
                <path d="M12 6v6l4 2" />
              </>
            ) : (
              <path d="M9 3h6v4H9z M9 5H5v16h14V5h-4 M9 12h6 M9 16h4" />
            )}
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <strong className="block text-sm">{title}</strong>
          <span className="text-xs text-slate-600">{detail}</span>
        </span>
        <span className="text-xs font-bold text-blue-700">Review ›</span>
      </button>
      {open && (
        <Dialog job={job} title={title} close={() => set(false)}>
          {children}
        </Dialog>
      )}
    </>
  );
}
export function FinishSummary({ job }: { job: RepairJob }) {
  const now = useReviewClock();
  if (
    ![
      "scheduled",
      "in_progress",
      "on_hold",
      "completed_for_quality_check",
      "quality_check",
    ].includes(job.status)
  )
    return null;
  const at = job.estimated_completion_at;
  return (
    <p className="mt-2 text-sm font-medium text-slate-600">
      Estimated completion ·{" "}
      {job.completion_source === "review"
        ? "Under review"
        : at
          ? formatTime(at) + " Manila time"
          : "Awaiting confirmation"}
      {job.completion_proposal?.state === "clarification"
        ? " · Clarification requested"
        : job.eta_review === "required"
          ? " · Waiting for mechanic reassessment"
          : at && Date.parse(at) < now
            ? " · Update needed"
            : ""}
    </p>
  );
}
export function Attention(props: Props) {
  const { job, refresh } = props;
  const p = job.completion_proposal;
  const time =
    p?.state === "pending" &&
    ["scheduled", "in_progress", "on_hold"].includes(job.status);
  const items = (job.additional_findings ?? []).filter((f) =>
    actionable(job, f),
  );
  const count = Number(time) + items.length;
  if (!count) return null;
  const blocking = items.filter((f) => f.blocking).length;
  return (
    <section
      aria-label="Needs your attention"
      className="sf-card row-start-1 space-y-3 p-4 xl:col-start-2"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-slate-900">Needs your attention</h2>
        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">
          {count}
        </span>
      </div>
      {time && (
        <Request
          key={p.id}
          clock
          job={job}
          title="Estimated completion"
          detail={formatTime(p.at) + " · Manila"}
        >
          <CompletionEstimate job={job} refresh={refresh} />
        </Request>
      )}
      {!!items.length && (
        <Request
          job={job}
          title="Additional findings"
          detail={
            items.length +
            " to review" +
            (blocking ? " · " + blocking + " blocking" : "")
          }
        >
          <FindingReview {...props} embedded items={items} />
        </Request>
      )}
    </section>
  );
}
const labels: Record<string, string> = {
  completion_confirmed: "Completion time confirmed",
  completion_clarification: "Clarification requested",
  finding_review: "Review started",
  finding_takeover: "Review reassigned",
  finding_verify: "Safety verified",
  finding_return: "Returned to advisor",
  finding_dismiss: "Finding dismissed",
  finding_clear: "Hold cleared",
};
export function ReviewTimeline(props: Props) {
  const { job } = props;
  const [open, set] = useState(false);
  const records = (job.additional_findings ?? []).filter(
    (f) => !actionable(job, f),
  );
  const events = [
    ...(job.status_history ?? []).map((s) => ({
      id: s.id,
      date: s.changed_at,
      title: statusLabel(s.new_status),
      detail: "",
      note: "",
    })),
    ...(job.review_history ?? []).map((r) => {
      const f = job.additional_findings?.find((f) => f.id === r.finding_id);
      return {
        id: r.id,
        date: r.created_at,
        title:
          r.status === "inspection_required"
            ? "Inspector verification requested"
            : labels[r.action] || "Review",
        detail: [
          f ? "#" + f.number + " " + f.title : "",
          r.at ? formatTime(r.at) : "",
          r.actor?.name,
        ]
          .filter(Boolean)
          .join(" · "),
        note: r.note,
      };
    }),
  ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  if (!events.length && !records.length) return null;
  return (
    <section className="sf-card p-5 text-xs [overflow-wrap:anywhere]">
      <h2 className="sf-kicker">Workflow timeline</h2>
      {!!records.length && (
        <button
          className="mt-3 py-2 font-bold text-blue-700"
          onClick={() => set(true)}
        >
          View finding records ({records.length})
        </button>
      )}
      {open && !!records.length && (
        <Dialog title="Finding records" job={job} close={() => set(false)}>
          <FindingReview {...props} embedded readOnly items={records} />
        </Dialog>
      )}
      <ol className="mt-3 space-y-4 border-l-2 border-blue-100 pl-4">
        {events.map((e) => (
          <li className="relative" key={e.id}>
            <span className="absolute -left-[21px] top-1 size-2 rounded-full bg-blue-500" />
            <strong>{e.title}</strong>
            {e.detail && <p className="mt-1">{e.detail}</p>}
            {e.note && (
              <p className="mt-1 whitespace-pre-wrap text-slate-600">
                {e.note}
              </p>
            )}
            <p className="mt-1 text-slate-500">{formatTime(e.date)}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
