"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import StaffFrame from "@/components/StaffFrame";
import api from "@/lib/api";
import { getErrorMessage, type RepairJob } from "@/lib/types";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import { statusBadgeClass, statusLabel } from "@/lib/workflow";

type InspectorTab = "initial" | "quality" | "completed";

export default function InspectorDashboard() {
  const [jobs, setJobs] = useState<RepairJob[]>([]);
  const [tab, setTab] = useState<InspectorTab>("initial");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

  const initialJobs = useMemo(
    () =>
      jobs.filter(
        (job) =>
          ["received", "inspection"].includes(job.status) ||
          job.inspection_report?.status !== "submitted",
      ),
    [jobs],
  );

  const qualityJobs = useMemo(
    () =>
      jobs.filter(
        (job) =>
          ["completed_for_quality_check", "quality_check"].includes(job.status) ||
          (job.status === "in_progress" &&
            job.quality_inspections?.[0]?.outcome === "failed"),
      ),
    [jobs],
  );

  const completedJobs = useMemo(
    () =>
      jobs.filter((job) =>
        ["ready_for_pickup", "delivered"].includes(job.status),
      ),
    [jobs],
  );

  const visibleJobs =
    tab === "initial"
      ? initialJobs
      : tab === "quality"
        ? qualityJobs
        : completedJobs;

  return (
    <StaffFrame role="inspector" active="Assigned inspections">
      <main className="sf-page p-5 lg:p-8 xl:p-10">
        <div className="mx-auto max-w-6xl">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="sf-kicker">Inspection desk</div>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
                Assigned inspections
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Perform initial diagnostic inspections and final post-repair quality checks on your assigned jobs.
              </p>
            </div>
            <button
              onClick={() => void load()}
              disabled={loading}
              className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          </header>

          {error && (
            <div className="mt-6 flex items-center justify-between rounded-xl border border-red-100 bg-red-50 p-3.5 text-sm text-red-700">
              <span>{error}</span>
              <button onClick={() => setError("")} className="text-xs font-bold">
                Dismiss
              </button>
            </div>
          )}

          <section className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="sf-card p-5">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Initial inspections
              </p>
              <p className="mt-2 text-3xl font-extrabold text-blue-600">
                {loading ? "—" : initialJobs.length}
              </p>
            </div>
            <div className="sf-card p-5">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Final quality checks
              </p>
              <p className="mt-2 text-3xl font-extrabold text-amber-700">
                {loading ? "—" : qualityJobs.length}
              </p>
            </div>
            <div className="sf-card p-5">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Completed & passed
              </p>
              <p className="mt-2 text-3xl font-extrabold text-emerald-700">
                {loading ? "—" : completedJobs.length}
              </p>
            </div>
          </section>

          <div className="mt-6 flex flex-wrap gap-2">
            {(
              [
                ["initial", "Initial inspections", initialJobs.length],
                ["quality", "Final quality checks", qualityJobs.length],
                ["completed", "Completed / ready", completedJobs.length],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                  tab === key
                    ? "bg-blue-600 text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300"
                }`}
              >
                <span>{label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    tab === key ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {count}
                </span>
              </button>
            ))}
          </div>

          <section className="mt-6">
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
              <div className="grid gap-4 md:grid-cols-2">
                {visibleJobs.map((job) => {
                  const latestQc = job.quality_inspections?.[0];
                  const canDoQuality = [
                    "completed_for_quality_check",
                    "quality_check",
                  ].includes(job.status);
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
                        <h3 className="mt-2.5 text-lg font-bold text-slate-900">
                          {job.vehicle?.year} {job.vehicle?.make} {job.vehicle?.model}
                        </h3>
                        <p className="mt-0.5 font-mono text-xs text-slate-500">
                          {job.vehicle?.plate_number}
                        </p>
                        <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-700">
                          {job.complaint || "No complaint provided."}
                        </p>
                        {latestQc?.outcome === "failed" &&
                          job.status === "in_progress" && (
                            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                              Failed QC Attempt #{latestQc.attempt_number}. Returned to mechanic for corrections.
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
                          <Link
                            href={`/inspector/inspection/${job.id}`}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-blue-400"
                          >
                            {job.inspection_report?.status === "submitted"
                              ? "View initial report"
                              : "Initial inspection →"}
                          </Link>
                          {canDoQuality && (
                            <Link
                              href={`/inspector/quality/${job.id}`}
                              className="sf-primary rounded-lg px-3 py-2 text-xs font-bold"
                            >
                              {job.status === "quality_check"
                                ? "Continue final QC →"
                                : "Start final QC →"}
                            </Link>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="sf-card p-10 text-center">
                <h3 className="font-bold text-slate-800">
                  No jobs in this queue
                </h3>
                <p className="mt-2 text-sm text-slate-500">
                  Assigned jobs matching this inspection stage will appear here.
                </p>
              </div>
            )}
          </section>
        </div>
      </main>
    </StaffFrame>
  );
}
