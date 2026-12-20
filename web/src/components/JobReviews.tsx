"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { RepairJob } from "@/lib/types";
import { statusLabel } from "@/lib/workflow";
import CompletionEstimate, {
  formatTime,
  useReviewClock,
} from "./CompletionEstimate";
import FindingReview from "./FindingReview";

import { age, pendingTime, pendingFindings } from "@/lib/advisor";
type Props = {
  focus?: string;
  job: RepairJob;
  basePath: string;
  refresh: () => Promise<void>;
};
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
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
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
  initiallyOpen = false,
  clock = false,
  children,
}: {
  job: RepairJob;
  title: string;
  detail: string;
  initiallyOpen?: boolean;
  clock?: boolean;
  children: ReactNode;
}) {
  const [open, set] = useState(initiallyOpen);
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
  const now = useReviewClock();
  const time = !!p && pendingTime(job);
  const items = pendingFindings(job);
  const initial = props.focus;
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
          initiallyOpen={initial === "completion"}
          clock
          job={job}
          title="Estimated completion"
          detail={[formatTime(p.at), "Manila", age(p.created_at, now)]
            .filter(Boolean)
            .join(" · ")}
        >
          <CompletionEstimate job={job} refresh={refresh} />
        </Request>
      )}
      {!!items.length && (
        <Request
          job={job}
          initiallyOpen={initial === "findings"}
          title="Additional findings"
          detail={
            items.length +
            " to review" +
            (blocking ? " · " + blocking + " blocking" : "") +
            (items[0]?.created_at
              ? " · " + age(items.map((f) => f.created_at).sort()[0], now)
              : "")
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
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "status" | "review">("all");
  const pending = pendingFindings(job);
  const records = (job.additional_findings ?? []).filter(
    (f) => !pending.includes(f),
  );
  const events = [
    ...(job.status_history ?? []).map((s) => ({
      id: s.id,
      kind: "status" as const,
      date: s.changed_at,
      title: statusLabel(s.new_status),
      detail: "",
      note: "",
    })),
    ...(job.review_history ?? []).map((r) => {
      const f = job.additional_findings?.find((f) => f.id === r.finding_id);
      return {
        id: r.id,
        kind: "review" as const,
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

  const PREVIEW_LIMIT = 4;
  const previewEvents = events.slice(0, PREVIEW_LIMIT);
  const hiddenCount = Math.max(0, events.length - PREVIEW_LIMIT);
  const statusCount = events.filter((e) => e.kind === "status").length;
  const reviewCount = events.filter((e) => e.kind === "review").length;
  const filteredEvents =
    filter === "all" ? events : events.filter((e) => e.kind === filter);

  return (
    <section className="sf-card p-5 text-xs [overflow-wrap:anywhere]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="sf-kicker">Workflow timeline</h2>
        {events.length > 0 && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
            {events.length} {events.length === 1 ? "event" : "events"}
          </span>
        )}
      </div>
      {!!records.length && (
        <button
          type="button"
          className="mt-2.5 py-1 font-bold text-blue-700 hover:underline"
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
      {previewEvents.length > 0 && (
        <ol className="mt-3 space-y-2.5 border-l-2 border-blue-100 pl-3.5">
          {previewEvents.map((e) => (
            <li className="relative" key={e.id}>
              <span
                className={`absolute -left-[19px] top-1 size-2 rounded-full ${
                  e.kind === "review" ? "bg-amber-500" : "bg-blue-500"
                }`}
              />
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <strong className="text-slate-900">{e.title}</strong>
                <span className="text-[11px] text-slate-500">
                  {formatTime(e.date)}
                </span>
              </div>
              {e.detail && (
                <p className="mt-0.5 line-clamp-1 text-slate-600">{e.detail}</p>
              )}
              {e.note && (
                <p className="mt-0.5 line-clamp-1 text-slate-500">{e.note}</p>
              )}
            </li>
          ))}
        </ol>
      )}
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => {
            setFilter("all");
            setTimelineOpen(true);
          }}
          className="mt-3.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-blue-700 hover:border-blue-300 hover:bg-blue-50 transition"
        >
          View full timeline ({events.length}) →
        </button>
      )}
      {timelineOpen && (
        <Dialog
          title="Workflow timeline"
          job={job}
          close={() => setTimelineOpen(false)}
        >
          {statusCount > 0 && reviewCount > 0 && (
            <div className="mb-4 flex flex-wrap gap-2 text-xs">
              {(
                [
                  ["all", `All (${events.length})`],
                  ["status", `Status changes (${statusCount})`],
                  ["review", `Reviews & findings (${reviewCount})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-full border px-3 py-1 font-bold transition ${
                    filter === key
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:border-blue-300"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <ol className="space-y-4 border-l-2 border-blue-100 pl-4 text-xs">
            {filteredEvents.map((e) => (
              <li className="relative" key={e.id}>
                <span
                  className={`absolute -left-[21px] top-1 size-2 rounded-full ${
                    e.kind === "review" ? "bg-amber-500" : "bg-blue-500"
                  }`}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-slate-900">{e.title}</strong>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      e.kind === "review"
                        ? "bg-amber-50 text-amber-800"
                        : "bg-blue-50 text-blue-700"
                    }`}
                  >
                    {e.kind === "review" ? "Review" : "Status"}
                  </span>
                </div>
                {e.detail && <p className="mt-1 text-slate-700">{e.detail}</p>}
                {e.note && (
                  <p className="mt-1 whitespace-pre-wrap rounded-lg bg-slate-50 px-2.5 py-1.5 text-slate-600">
                    {e.note}
                  </p>
                )}
                <p className="mt-1 text-slate-500">{formatTime(e.date)}</p>
              </li>
            ))}
          </ol>
        </Dialog>
      )}
    </section>
  );
}
