"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import FindingReview from "@/components/FindingReview";
import VehiclePhoto from "@/components/VehiclePhoto";
import StaffFrame from "@/components/StaffFrame";
import api, { staffApi } from "@/lib/api";
import { getErrorMessage, type RepairJob, type Vehicle } from "@/lib/types";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import { statusBadgeClass, statusLabel } from "@/lib/workflow";

type InspectorTab = "today" | "initial" | "quality" | "completed" | "lookup";

type VehicleHistoryEntry = {
  id: string;
  make: string;
  model: string;
  year: number;
  plate_number: string;
  customer_name: string;
  photo_version?: string | null;
  jobs: RepairJob[];
};

const SIDEBAR_TITLE_BY_TAB: Record<InspectorTab, string> = {
  today: "Today",
  initial: "Initial inspections",
  quality: "Final QC",
  completed: "Completed & history",
  lookup: "Vehicle lookup",
};

function parseInspectorTab(raw: string | null): InspectorTab {
  if (
    raw === "initial" ||
    raw === "quality" ||
    raw === "completed" ||
    raw === "lookup"
  ) {
    return raw;
  }
  return "today";
}

function InspectorDashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab = parseInspectorTab(searchParams.get("tab"));

  const [jobs, setJobs] = useState<RepairJob[]>([]);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "priority">(
    "newest",
  );
  const [historyFilter, setHistoryFilter] = useState<
    "all" | "passed" | "failed"
  >("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [lookupQuery, setLookupQuery] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [lookupResults, setLookupResults] = useState<VehicleHistoryEntry[]>([]);
  const [lookupSearched, setLookupSearched] = useState(false);

  const [historyModalVehicle, setHistoryModalVehicle] =
    useState<VehicleHistoryEntry | null>(null);
  const [historyModalLoading, setHistoryModalLoading] = useState(false);
  const [historyModalError, setHistoryModalError] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const switchTab = useCallback(
    (next: InspectorTab) => {
      setPage(1);
      const href =
        next === "today"
          ? "/inspector/dashboard"
          : `/inspector/dashboard?tab=${next}`;
      router.replace(href, { scroll: false });
    },
    [router],
  );

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      if (!silent) setError("");
      const response = await api.get<RepairJob[]>(
        "/repair-jobs/inspector-assigned",
      );
      setJobs(response.data || []);
    } catch (requestError: unknown) {
      if (!silent) {
        setError(
          getErrorMessage(
            requestError,
            "Unable to load assigned inspections.",
          ),
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useRealtimeSync(() => load(true), ["repair_jobs"]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const runLookup = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) return;
    setLookupLoading(true);
    setLookupError("");
    try {
      const data = await staffApi.vehicleHistory({ q: trimmed });
      setLookupResults(data.vehicles || []);
      setLookupSearched(true);
    } catch (requestError: unknown) {
      setLookupError(
        getErrorMessage(requestError, "Unable to search vehicle history."),
      );
    } finally {
      setLookupLoading(false);
    }
  };

  const openVehicleHistoryModal = async (vehicle?: Vehicle | null) => {
    const vehicleId = vehicle?.id;
    if (!vehicleId) return;
    setHistoryModalLoading(true);
    setHistoryModalError("");
    try {
      const data = await staffApi.vehicleHistory({ vehicleId });
      const found = data.vehicles?.[0] ?? null;
      setHistoryModalVehicle(
        found
          ? {
              ...found,
              photo_version: vehicle?.photo_version ?? null,
            }
          : null,
      );
    } catch (requestError: unknown) {
      setHistoryModalError(
        getErrorMessage(requestError, "Unable to load vehicle history."),
      );
    } finally {
      setHistoryModalLoading(false);
    }
  };

  const initialJobs = useMemo(
    () =>
      jobs.filter(
        (job) =>
          ["received", "inspection"].includes(job.status) ||
          (job.inspection_report?.status === "draft" &&
            ![
              "completed_for_quality_check",
              "quality_check",
              "ready_for_pickup",
              "delivered",
              "cancelled",
            ].includes(job.status)),
      ),
    [jobs],
  );

  const qualityJobs = useMemo(
    () =>
      jobs.filter(
        (job) =>
          ["completed_for_quality_check", "quality_check"].includes(
            job.status,
          ) ||
          (job.status === "in_progress" &&
            job.quality_inspections?.[0]?.outcome === "failed"),
      ),
    [jobs],
  );

  const completedJobs = useMemo(() => {
    const initialIds = new Set(initialJobs.map((j) => j.id));
    const qualityIds = new Set(qualityJobs.map((j) => j.id));
    return jobs.filter(
      (job) => !initialIds.has(job.id) && !qualityIds.has(job.id),
    );
  }, [jobs, initialJobs, qualityJobs]);

  const safetyPendingJobs = useMemo(
    () =>
      jobs.filter((job) =>
        job.additional_findings?.some(
          (f) => f.status === "inspection_required",
        ),
      ),
    [jobs],
  );

  const priorityJob = useMemo(() => {
    const activeQc = qualityJobs.find((j) =>
      ["completed_for_quality_check", "quality_check"].includes(j.status),
    );
    if (activeQc) return activeQc;
    const activeInitial = initialJobs.find(
      (j) =>
        j.status === "inspection" &&
        j.inspection_report?.status !== "submitted",
    );
    return activeInitial || initialJobs[0] || qualityJobs[0] || null;
  }, [initialJobs, qualityJobs]);

  const activePreviewJobs = useMemo(() => {
    const combined = [...qualityJobs, ...initialJobs];
    const seen = new Set<string>();
    return combined
      .filter((job) => {
        if (seen.has(job.id)) return false;
        seen.add(job.id);
        return job.id !== priorityJob?.id;
      })
      .slice(0, 4);
  }, [qualityJobs, initialJobs, priorityJob]);

  const filteredJobs = useMemo(() => {
    let base: RepairJob[];
    if (tab === "initial") {
      base = initialJobs;
    } else if (tab === "quality") {
      base = qualityJobs;
    } else if (tab === "completed" && historyFilter === "failed") {
      base = jobs.filter((job) =>
        job.quality_inspections?.some((q) => q.outcome === "failed"),
      );
    } else {
      base = completedJobs;
    }

    const q = search.trim().toLowerCase();
    const list = base.filter((job) => {
      if (tab === "completed" && historyFilter === "passed") {
        const outcome = job.quality_inspections?.[0]?.outcome;
        if (outcome !== "passed") return false;
      }
      if (!q) return true;
      const text =
        `${job.job_number || ""} ${job.vehicle?.make || ""} ${job.vehicle?.model || ""} ${job.vehicle?.plate_number || ""} ${job.complaint || ""}`.toLowerCase();
      return text.includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === "priority") {
        const aFailed = a.quality_inspections?.[0]?.outcome === "failed" ? 0 : 1;
        const bFailed = b.quality_inspections?.[0]?.outcome === "failed" ? 0 : 1;
        if (aFailed !== bFailed) return aFailed - bFailed;
      }
      if (sortBy === "oldest") {
        return (
          new Date(a.updated_at || a.created_at || 0).getTime() -
          new Date(b.updated_at || b.created_at || 0).getTime()
        );
      }
      return (
        new Date(b.updated_at || b.created_at || 0).getTime() -
        new Date(a.updated_at || a.created_at || 0).getTime()
      );
    });
  }, [
    tab,
    jobs,
    initialJobs,
    qualityJobs,
    completedJobs,
    search,
    historyFilter,
    sortBy,
  ]);

  const pageCount = Math.max(1, Math.ceil(filteredJobs.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visibleJobs = filteredJobs.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  const renderHistoryJobs = (historyJobs: RepairJob[]) =>
    historyJobs.length === 0 ? (
      <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
        No repair history recorded for this vehicle yet.
      </p>
    ) : (
      <div className="space-y-3">
        {historyJobs.map((hj) => {
          const qc = hj.quality_inspections?.[0];
          const findings = hj.inspection_report?.findings || [];
          return (
            <div
              key={hj.id}
              className="rounded-xl border border-slate-200 bg-white p-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-bold text-blue-600">
                  {hj.job_number}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-slate-400">
                    {hj.created_at
                      ? new Date(hj.created_at).toLocaleDateString()
                      : "—"}
                  </span>
                  <span className={statusBadgeClass(hj.status)}>
                    {statusLabel(hj.status)}
                  </span>
                </div>
              </div>
              {hj.complaint && (
                <p className="mt-2 text-slate-700">
                  <b>Concern:</b> {hj.complaint}
                </p>
              )}
              {hj.work_performed && (
                <p className="mt-1 text-slate-700">
                  <b>Work done:</b> {hj.work_performed}
                </p>
              )}
              {findings.length > 0 && (
                <div className="mt-2 rounded-lg bg-slate-50 p-2.5">
                  <span className="font-bold text-slate-600">
                    Inspection findings ({findings.length}):
                  </span>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600">
                    {findings.slice(0, 4).map((f, idx) => (
                      <li key={f.id || `${hj.id}-f-${idx}`}>
                        <b>{f.component}</b> ({f.severity}):{" "}
                        {f.recommendation || f.description}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(hj.parts_used?.length || 0) > 0 && (
                <p className="mt-2 text-slate-600">
                  <b>Parts replaced:</b>{" "}
                  {hj.parts_used!
                    .map((p) => `${p.part_name} (×${p.quantity})`)
                    .join(", ")}
                </p>
              )}
              {qc && (
                <p className="mt-1.5 text-slate-600">
                  <b>Latest QC (Attempt #{qc.attempt_number}):</b>{" "}
                  <span
                    className={
                      qc.outcome === "passed"
                        ? "font-bold text-emerald-700"
                        : "font-bold text-red-700"
                    }
                  >
                    {qc.outcome || qc.status}
                  </span>
                  {qc.notes ? ` · ${qc.notes}` : ""}
                </p>
              )}
            </div>
          );
        })}
      </div>
    );

  const renderJobCard = (job: RepairJob) => {
    const latestQc = job.quality_inspections?.[0];
    const canDoQuality = [
      "completed_for_quality_check",
      "quality_check",
    ].includes(job.status);
    const hasQualityHistory = (job.quality_inspections?.length ?? 0) > 0;
    const failedChecks = (latestQc?.checklist_items ?? []).filter(
      (c) => c.result === "fail",
    );

    return (
      <article key={job.id} className="sf-card flex flex-col justify-between p-5">
        <div>
          <div className="flex items-start justify-between gap-3">
            <span className="font-mono text-xs font-extrabold text-blue-600">
              {job.job_number}
            </span>
            <span className={statusBadgeClass(job.status)}>
              {statusLabel(job.status)}
            </span>
          </div>

          <div className="mt-3 flex items-center gap-3">
            <VehiclePhoto
              vehicle={job.vehicle}
              size={44}
              className="shrink-0"
            />
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-base font-bold text-slate-900">
                {job.vehicle?.year} {job.vehicle?.make} {job.vehicle?.model}
              </h3>
              <p className="mt-0.5 font-mono text-xs text-slate-500">
                {job.vehicle?.plate_number || "No plate"}
              </p>
            </div>
          </div>

          <p className="mt-3 line-clamp-2 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-700">
            {job.complaint || "No complaint provided."}
          </p>

          {latestQc?.outcome === "failed" && job.status === "in_progress" && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
              <div className="font-bold">
                Failed QC Attempt #{latestQc.attempt_number} · returned to
                mechanic
              </div>
              {failedChecks.length > 0 && (
                <ul className="mt-1.5 space-y-1 text-amber-900">
                  {failedChecks.slice(0, 2).map((c) => (
                    <li key={c.id}>
                      • <b>{c.label}:</b>{" "}
                      {c.failure_reason || "Needs mechanic correction"}
                    </li>
                  ))}
                  {failedChecks.length > 2 && (
                    <li className="text-[11px] font-semibold">
                      +{failedChecks.length - 2} more failed check(s)
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <span className="text-xs text-slate-400">
            {job.checked_in_at
              ? `Checked in ${new Date(job.checked_in_at).toLocaleDateString()}`
              : "Awaiting check-in"}
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void openVehicleHistoryModal(job.vehicle)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:border-blue-400"
            >
              Vehicle history
            </button>
            <Link
              href={`/inspector/inspection/${job.id}`}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-blue-400"
            >
              {job.inspection_report?.status === "submitted"
                ? "View initial report"
                : "Initial inspection →"}
            </Link>
            {canDoQuality ? (
              <Link
                href={`/inspector/quality/${job.id}`}
                className="sf-primary rounded-lg px-3 py-2 text-xs font-bold"
              >
                {job.status === "quality_check"
                  ? "Continue final QC →"
                  : "Start final QC →"}
              </Link>
            ) : (
              hasQualityHistory && (
                <Link
                  href={`/inspector/quality/${job.id}`}
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  View QC report
                </Link>
              )
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <StaffFrame role="inspector" active={SIDEBAR_TITLE_BY_TAB[tab]}>
      <main className="sf-page p-5 lg:p-8 xl:p-10">
        <div className="mx-auto max-w-6xl">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="sf-kicker">Inspection desk</div>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
                {tab === "today"
                  ? "Inspector workspace"
                  : SIDEBAR_TITLE_BY_TAB[tab]}
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Perform initial diagnostic inspections, final quality checks,
                verify critical safety holds, and review vehicle repair history.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {tab !== "lookup" && (
                <button
                  type="button"
                  onClick={() => switchTab("lookup")}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-blue-400"
                >
                  Lookup vehicle history
                </button>
              )}
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading}
                className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold"
              >
                {loading ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </header>

          {error && (
            <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 p-3.5 text-sm text-red-700">
              <span>{error}</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void load()}
                  className="text-xs font-bold underline"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => setError("")}
                  className="text-xs font-bold"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {historyModalError && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 p-3.5 text-xs text-red-700">
              <span>{historyModalError}</span>
              <button
                type="button"
                onClick={() => setHistoryModalError("")}
                className="font-bold"
              >
                Dismiss
              </button>
            </div>
          )}

          {tab !== "today" && safetyPendingJobs.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
              <div>
                <b>
                  {safetyPendingJobs.length}{" "}
                  {safetyPendingJobs.length === 1
                    ? "vehicle requires"
                    : "vehicles require"}{" "}
                  inspector safety clearance
                </b>{" "}
                before repairs can safely resume.
              </div>
              <button
                type="button"
                onClick={() => switchTab("today")}
                className="rounded-lg bg-amber-900 px-3 py-1.5 font-bold text-white hover:bg-amber-800"
              >
                Review on Today →
              </button>
            </div>
          )}

          {/* Tab Strip */}
          <div className="mt-6 flex flex-wrap gap-2">
            {(
              [
                ["today", "Today", null],
                ["initial", "Initial inspections", initialJobs.length],
                ["quality", "Final quality checks", qualityJobs.length],
                ["completed", "Completed & history", completedJobs.length],
                ["lookup", "Vehicle history lookup", null],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => switchTab(key)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                  tab === key
                    ? "bg-blue-600 text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300"
                }`}
              >
                <span>{label}</span>
                {count !== null && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      tab === key
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {tab === "today" ? (
            <div className="mt-6 space-y-6">
              {/* Pending Safety Verifications (Today only) */}
              {safetyPendingJobs.map((job) => (
                <section
                  key={job.id}
                  className="rounded-2xl border border-amber-300 bg-amber-50/90 p-5 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200/80 pb-3">
                    <div className="flex items-center gap-3">
                      <VehiclePhoto
                        vehicle={job.vehicle}
                        size={44}
                        className="shrink-0"
                      />
                      <div>
                        <span className="inline-block rounded-full bg-red-100 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-red-800">
                          Safety clearance required
                        </span>
                        <div className="mt-1 text-sm font-bold text-slate-900">
                          {job.job_number} · {job.vehicle?.year}{" "}
                          {job.vehicle?.make} {job.vehicle?.model} ·{" "}
                          <span className="font-mono">
                            {job.vehicle?.plate_number}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <FindingReview
                    job={job}
                    technical
                    embedded
                    basePath="/inspector"
                    refresh={() => load(true)}
                  />
                </section>
              ))}

              {/* Clickable 3 KPI Cards */}
              <section className="grid gap-4 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => switchTab("initial")}
                  className="sf-card p-5 text-left transition hover:border-blue-400"
                >
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Initial inspections
                  </p>
                  <p className="mt-2 text-3xl font-extrabold text-blue-600">
                    {loading ? "—" : initialJobs.length}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-blue-600">
                    View initial queue →
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => switchTab("quality")}
                  className="sf-card p-5 text-left transition hover:border-amber-400"
                >
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Final quality checks
                  </p>
                  <p className="mt-2 text-3xl font-extrabold text-amber-700">
                    {loading ? "—" : qualityJobs.length}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-amber-700">
                    View final QC queue →
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => switchTab("completed")}
                  className="sf-card p-5 text-left transition hover:border-emerald-400"
                >
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Completed & in shop
                  </p>
                  <p className="mt-2 text-3xl font-extrabold text-emerald-700">
                    {loading ? "—" : completedJobs.length}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-emerald-700">
                    View history →
                  </p>
                </button>
              </section>

              {/* Dark-Navy "Up Next" Priority Hero Card */}
              {loading ? (
                <div className="h-44 animate-pulse rounded-2xl bg-slate-200" />
              ) : priorityJob ? (
                <section className="rounded-2xl bg-[#0B1324] p-6 text-white shadow-lg">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-widest text-blue-400">
                      {[
                        "completed_for_quality_check",
                        "quality_check",
                      ].includes(priorityJob.status)
                        ? "Priority · Up Next Final QC"
                        : "Up Next · Initial Inspection"}
                    </span>
                    <span className="rounded-full bg-blue-500/20 px-3 py-1 text-xs font-bold text-blue-200">
                      {statusLabel(priorityJob.status)}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-5">
                    <div className="flex min-w-0 flex-1 items-center gap-4">
                      <VehiclePhoto
                        vehicle={priorityJob.vehicle}
                        size={56}
                        className="shrink-0 ring-2 ring-white/15"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-xs font-bold text-blue-300">
                          {priorityJob.job_number} ·{" "}
                          {priorityJob.vehicle?.plate_number || "No plate"}
                        </div>
                        <h2 className="mt-1 truncate text-2xl font-extrabold tracking-tight text-white">
                          {priorityJob.vehicle?.year}{" "}
                          {priorityJob.vehicle?.make}{" "}
                          {priorityJob.vehicle?.model}
                        </h2>
                        <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-slate-300">
                          {priorityJob.complaint ||
                            "No customer concern recorded."}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {priorityJob.vehicle_id && (
                        <button
                          type="button"
                          onClick={() =>
                            void openVehicleHistoryModal(priorityJob.vehicle)
                          }
                          className="rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/20"
                        >
                          Vehicle history
                        </button>
                      )}
                      <Link
                        href={
                          [
                            "completed_for_quality_check",
                            "quality_check",
                          ].includes(priorityJob.status)
                            ? `/inspector/quality/${priorityJob.id}`
                            : `/inspector/inspection/${priorityJob.id}`
                        }
                        className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-500"
                      >
                        {[
                          "completed_for_quality_check",
                          "quality_check",
                        ].includes(priorityJob.status)
                          ? priorityJob.status === "quality_check"
                            ? "Continue Final QC →"
                            : "Start Final QC →"
                          : priorityJob.inspection_report?.status ===
                              "submitted"
                            ? "View Initial Report →"
                            : "Start Initial Inspection →"}
                      </Link>
                    </div>
                  </div>
                </section>
              ) : (
                <section className="sf-card p-10 text-center">
                  <h2 className="text-lg font-bold text-slate-900">
                    All caught up!
                  </h2>
                  <p className="mt-1.5 text-sm text-slate-500">
                    No vehicles are currently waiting for initial inspection or
                    final quality check.
                  </p>
                </section>
              )}

              {/* Active Queue Preview */}
              {activePreviewJobs.length > 0 && (
                <section>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-900">
                      Also in your active queue
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        switchTab(qualityJobs.length > 0 ? "quality" : "initial")
                      }
                      className="text-xs font-bold text-blue-600 hover:underline"
                    >
                      Open full queue →
                    </button>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    {activePreviewJobs.map(renderJobCard)}
                  </div>
                </section>
              )}
            </div>
          ) : tab === "lookup" ? (
            <section className="sf-card mt-6 p-5">
              <h2 className="text-base font-bold text-slate-900">
                Search vehicle repair history
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Look up any car by plate number, job number, or make/model to
                review past findings, parts replaced, and QC outcomes.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runLookup(lookupQuery);
                }}
                className="mt-4 flex flex-wrap gap-2"
              >
                <div className="relative min-w-[240px] flex-1">
                  <input
                    value={lookupQuery}
                    onChange={(e) => setLookupQuery(e.target.value)}
                    placeholder="Enter plate # (e.g. ABC-1234), job #, or vehicle model..."
                    className="sf-input w-full p-2.5 pr-9 text-sm"
                  />
                  {lookupQuery && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => {
                        setLookupQuery("");
                        setLookupResults([]);
                        setLookupSearched(false);
                        setLookupError("");
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-xs font-bold text-slate-400 hover:text-slate-700"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={lookupLoading || !lookupQuery.trim()}
                  className="sf-primary rounded-lg px-5 py-2.5 text-xs font-bold disabled:opacity-50"
                >
                  {lookupLoading ? "Searching..." : "Search history"}
                </button>
              </form>

              {lookupError && (
                <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 p-3.5 text-xs text-red-700">
                  <span>{lookupError}</span>
                  <button
                    type="button"
                    onClick={() => void runLookup(lookupQuery)}
                    className="font-bold underline"
                  >
                    Retry
                  </button>
                </div>
              )}

              <div className="mt-5 space-y-5">
                {lookupSearched &&
                  lookupResults.length === 0 &&
                  !lookupLoading &&
                  !lookupError && (
                    <div className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                      No matching vehicles found for &ldquo;{lookupQuery}&rdquo;.
                    </div>
                  )}
                {lookupResults.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <VehiclePhoto
                          vehicle={{
                            id: v.id,
                            plate_number: v.plate_number,
                            make: v.make,
                            model: v.model,
                            year: v.year,
                            photo_version: v.photo_version,
                          }}
                          size={44}
                          className="shrink-0"
                        />
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">
                            {v.year} {v.make} {v.model}
                          </h3>
                          <p className="text-xs text-slate-500">
                            Plate:{" "}
                            <span className="font-mono font-bold">
                              {v.plate_number}
                            </span>{" "}
                            · Owner: {v.customer_name}
                          </p>
                        </div>
                      </div>
                      <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                        {v.jobs.length}{" "}
                        {v.jobs.length === 1 ? "visit" : "visits"}
                      </span>
                    </div>
                    {renderHistoryJobs(v.jobs)}
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <>
              <div className="sf-card mt-5 flex flex-wrap items-center gap-3 p-4">
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search job #, plate #, vehicle, or concern..."
                  className="sf-input min-w-[220px] flex-1 p-2.5 text-sm"
                />
                {tab === "completed" && (
                  <select
                    value={historyFilter}
                    onChange={(e) => {
                      setHistoryFilter(
                        e.target.value as "all" | "passed" | "failed",
                      );
                      setPage(1);
                    }}
                    className="sf-input p-2.5 text-xs font-semibold"
                  >
                    <option value="all">All completed & in-shop</option>
                    <option value="passed">Passed QC</option>
                    <option value="failed">Has failed QC attempt</option>
                  </select>
                )}
                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(
                      e.target.value as "newest" | "oldest" | "priority",
                    );
                    setPage(1);
                  }}
                  className="sf-input p-2.5 text-xs font-semibold"
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="priority">QC rework priority</option>
                </select>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="sf-input p-2.5 text-xs font-semibold"
                >
                  <option value={10}>10 / page</option>
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              </div>

              <section className="mt-5">
                {loading ? (
                  <div className="grid gap-4 md:grid-cols-2">
                    {[1, 2].map((item) => (
                      <div
                        key={item}
                        className="sf-card h-40 animate-pulse bg-slate-100"
                      />
                    ))}
                  </div>
                ) : visibleJobs.length ? (
                  <>
                    <div className="grid gap-4 md:grid-cols-2">
                      {visibleJobs.map(renderJobCard)}
                    </div>

                    <div className="sf-card mt-5 flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs text-slate-500">
                      <span>
                        Showing {(safePage - 1) * pageSize + 1}–
                        {Math.min(safePage * pageSize, filteredJobs.length)} of{" "}
                        {filteredJobs.length}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={safePage === 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-600 disabled:opacity-40"
                        >
                          Previous
                        </button>
                        <span className="min-w-20 text-center font-semibold text-slate-700">
                          Page {safePage} of {pageCount}
                        </span>
                        <button
                          type="button"
                          disabled={safePage >= pageCount}
                          onClick={() =>
                            setPage((p) => Math.min(pageCount, p + 1))
                          }
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-600 disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="sf-card p-10 text-center">
                    <h3 className="font-bold text-slate-800">
                      No jobs in this queue
                    </h3>
                    <p className="mt-2 text-sm text-slate-500">
                      Try clearing your search or checking another inspection
                      tab.
                    </p>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </main>

      {(historyModalVehicle || historyModalLoading) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !historyModalLoading && setHistoryModalVehicle(null)}
        >
          <div
            className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {historyModalLoading ? (
              <div className="py-12 text-center text-sm text-slate-500">
                Loading vehicle repair history...
              </div>
            ) : historyModalVehicle ? (
              <>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <VehiclePhoto
                      vehicle={{
                        id: historyModalVehicle.id,
                        plate_number: historyModalVehicle.plate_number,
                        make: historyModalVehicle.make,
                        model: historyModalVehicle.model,
                        year: historyModalVehicle.year,
                        photo_version: historyModalVehicle.photo_version,
                      }}
                      size={48}
                      className="shrink-0"
                    />
                    <div>
                      <div className="sf-kicker">Vehicle repair history</div>
                      <h2 className="mt-1 text-xl font-bold text-slate-900">
                        {historyModalVehicle.year} {historyModalVehicle.make}{" "}
                        {historyModalVehicle.model}
                      </h2>
                      <p className="text-xs text-slate-500">
                        Plate:{" "}
                        <span className="font-mono font-bold">
                          {historyModalVehicle.plate_number}
                        </span>{" "}
                        · Owner: {historyModalVehicle.customer_name}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHistoryModalVehicle(null)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold"
                  >
                    Close
                  </button>
                </div>
                <div className="mt-4">
                  {renderHistoryJobs(historyModalVehicle.jobs)}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </StaffFrame>
  );
}

export default function InspectorDashboard() {
  return (
    <Suspense
      fallback={
        <StaffFrame role="inspector" active="Today">
          <main className="sf-page p-5 lg:p-8 xl:p-10">
            <div className="mx-auto max-w-6xl">
              <div className="sf-card h-44 animate-pulse bg-slate-100" />
            </div>
          </main>
        </StaffFrame>
      }
    >
      <InspectorDashboardContent />
    </Suspense>
  );
}
