"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import StaffFrame from "@/components/StaffFrame";
import { formatPeso, statusLabel } from "@/lib/workflow";

const STAGE_ORDER = [
  "received",
  "inspection",
  "awaiting_approval",
  "scheduled",
  "in_progress",
  "on_hold",
  "completed_for_quality_check",
  "quality_check",
  "ready_for_pickup",
  "delivered",
] as const;

export default function AdvisorReports() {
  const [summary, setSummary] = useState<any>(null);
  const [workspace, setWorkspace] = useState<any>({
    appointments: [],
    jobs: [],
    mechanics: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      if (!silent) setError("");
      const [summaryData, workspaceData] = await Promise.all([
        staffApi.reportSummary(),
        staffApi.staffWorkspace(),
      ]);
      setSummary(summaryData);
      setWorkspace(workspaceData);
    } catch (e: any) {
      if (!silent) {
        setError(e?.response?.data?.message || "Unable to load workshop reports.");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const live = useRealtimeSync(
    () => load(true),
    ["appointments", "repair_jobs", "estimates"],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const jobs = workspace.jobs || [];
  const mechanics = workspace.mechanics || [];

  const analytics = useMemo(() => {
    const approvedJobs = jobs.filter(
      (j: any) => j.estimate?.status === "approved",
    );
    const approvedRevenue = approvedJobs.reduce(
      (sum: number, j: any) => sum + Number(j.estimate?.total_amount || 0),
      0,
    );
    const deliveredRevenue = jobs
      .filter(
        (j: any) =>
          j.status === "delivered" && j.estimate?.status === "approved",
      )
      .reduce(
        (sum: number, j: any) => sum + Number(j.estimate?.total_amount || 0),
        0,
      );
    const avgTicket = approvedJobs.length
      ? approvedRevenue / approvedJobs.length
      : 0;

    const stageCounts = STAGE_ORDER.map((stage) => ({
      stage,
      label: statusLabel(stage),
      count: jobs.filter((j: any) => j.status === stage).length,
    }));

    const serviceMap = new Map<string, { name: string; count: number }>();
    for (const j of jobs) {
      const name = j.appointment?.service?.name || "General service";
      const current = serviceMap.get(name) || { name, count: 0 };
      current.count += 1;
      serviceMap.set(name, current);
    }
    const topServices = [...serviceMap.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const mechanicStats = mechanics
      .map((m: any) => {
        const assigned = jobs.filter(
          (j: any) => j.assigned_mechanic_id === m.id,
        );
        return {
          id: m.id,
          name: m.name,
          active: assigned.filter(
            (j: any) => !["delivered", "cancelled"].includes(j.status),
          ).length,
          delivered: assigned.filter((j: any) => j.status === "delivered")
            .length,
        };
      })
      .sort((a: any, b: any) => b.delivered + b.active - (a.delivered + a.active));

    return {
      approvedRevenue,
      deliveredRevenue,
      avgTicket,
      stageCounts,
      topServices,
      mechanicStats,
    };
  }, [jobs, mechanics]);

  const exportCsv = () => {
    const headers = [
      "Job Number",
      "Status",
      "Customer",
      "Vehicle",
      "Plate",
      "Service",
      "Mechanic",
      "Estimate Status",
      "Estimate Total",
      "Created At",
    ];
    const escapeCell = (value: unknown) => {
      const text = String(value ?? "").replaceAll('"', '""');
      return `"${text}"`;
    };
    const rows = jobs.map((j: any) => [
      j.job_number,
      statusLabel(j.status),
      j.appointment?.customer?.user?.name || "Walk-in",
      `${j.vehicle?.year || ""} ${j.vehicle?.make || ""} ${j.vehicle?.model || ""}`.trim(),
      j.vehicle?.plate_number || "",
      j.appointment?.service?.name || "",
      j.assigned_mechanic?.name || "Unassigned",
      j.estimate ? statusLabel(j.estimate.status) : "No estimate",
      j.estimate?.total_amount ?? 0,
      j.created_at ? new Date(j.created_at).toISOString() : "",
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map(escapeCell).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `shopflow-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const maxStageCount = Math.max(
    1,
    ...analytics.stageCounts.map((item) => item.count),
  );

  return (
    <StaffFrame role="advisor" active="Reports">
      <main className="sf-page p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="sf-kicker">Advisor analytics</div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Workshop reports
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Live throughput, approved estimate revenue, stage bottlenecks, and team workload.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {live && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                Live
              </span>
            )}
            <Link
              href="/advisor/dashboard"
              className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-blue-400"
            >
              ← Dashboard
            </Link>
            <button
              type="button"
              disabled={loading || !jobs.length}
              onClick={exportCsv}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-blue-400 disabled:opacity-50"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold disabled:opacity-60"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 p-3.5 text-sm text-red-700">
            <span>{error}</span>
            <button onClick={() => void load()} className="font-bold underline">
              Try again
            </button>
          </div>
        )}

        {loading ? (
          <p className="mt-8 text-sm text-slate-500">Loading reports...</p>
        ) : (
          <>
            <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <MetricCard label="Appointments" value={summary?.appointments ?? 0} />
              <MetricCard label="Open jobs" value={summary?.openJobs ?? 0} />
              <MetricCard
                label="Delivered jobs"
                value={summary?.completedJobs ?? 0}
                tone="emerald"
              />
              <MetricCard
                label="On hold"
                value={summary?.onHold ?? 0}
                tone={(summary?.onHold ?? 0) > 0 ? "amber" : "slate"}
              />
              <MetricCard
                label="Approved estimates"
                value={formatPeso(analytics.approvedRevenue)}
                money
                tone="blue"
              />
              <MetricCard
                label="Delivered revenue"
                value={formatPeso(analytics.deliveredRevenue)}
                money
                tone="emerald"
              />
            </section>

            <section className="mt-6 grid gap-6 lg:grid-cols-2">
              <div className="sf-card p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="sf-kicker">Pipeline distribution</div>
                    <h2 className="mt-1 text-lg font-bold text-slate-900">
                      Repair jobs by stage
                    </h2>
                  </div>
                  <span className="text-xs font-semibold text-slate-500">
                    Avg approved ticket:{" "}
                    <b className="sf-money text-slate-900">
                      {formatPeso(analytics.avgTicket)}
                    </b>
                  </span>
                </div>
                <div className="mt-4 space-y-3">
                  {analytics.stageCounts.map((item) => (
                    <div key={item.stage} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-700">
                          {item.label}
                        </span>
                        <span className="font-bold text-slate-900">
                          {item.count}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-blue-600 transition-all"
                          style={{
                            width: `${item.count ? Math.max(6, (item.count / maxStageCount) * 100) : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-6">
                <div className="sf-card p-5">
                  <div className="sf-kicker">Demand</div>
                  <h2 className="mt-1 text-lg font-bold text-slate-900">
                    Top requested services
                  </h2>
                  {analytics.topServices.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">
                      No service requests recorded yet.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-2.5 text-xs">
                      {analytics.topServices.map((svc) => (
                        <div
                          key={svc.name}
                          className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
                        >
                          <span className="font-semibold text-slate-800">
                            {svc.name}
                          </span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 font-bold text-slate-700 shadow-2xs">
                            {svc.count} {svc.count === 1 ? "job" : "jobs"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="sf-card p-5">
                  <div className="sf-kicker">Team productivity</div>
                  <h2 className="mt-1 text-lg font-bold text-slate-900">
                    Mechanic output
                  </h2>
                  {analytics.mechanicStats.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">
                      No mechanics available.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-2.5 text-xs">
                      {analytics.mechanicStats.map((m: any) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
                        >
                          <span className="font-bold text-slate-800">
                            {m.name}
                          </span>
                          <div className="flex gap-2">
                            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-semibold text-blue-700">
                              {m.active} active
                            </span>
                            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                              {m.delivered} delivered
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </>
        )}
      </main>
    </StaffFrame>
  );
}

function MetricCard({
  label,
  value,
  money = false,
  tone = "slate",
}: {
  label: string;
  value: string | number;
  money?: boolean;
  tone?: "slate" | "blue" | "emerald" | "amber";
}) {
  const toneClass =
    tone === "blue"
      ? "border-blue-200 bg-blue-50/50"
      : tone === "emerald"
        ? "border-emerald-200 bg-emerald-50/50"
        : tone === "amber"
          ? "border-amber-200 bg-amber-50/50"
          : "";
  return (
    <div className={`sf-card p-5 ${toneClass}`}>
      <div
        className={`text-2xl font-extrabold tracking-tight text-slate-900 ${
          money ? "sf-money" : ""
        }`}
      >
        {value}
      </div>
      <div className="mt-1 text-xs font-semibold text-slate-500">{label}</div>
    </div>
  );
}
