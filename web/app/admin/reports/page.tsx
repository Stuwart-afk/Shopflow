"use client";

import { useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import {
  getErrorMessage,
  type Appointment,
  type QualityInspectionAttempt,
  type RepairJob,
  type Service,
  type StaffUser,
} from "@/lib/types";
import WorkshopInsights from "@/components/WorkshopInsights";
import StaffFrame from "@/components/StaffFrame";

const statusLabels: Record<string, string> = {
  received: "Received",
  inspection: "Inspection",
  awaiting_approval: "Awaiting approval",
  scheduled: "Awaiting repair",
  completed_for_quality_check: "Queued for QC",
  in_progress: "In progress",
  on_hold: "On hold",
  quality_check: "Quality check",
  ready_for_pickup: "Ready for pickup",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString() : "—";
const formatTime = (value?: string | null) =>
  value
    ? new Date(value).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
const minutesBetween = (start?: string | null, end?: string | null) =>
  start && end
    ? Math.max(
        0,
        Math.round(
          (new Date(end).getTime() - new Date(start).getTime()) / 60000,
        ),
      )
    : null;
const duration = (minutes: number | null) =>
  minutes === null
    ? "—"
    : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;

export default function ReportsPage() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [jobs, setJobs] = useState<RepairJob[]>([]);
  const [mechanics, setMechanics] = useState<StaffUser[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState("all");
  const [mechanic, setMechanic] = useState("all");
  const [service, setService] = useState("all");
  const [page, setPage] = useState(1);
  const [printedAt, setPrintedAt] = useState("");
  const pageSize = 5;
  const load = async () => {
    setLoading(true);
    try {
      setError("");
      const [workspace, serviceRows] = await Promise.all([
        staffApi.staffWorkspace(),
        staffApi.servicesAll(),
      ]);
      setAppointments(workspace.appointments || []);
      setJobs(workspace.jobs || []);
      setMechanics(workspace.mechanics || []);
      setServices(serviceRows || []);
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to load operational reports."));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const filtered = useMemo(
    () =>
      jobs.filter((job) => {
        const created = new Date(job.created_at || 0).getTime();
        const after = from
          ? created >= new Date(`${from}T00:00:00+08:00`).getTime()
          : true;
        const before = to
          ? created <= new Date(`${to}T23:59:59.999+08:00`).getTime()
          : true;
        return (
          after &&
          before &&
          (status === "all" || job.status === status) &&
          (mechanic === "all" || job.assigned_mechanic_id === mechanic) &&
          (service === "all" || job.appointment?.service_id === service ||
            job.appointment?.services?.some(row => row.service_id === service))
        );
      }),
    [jobs, from, to, status, mechanic, service],
  );
  const delivered = filtered.filter(
    (job) =>
      job.status === "delivered" &&
      minutesBetween(job.work_started_at, job.delivered_at) !== null,
  );
  const open = filtered.filter(
    (job) => !["delivered", "cancelled"].includes(job.status),
  );
  const totalMinutes = delivered.reduce(
    (sum, job) =>
      sum + (minutesBetween(job.work_started_at, job.delivered_at) || 0),
    0,
  );
  const average = delivered.length
    ? Math.round(totalMinutes / delivered.length)
    : 0;
  const distribution = Object.keys(statusLabels)
    .map((key) => ({
      key,
      label: statusLabels[key],
      count: filtered.filter((job) => job.status === key).length,
    }))
    .filter((item) => item.count > 0);
  const maxCount = Math.max(1, ...distribution.map((item) => item.count));
  const quotedJobs = filtered.filter((job) => job.estimate);
  const approvedJobs = quotedJobs.filter(
    (job) => job.estimate?.status === "approved",
  );
  const approvedRevenue = approvedJobs.reduce(
    (sum, job) => sum + Number(job.estimate?.total_amount || 0),
    0,
  );
  const deliveredRevenue = approvedJobs
    .filter((job) => job.status === "delivered")
    .reduce((sum, job) => sum + Number(job.estimate?.total_amount || 0), 0);
  const avgApprovedTicket = approvedJobs.length
    ? Math.round(approvedRevenue / approvedJobs.length)
    : 0;
  const approvalRate = quotedJobs.length
    ? Math.round((approvedJobs.length / quotedJobs.length) * 100)
    : 0;
  const qcFirstAttempts = filtered
    .map((job) =>
      (job.quality_inspections || []).find(
        (q) => q.attempt_number === 1 && q.status === "submitted",
      ),
    )
    .filter((q): q is QualityInspectionAttempt => Boolean(q));
  const qcFirstPassRate = qcFirstAttempts.length
    ? Math.round(
        (qcFirstAttempts.filter((q) => q.outcome === "passed").length /
          qcFirstAttempts.length) *
          100,
      )
    : 0;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const exportReport = () => {
    const rows = [
      [
        "Job",
        "Service",
        "Mechanic",
        "Status",
        "Estimate Status",
        "Estimate Total (PHP)",
        "Created",
        "Started",
        "Delivered",
        "Turnaround",
      ],
    ];
    filtered.forEach((job) =>
      rows.push([
        job.job_number,
        job.appointment?.services?.map(row => row.service?.name).filter(Boolean).join(", ") || job.appointment?.service?.name || "",
        job.assigned_mechanic?.name || "Unassigned",
        statusLabels[job.status] || job.status,
        job.estimate?.status || "none",
        String(job.estimate?.total_amount ?? 0),
        String(job.created_at),
        String(job.work_started_at || ""),
        String(job.delivered_at || ""),
        duration(minutesBetween(job.work_started_at, job.delivered_at)),
      ]),
    );
    const csv = rows
      .map((row) =>
        row
          .map((value) => `"${String(value).replaceAll('"', '""')}"`)
          .join(","),
      )
      .join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = "shopflow-operational-report.csv";
    link.click();
  };

  return (
    <StaffFrame role="admin" active="Reports">
      <main className="sf-page min-h-full bg-[#f3f8fc] p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="sf-kicker">A08 / owner analytics</div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Reports & revenue
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Approved amounts reflect customer decisions. Payment collection is not recorded here.
            </p>
          </div>
          <div className="sf-no-print flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPrintedAt(new Date().toLocaleString());
                setTimeout(() => window.print(), 30);
              }}
              disabled={loading}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-blue-400 disabled:opacity-50"
            >
              Print report
            </button>
            <button
              type="button"
              onClick={exportReport}
              disabled={loading || !filtered.length}
              className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold disabled:opacity-50"
            >
              ↓ Export CSV
            </button>
          </div>
        </div>
        <div className="mt-2 hidden text-xs text-slate-500 print:block">
          {printedAt ? `Printed ${printedAt}` : "Printed report"}
          {from || to ? ` · Date range: ${from || "Start"} to ${to || "Today"}` : ""}
          {status !== "all" ? ` · Status: ${status}` : ""}
        </div>
        {error && (
          <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            {error}
            <button
              type="button"
              onClick={load}
              className="ml-3 font-bold underline"
            >
              Try again
            </button>
          </div>
        )}
        <section className="sf-no-print mt-7 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          <label className="text-xs font-bold text-slate-500">
            DATE FROM
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
              className="sf-input mt-2 w-full p-3 text-sm"
            />
          </label>
          <label className="text-xs font-bold text-slate-500">
            DATE TO
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
              className="sf-input mt-2 w-full p-3 text-sm"
            />
          </label>
          <label className="text-xs font-bold text-slate-500">
            JOB STATUS
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="sf-input mt-2 w-full p-3 text-sm"
            >
              <option value="all">All statuses</option>
              {Object.entries(statusLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-500">
            MECHANIC
            <select
              value={mechanic}
              onChange={(e) => {
                setMechanic(e.target.value);
                setPage(1);
              }}
              className="sf-input mt-2 w-full p-3 text-sm"
            >
              <option value="all">All mechanics</option>
              {mechanics.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-500">
            SERVICE
            <select
              value={service}
              onChange={(e) => {
                setService(e.target.value);
                setPage(1);
              }}
              className="sf-input mt-2 w-full p-3 text-sm"
            >
              <option value="all">All services</option>
              {services.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </section>
        <div className="mt-4 text-xs">
          <span className="rounded-full bg-blue-50 px-3 py-1.5 font-bold text-blue-700">
            {filtered.length} matching job records
          </span>
          <span className="ml-3 text-slate-500">
            Live database · Filters apply to the report and CSV export
          </span>
        </div>
        {loading ? (
          <div className="mt-6 p-8 text-sm text-slate-500">
            Loading operational report...
          </div>
        ) : (
          <>
            <section className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Metric
                value={`₱${approvedRevenue.toLocaleString()}`}
                label="Approved value"
                note={`${approvedJobs.length} approved estimate(s)`}
              />
              <Metric
                value={`₱${deliveredRevenue.toLocaleString()}`}
                label="Delivered value"
                note="Completed & released vehicles"
              />
              <Metric
                value={`₱${avgApprovedTicket.toLocaleString()}`}
                label="Avg approved ticket"
                note="Per approved estimate"
              />
              <Metric
                value={quotedJobs.length ? `${approvalRate}%` : "--"}
                label="Estimate approval rate"
                note={`${approvedJobs.length} of ${quotedJobs.length} estimates approved`}
              />
              <Metric
                value={String(delivered.length).padStart(2, "0")}
                label="Delivered jobs"
                note={`${delivered.length} delivered with valid timestamps`}
              />
              <Metric
                value={duration(delivered.length ? average : null)}
                label="Average turnaround"
                note={`${delivered.length} delivered jobs included`}
              />
              <Metric
                value={String(open.length).padStart(2, "0")}
                label="Open jobs"
                note="Not delivered or cancelled"
              />
              <Metric
                value={qcFirstAttempts.length ? `${qcFirstPassRate}%` : "--"}
                label="QC first-pass rate"
                note={`${qcFirstAttempts.length} initial QC attempts`}
              />
            </section>
            <WorkshopInsights jobs={filtered} appointments={appointments}
              from={from} to={to} service={service} />
            <section className="mt-5 grid gap-5 xl:grid-cols-[1.2fr_1fr]">
              <div className="sf-card p-5">
                <h2 className="text-base font-bold">Status distribution</h2>
                <p className="mt-1 text-xs text-slate-500">
                  {filtered.length} records · Current filtered snapshot
                </p>
                <div className="mt-5 space-y-3">
                  {distribution.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No jobs match the selected filters.
                    </p>
                  ) : (
                    distribution.map((item) => (
                      <div
                        className="grid grid-cols-[125px_1fr_25px] items-center gap-3 text-xs"
                        key={item.key}
                      >
                        <span>{item.label}</span>
                        <div className="h-3 rounded-full bg-slate-100">
                          <div
                            className={`h-3 rounded-full ${item.key === "delivered" ? "bg-emerald-600" : item.key === "on_hold" ? "bg-amber-600" : "bg-blue-600"}`}
                            style={{
                              width: `${(item.count / maxCount) * 100}%`,
                            }}
                          />
                        </div>
                        <b className="text-right">{item.count}</b>
                      </div>
                    ))
                  )}
                </div>
                <p className="mt-5 text-xs text-slate-500">
                  Open stages: {open.length} · Delivered: {delivered.length}.
                  Cancelled jobs are shown separately when present.
                </p>
              </div>
              <div className="space-y-5">
                <div className="sf-card p-5">
                  <h2 className="text-base font-bold">
                    Turnaround by delivered job
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Elapsed time in hours · Includes pauses and closures
                  </p>
                  <div className="mt-5 space-y-3">
                    {delivered.slice(0, 5).map((job) => (
                      <div
                        className="grid grid-cols-[1fr_110px_60px] items-center gap-3 text-xs"
                        key={job.id}
                      >
                        <span className="truncate">
                          {job.job_number.replace("SF-", "")} ·{" "}
                          {job.appointment?.service?.name || "Service"}
                        </span>
                        <div className="h-3 rounded-full bg-slate-100">
                          <div
                            className="h-3 rounded-full bg-blue-600"
                            style={{
                              width: `${Math.min(100, ((minutesBetween(job.work_started_at, job.delivered_at) || 0) / Math.max(1, ...delivered.map((row) => minutesBetween(row.work_started_at, row.delivered_at) || 0))) * 100)}%`,
                            }}
                          />
                        </div>
                        <b className="text-right">
                          {duration(
                            minutesBetween(
                              job.work_started_at,
                              job.delivered_at,
                            ),
                          )}
                        </b>
                      </div>
                    ))}
                    {!delivered.length && (
                      <p className="text-sm text-slate-500">
                        No delivered jobs with both timestamps.
                      </p>
                    )}
                  </div>
                </div>
                <div className="sf-card p-5">
                  <h2 className="text-base font-bold">Calculation & scope</h2>
                  <div className="mt-4 space-y-3 text-xs text-slate-500">
                    <p>
                      Turnaround ={" "}
                      <b className="text-slate-800">
                        DeliveredAt − WorkStartedAt
                      </b>
                    </p>
                    <p>
                      Total elapsed /{" "}
                      <b className="text-slate-800">
                        {totalMinutes} minutes across {delivered.length}{" "}
                        delivered jobs
                      </b>
                    </p>
                    <p>
                      Average /{" "}
                      <b className="text-slate-800">
                        {totalMinutes} ÷ {delivered.length || 1} = {average}{" "}
                        minutes
                      </b>
                    </p>
                    <p>
                      Excluded from average /{" "}
                      <b className="text-slate-800">
                        {open.length} open jobs · not delivered
                      </b>
                    </p>
                  </div>
                </div>
              </div>
            </section>
            <section className="sf-card mt-5 overflow-hidden">
              <div className="p-5">
                <h2 className="text-base font-bold">
                  Delivered-job underlying records
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {delivered.length} valid delivered records · Times shown in
                  your browser locale
                </p>
              </div>
              <div className="hidden grid-cols-[1.4fr_1fr_1fr_1fr_90px] gap-3 bg-slate-50 px-5 py-3 text-xs font-bold text-slate-500 md:grid">
                <span>JOB / SERVICE</span>
                <span>MECHANIC</span>
                <span>WORK STARTED</span>
                <span>DELIVERED</span>
                <span>TURNAROUND</span>
              </div>
              {visible.map((job) => (
                <div
                  className="grid gap-2 border-t border-slate-100 px-5 py-4 text-xs md:grid-cols-[1.4fr_1fr_1fr_1fr_90px] md:items-center"
                  key={job.id}
                >
                  <span className="font-bold text-blue-600">
                    {job.job_number}
                    <small className="mt-1 block font-normal text-slate-600">
                      {job.appointment?.service?.name || "Service"}
                    </small>
                  </span>
                  <span>{job.assigned_mechanic?.name || "Unassigned"}</span>
                  <span>
                    {formatDate(job.work_started_at)}
                    <small className="mt-1 block text-slate-500">
                      {formatTime(job.work_started_at)}
                    </small>
                  </span>
                  <span>
                    {formatDate(job.delivered_at)}
                    <small className="mt-1 block text-slate-500">
                      {formatTime(job.delivered_at)}
                    </small>
                  </span>
                  <b>
                    {duration(
                      minutesBetween(job.work_started_at, job.delivered_at),
                    )}
                  </b>
                </div>
              ))}
              {visible.length === 0 && (
                <p className="p-8 text-sm text-slate-500">
                  No records match the current filters.
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs">
                <span className="text-slate-500">
                  Showing {filtered.length ? (safePage - 1) * pageSize + 1 : 0}–
                  {Math.min(safePage * pageSize, filtered.length)} of{" "}
                  {filtered.length}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((value) => Math.max(1, Math.min(value, pageCount) - 1))}
                    className="rounded border bg-white px-3 py-1.5 font-bold disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="rounded bg-blue-600 px-3 py-1.5 font-bold text-white">
                    {safePage} / {pageCount}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= pageCount}
                    onClick={() => setPage((value) => Math.min(pageCount, Math.min(value, pageCount) + 1))}
                    className="rounded border bg-white px-3 py-1.5 font-bold disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </section>
          </>
        )}
      </main>
    </StaffFrame>
  );
}
function Metric({
  value,
  label,
  note,
}: {
  value: string;
  label: string;
  note: string;
}) {
  return (
    <div className="sf-card p-5">
      <div className="text-3xl font-bold">{value}</div>
      <div className="mt-2 text-sm font-bold">{label}</div>
      <p className="mt-2 text-xs text-slate-500">{note}</p>
    </div>
  );
}
