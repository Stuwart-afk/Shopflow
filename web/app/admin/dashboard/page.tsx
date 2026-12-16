"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { staffApi } from "@/lib/api";
import {
  getErrorMessage,
  type Appointment,
  type Customer,
  type ReportSummary,
  type SessionUser,
  type StaffWorkspace,
} from "@/lib/types";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import StaffFrame from "@/components/StaffFrame";
import { formatPeso } from "@/lib/workflow";

const labels: Record<string, string> = {
  requested: "Requested",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  received: "Received",
  inspection: "Inspection",
  awaiting_approval: "Awaiting approval",
  scheduled: "Awaiting repair",
  in_progress: "In progress",
  quality_check: "Quality check",
  ready_for_pickup: "Ready for pickup",
  delivered: "Delivered",
  on_hold: "On hold",
};
const statusClass = (status: string) =>
  ["confirmed", "in_progress", "ready_for_pickup"].includes(status)
    ? "sf-status sf-status-success"
    : ["requested", "awaiting_approval", "on_hold", "quality_check"].includes(
          status,
        )
      ? "sf-status sf-status-warning"
      : "sf-status";
const person = (value?: {
  customer?: Customer | null;
  appointment?: Appointment | null;
} | null) =>
  value?.customer?.user?.name ||
  value?.appointment?.customer?.user?.name ||
  "Customer";

export default function AdminDashboard() {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [workspace, setWorkspace] = useState<StaffWorkspace>({
    appointments: [],
    jobs: [],
    mechanics: [],
    customers: [],
  });
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [todayKey, setTodayKey] = useState("");
  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      if (!silent) setError("");
      const [liveData, report] = await Promise.all([
        staffApi.staffWorkspace(),
        staffApi.reportSummary(),
      ]);
      setWorkspace(liveData);
      setSummary(report);
    } catch (e: unknown) {
      if (!silent) {
        setError(
          getErrorMessage(e, "Unable to load the live owner dashboard."),
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const live = useRealtimeSync(
    () => load(true),
    ["appointments", "repair_jobs", "estimates", "users"],
  );
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setTodayKey(new Date().toDateString());
      const stored = localStorage.getItem("user");
      if (!stored) {
        router.push("/login");
        return;
      }
      try {
        const parsed = JSON.parse(stored) as SessionUser;
        if (parsed.role !== "admin") {
          router.push(
            parsed.role === "service_advisor"
              ? "/advisor/dashboard"
              : parsed.role === "vehicle_inspector"
                ? "/inspector/dashboard"
                : "/login",
          );
          return;
        }
        setUser(parsed);
        void load();
      } catch {
        router.push("/login");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [load, router]);
  const activeJobs = useMemo(
    () =>
      workspace.jobs.filter(
        (job) => !["delivered", "cancelled"].includes(job.status),
      ),
    [workspace.jobs],
  );
  const attentionJobs = useMemo(
    () =>
      activeJobs.filter(
        (job) =>
          ["awaiting_approval", "on_hold", "quality_check"].includes(
            job.status,
          ) || !job.assigned_mechanic_id,
      ),
    [activeJobs],
  );
  const todayAppointments = useMemo(
    () =>
      todayKey
        ? workspace.appointments
            .filter(
              (item) =>
                new Date(item.start_at).toDateString() === todayKey,
            )
            .slice(0, 8)
        : [],
    [todayKey, workspace.appointments],
  );
  const appointments = summary?.appointments ?? workspace.appointments.length;
  const openJobs = summary?.openJobs ?? activeJobs.length;
  const awaiting =
    summary?.awaitingApproval ??
    activeJobs.filter((job) => job.status === "awaiting_approval").length;
  const inProgress =
    summary?.inProgress ??
    activeJobs.filter((job) => job.status === "in_progress").length;
  const ready =
    summary?.readyForPickup ??
    activeJobs.filter((job) => job.status === "ready_for_pickup").length;
  const unassigned = activeJobs.filter(
    (job) => !job.assigned_mechanic_id,
  ).length;
  const holdOrQcJobs = activeJobs.filter(
    (job) =>
      job.status === "on_hold" ||
      (job.status === "in_progress" &&
        job.quality_inspections?.[0]?.outcome === "failed"),
  );
  const deliveredCount =
    summary?.completedJobs ??
    workspace.jobs.filter((job) => job.status === "delivered").length;
  const approvedRevenue = workspace.jobs
    .filter((job) => job.estimate?.status === "approved")
    .reduce(
      (sum, job) => sum + Number(job.estimate?.total_amount || 0),
      0,
    );
  if (!user)
    return (
      <div className="min-h-screen bg-[#eef4f8] p-8 text-sm text-slate-500">
        Loading owner workspace...
      </div>
    );
  return (
    <StaffFrame role="admin" active="Overview">
      <main className="sf-page p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <div className="sf-kicker">Owner operations</div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Good morning, {user.name}.
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-500">
              One connected view of customers, appointments, repair jobs,
              mechanics, and workshop health.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {live && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                Live
              </span>
            )}
            <button
              onClick={() => void load()}
              disabled={loading}
              className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold"
            >
              {loading ? "Refreshing..." : "Refresh overview"}
            </button>
          </div>
        </div>
        {error && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            <span>{error}</span>
            <button onClick={() => void load()} className="font-bold underline">
              Try again
            </button>
          </div>
        )}
        {summary && (!summary.hasOperatingHours || summary.activeServiceCount === 0) && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-950">
            <div>
              <b className="text-sm">Shop setup checklist incomplete</b>
              <p className="mt-0.5 text-blue-900">
                {!summary.hasOperatingHours && "Configure weekly operating hours so customers can pick slots. "}
                {summary.activeServiceCount === 0 && "Add at least one active service in the catalog."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!summary.hasOperatingHours && (
                <Link
                  href="/admin/settings"
                  className="sf-primary rounded-lg px-3.5 py-2 font-bold"
                >
                  Configure hours →
                </Link>
              )}
              {summary.activeServiceCount === 0 && (
                <Link
                  href="/admin/services"
                  className="sf-primary rounded-lg px-3.5 py-2 font-bold"
                >
                  Add services →
                </Link>
              )}
            </div>
          </div>
        )}
        {holdOrQcJobs.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <div>
              <b className="text-sm">
                {holdOrQcJobs.length}{" "}
                {holdOrQcJobs.length === 1 ? "job requires" : "jobs require"} attention
              </b>
              <p className="mt-0.5">
                Jobs currently <b>On Hold</b> or returned for rework after Quality Check.
              </p>
            </div>
            <Link
              href="/admin/repair-jobs"
              className="rounded-lg bg-amber-900 px-3.5 py-2 font-bold text-white hover:bg-amber-950"
            >
              Review repair jobs →
            </Link>
          </div>
        )}
        <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Metric
            value={appointments}
            label="Appointments"
            detail="All bookings"
          />
          <Metric value={openJobs} label="Open jobs" detail="Not delivered" />
          <Metric
            value={awaiting}
            label="Awaiting approval"
            detail="Customer decision"
            tone="warning"
          />
          <Metric
            value={inProgress}
            label="In progress"
            detail="On the bay"
            tone="success"
          />
          <Metric
            value={unassigned}
            label="Unassigned"
            detail="Needs dispatch"
            tone="warning"
          />
          <Metric
            value={deliveredCount}
            label="Delivered"
            detail="Completed jobs"
            tone="success"
          />
          <Metric
            value={formatPeso(approvedRevenue)}
            label="Approved value"
            detail="Authorized estimates"
          />
          <Metric
            value={workspace.mechanics.length}
            label="Active mechanics"
            detail="Available staff"
          />
        </section>
        <section className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(290px,.75fr)]">
          <Panel
            eyebrow="Needs attention"
            title="Jobs needing attention"
            action={{ label: "Open repair jobs", href: "/admin/repair-jobs" }}
          >
            {attentionJobs.length === 0 ? (
              <Empty text="No jobs currently need owner attention." />
            ) : (
              <div className="divide-y divide-slate-100">
                {attentionJobs.slice(0, 6).map((job) => (
                  <div
                    key={job.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <Link
                        href="/admin/repair-jobs"
                        className="font-mono text-xs font-bold text-blue-600 hover:underline"
                      >
                        {job.job_number}
                      </Link>
                      <div className="mt-1 truncate text-sm font-semibold">
                        {person(job)} · {job.vehicle?.make} {job.vehicle?.model}
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        {job.assigned_mechanic?.name || "No mechanic assigned"}{" "}
                        · {job.vehicle?.plate_number || "No plate"}
                      </div>
                    </div>
                    <span className={statusClass(job.status)}>
                      {labels[job.status] || job.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Panel>
          <Panel
            eyebrow="Workshop capacity"
            title="Mechanic workload"
            action={{ label: "View mechanics", href: "/admin/mechanics" }}
          >
            {workspace.mechanics.length === 0 ? (
              <Empty text="No active mechanics found." />
            ) : (
              <div className="space-y-4">
                {workspace.mechanics.map((mechanic) => {
                  const count = activeJobs.filter(
                    (job) => job.assigned_mechanic_id === mechanic.id,
                  ).length;
                  return (
                    <div key={mechanic.id}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold">{mechanic.name}</span>
                        <span className="text-slate-500">
                          {count} active {count === 1 ? "job" : "jobs"}
                        </span>
                      </div>
                      <div className="mt-2 h-2 rounded-full bg-slate-100">
                        <div
                          className="h-2 rounded-full bg-blue-600"
                          style={{ width: `${Math.min(100, count * 25)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="mt-5 rounded-xl bg-blue-50 p-3 text-xs text-blue-800">
              <b>{unassigned}</b> unassigned {unassigned === 1 ? "job" : "jobs"}{" "}
              need dispatch attention.
            </div>
          </Panel>
        </section>
        <section className="sf-card mt-6 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <div className="sf-kicker">Live queue</div>
              <h2 className="mt-1 text-base font-bold">Today’s appointments</h2>
              <p className="mt-1 text-xs text-slate-500">
                Bookings connected to the same customer and vehicle records.
              </p>
            </div>
            <Link
              href="/admin/appointments"
              className="text-xs font-bold text-blue-600 hover:underline"
            >
              View all appointments →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <div className="min-w-[760px]">
              <div className="sf-table-head grid grid-cols-[130px_1.4fr_1fr_130px_100px] gap-3 px-5 py-3">
                <span>TIME</span>
                <span>CUSTOMER / VEHICLE</span>
                <span>SERVICE</span>
                <span>STATUS</span>
                <span>JOB</span>
              </div>
              {loading ? (
                <div className="p-6 text-sm text-slate-500">
                  Loading today’s appointments...
                </div>
              ) : todayAppointments.length === 0 ? (
                <div className="p-6 text-sm text-slate-500">
                  No appointments scheduled for today.
                </div>
              ) : (
                todayAppointments.map((appointment) => (
                  <div
                    key={appointment.id}
                    className="grid grid-cols-[130px_1.4fr_1fr_130px_100px] items-center gap-3 border-t border-slate-100 px-5 py-3 text-xs"
                  >
                    <span className="font-semibold text-blue-600">
                      {new Date(appointment.start_at).toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </span>
                    <span>
                      <b>{person(appointment)}</b>
                      <small className="mt-1 block text-slate-500">
                        {appointment.vehicle?.year} {appointment.vehicle?.make}{" "}
                        {appointment.vehicle?.model} ·{" "}
                        {appointment.vehicle?.plate_number}
                      </small>
                    </span>
                    <span>
                      {appointment.service?.name || "Service appointment"}
                    </span>
                    <span className={statusClass(appointment.status)}>
                      {labels[appointment.status] || appointment.status}
                    </span>
                    <span>
                      {workspace.jobs.some(
                        (job) => job.appointment_id === appointment.id,
                      ) ? (
                        <span className="text-emerald-700">Created</span>
                      ) : (
                        <span className="text-slate-400">Pending</span>
                      )}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
        <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Shortcut
            href="/admin/users"
            title="Users & roles"
            text="Manage access and staff accounts."
          />
          <Shortcut
            href="/admin/settings"
            title="Operating hours"
            text="Hours, capacity, and closed dates."
          />
          <Shortcut
            href="/admin/services"
            title="Service catalog"
            text="Manage customer-bookable services."
          />
          <Shortcut
            href="/admin/audit"
            title="Audit log"
            text="Review recorded system activity."
          />
        </section>
        <div className="mt-5 text-xs text-slate-400">
          {ready} {ready === 1 ? "job is" : "jobs are"} ready for pickup ·{" "}
          {workspace.customers.length} customer profiles · Live owner workspace
        </div>
      </main>
    </StaffFrame>
  );
}
function Metric({
  value,
  label,
  detail,
  tone,
}: {
  value: string | number;
  label: string;
  detail: string;
  tone?: "warning" | "success";
}) {
  return (
    <div className="sf-card min-w-0 p-5">
      <div
        className={`truncate text-2xl font-bold leading-tight tabular-nums ${tone === "warning" ? "text-amber-600" : tone === "success" ? "text-emerald-700" : "text-slate-900"}`}
      >
        {value}
      </div>
      <div className="mt-2 text-xs font-bold text-slate-700">{label}</div>
      <div className="mt-1 text-xs text-slate-500">{detail}</div>
    </div>
  );
}
function Panel({
  eyebrow,
  title,
  action,
  children,
}: {
  eyebrow: string;
  title: string;
  action?: { label: string; href: string };
  children: React.ReactNode;
}) {
  return (
    <section className="sf-card p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <div className="sf-kicker">{eyebrow}</div>
          <h2 className="mt-1 text-base font-bold">{title}</h2>
        </div>
        {action && (
          <Link
            href={action.href}
            className="text-xs font-bold text-blue-600 hover:underline"
          >
            {action.label} →
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
function Shortcut({
  href,
  title,
  text,
}: {
  href: string;
  title: string;
  text: string;
}) {
  return (
    <Link
      href={href}
      className="sf-card group p-4 transition hover:-translate-y-0.5 hover:border-blue-300"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold">{title}</span>
        <span className="text-blue-600 transition group-hover:translate-x-1">
          →
        </span>
      </div>
      <p className="mt-2 text-xs text-slate-500">{text}</p>
    </Link>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">{text}</p>
  );
}
