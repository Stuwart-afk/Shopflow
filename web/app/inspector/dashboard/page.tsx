"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import FindingReview from "@/components/FindingReview";
import VehiclePhoto from "@/components/VehiclePhoto";
import StaffFrame from "@/components/StaffFrame";
import api, { staffApi } from "@/lib/api";
import { getErrorMessage, type RepairJob } from "@/lib/types";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import { statusBadgeClass, statusLabel } from "@/lib/workflow";

type InspectorTab = "initial" | "quality" | "completed" | "lookup";
type VehicleHistoryEntry = {
  id: string;
  make: string;
  model: string;
  year: number;
  plate_number: string;
  customer_name: string;
  jobs: RepairJob[];
};

export default function InspectorDashboard() {
  const [jobs, setJobs] = useState<RepairJob[]>([]);
  const [tab, setTab] = useState<InspectorTab>("initial");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "priority">("newest");
  const [historyFilter, setHistoryFilter] = useState<"all" | "passed" | "failed">("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [lookupQuery, setLookupQuery] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResults, setLookupResults] = useState<VehicleHistoryEntry[]>([]);
  const [lookupSearched, setLookupSearched] = useState(false);
  const [historyModalVehicle, setHistoryModalVehicle] = useState<VehicleHistoryEntry | null>(null);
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

  const runLookup = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) return;
    setLookupLoading(true);
    setError("");
    try {
      const data = await staffApi.vehicleHistory({ q: trimmed });
      setLookupResults(data.vehicles || []);
      setLookupSearched(true);
    } catch (requestError: unknown) {
      setError(getErrorMessage(requestError, "Unable to search vehicle history."));
    } finally {
      setLookupLoading(false);
    }
  };

  const openVehicleHistoryModal = async (vehicleId?: string) => {
    if (!vehicleId) return;
    setLookupLoading(true);
    setError("");
    try {
      const data = await staffApi.vehicleHistory({ vehicleId });
      setHistoryModalVehicle(data.vehicles?.[0] ?? null);
    } catch (requestError: unknown) {
      setError(getErrorMessage(requestError, "Unable to load vehicle history."));
    } finally {
      setLookupLoading(false);
    }
  };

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

  const filteredJobs = useMemo(() => {
    const base =
      tab === "initial"
        ? initialJobs
        : tab === "quality"
          ? qualityJobs
          : completedJobs;
    const q = search.trim().toLowerCase();
    const list = base.filter((job) => {
      if (tab === "completed" && historyFilter !== "all") {
        const outcome = job.quality_inspections?.[0]?.outcome;
        if (historyFilter === "passed" && outcome !== "passed") return false;
        if (historyFilter === "failed" && outcome !== "failed") return false;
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
  }, [tab, initialJobs, qualityJobs, completedJobs, search, historyFilter, sortBy]);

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
                    {findings.slice(0, 4).map((f) => (
                      <li key={f.id}>
                        <b>{f.component}</b> ({f.severity}): {f.recommendation || f.description}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(hj.parts_used?.length || 0) > 0 && (
                <p className="mt-2 text-slate-600">
                  <b>Parts replaced:</b>{" "}
                  {hj.parts_used!.map((p) => `${p.part_name} (×${p.quantity})`).join(", ")}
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
                Perform initial diagnostic inspections, final quality checks, and look up vehicle repair history.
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
          {jobs.filter(job=>job.additional_findings?.some(f=>f.status==="inspection_required")).map(job=>
            <section className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4" key={job.id}>
              <VehiclePhoto vehicle={job.vehicle}/><strong>{job.job_number} / {job.vehicle?.plate_number}</strong>
              <FindingReview job={job} technical basePath="/inspector" refresh={()=>load(true)}/>
            </section>)}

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
                ["lookup", "Vehicle history lookup", null],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setTab(key);
                  setPage(1);
                }}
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
                      tab === key ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {tab === "lookup" ? (
            <section className="sf-card mt-6 p-5">
              <h2 className="text-base font-bold text-slate-900">
                Search vehicle repair history
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Look up any car by plate number, job number, or make/model to review past findings, parts replaced, and QC outcomes.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runLookup(lookupQuery);
                }}
                className="mt-4 flex flex-wrap gap-2"
              >
                <input
                  value={lookupQuery}
                  onChange={(e) => setLookupQuery(e.target.value)}
                  placeholder="Enter plate # (e.g. ABC-1234), job #, or vehicle model..."
                  className="sf-input min-w-[240px] flex-1 p-2.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={lookupLoading || !lookupQuery.trim()}
                  className="sf-primary rounded-lg px-5 py-2.5 text-xs font-bold disabled:opacity-50"
                >
                  {lookupLoading ? "Searching..." : "Search history"}
                </button>
              </form>

              <div className="mt-5 space-y-5">
                {lookupSearched && lookupResults.length === 0 && !lookupLoading && (
                  <div className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                    No matching vehicles found for &ldquo;{lookupQuery}&rdquo;.
                  </div>
                )}
                {lookupResults.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          {v.year} {v.make} {v.model}
                        </h3>
                        <p className="text-xs text-slate-500">
                          Plate: <span className="font-mono font-bold">{v.plate_number}</span> · Owner: {v.customer_name}
                        </p>
                      </div>
                      <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                        {v.jobs.length} {v.jobs.length === 1 ? "visit" : "visits"}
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
                      setHistoryFilter(e.target.value as "all" | "passed" | "failed");
                      setPage(1);
                    }}
                    className="sf-input p-2.5 text-xs font-semibold"
                  >
                    <option value="all">All outcomes</option>
                    <option value="passed">Passed QC</option>
                    <option value="failed">Failed QC</option>
                  </select>
                )}
                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as "newest" | "oldest" | "priority");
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
                                <VehiclePhoto vehicle={job.vehicle}/>{job.vehicle?.year} {job.vehicle?.make} {job.vehicle?.model}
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
                                <button
                                  type="button"
                                  onClick={() => void openVehicleHistoryModal(job.vehicle_id)}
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
                          onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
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
                      Try clearing your search or checking another inspection tab.
                    </p>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </main>

      {historyModalVehicle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setHistoryModalVehicle(null)}
        >
          <div
            className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="sf-kicker">Vehicle repair history</div>
                <h2 className="mt-1 text-xl font-bold text-slate-900">
                  {historyModalVehicle.year} {historyModalVehicle.make}{" "}
                  {historyModalVehicle.model}
                </h2>
                <p className="text-xs text-slate-500">
                  Plate: <span className="font-mono font-bold">{historyModalVehicle.plate_number}</span> · Owner: {historyModalVehicle.customer_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModalVehicle(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold"
              >
                Close
              </button>
            </div>
            <div className="mt-4">{renderHistoryJobs(historyModalVehicle.jobs)}</div>
          </div>
        </div>
      )}
    </StaffFrame>
  );
}
