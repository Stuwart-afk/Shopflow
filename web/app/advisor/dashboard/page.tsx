"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import StaffFrame from "@/components/StaffFrame";
import { staffApi } from "@/lib/api";
import {
  getErrorMessage,
  type Appointment,
  type RepairJob,
  type SessionUser,
} from "@/lib/types";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import {
  formatPeso,
  statusBadgeClass,
  statusLabel,
} from "@/lib/workflow";

export default function AdvisorDashboard() {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [jobs, setJobs] = useState<RepairJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    if (!silent) setError("");
    try {
      const workspace = await staffApi.staffWorkspace();
      setAppointments(workspace.appointments || []);
      setJobs(workspace.jobs || []);
    } catch (e: unknown) {
      if (!silent) {
        setError(getErrorMessage(e, "Unable to load live workshop data."));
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
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      const stored = localStorage.getItem("user");
      if (!stored) {
        router.push("/login");
        return;
      }
      try {
        const parsed = JSON.parse(stored) as SessionUser;
        if (parsed.role !== "service_advisor") {
          router.push(
            parsed.role === "admin"
              ? "/admin/dashboard"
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

  const confirmRequest = async (id: string, version?: string) => {
    setSavingId(id);
    setError("");
    try {
      await staffApi.confirmAppointment(id,version);
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to confirm booking."));
    } finally {
      setSavingId("");
    }
  };

  const requestedAppointments = useMemo(
    () =>
      appointments
        .filter((a) => a.status === "requested")
        .sort(
          (a, b) =>
            new Date(a.start_at).getTime() - new Date(b.start_at).getTime(),
        ),
    [appointments],
  );

  const confirmedWithoutJob = useMemo(() => {
    const jobAppointmentIds = new Set(jobs.map((j) => j.appointment_id));
    return appointments.filter(
      (a) => a.status === "confirmed" && !jobAppointmentIds.has(a.id),
    );
  }, [appointments, jobs]);

  const openJobs = useMemo(
    () => jobs.filter((j) => !["delivered", "cancelled"].includes(j.status)),
    [jobs],
  );

  const needsEstimateJobs = useMemo(
    () =>
      openJobs.filter(
        (j) =>
          ["received", "inspection"].includes(j.status) && !j.estimate,
      ),
    [openJobs],
  );

  const readyJobs = useMemo(
    () => openJobs.filter((j) => j.status === "ready_for_pickup"),
    [openJobs],
  );

  const attentionJobs = useMemo(
    () =>
      openJobs.filter(
        (j) =>
          j.status === "on_hold" ||
          (j.status === "in_progress" &&
            j.quality_inspections?.[0]?.outcome === "failed"),
      ),
    [openJobs],
  );

  if (!user) {
    return (
      <div className="min-h-screen bg-[#eef4f8] p-8 text-sm text-slate-500">
        Loading workspace...
      </div>
    );
  }

  return (
    <StaffFrame role="advisor" active="Overview">
      <main className="sf-page p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="sf-kicker">Workshop overview</div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Welcome back, {user.name}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Coordinate booking requests, inspections, catalog estimates, and vehicle handovers from one live queue.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {live && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                Live
              </span>
            )}
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-blue-400 disabled:opacity-60"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
            <Link
              href="/advisor/appointments"
              className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-blue-400"
            >
              Appointments
            </Link>
            <Link
              href="/advisor/repair-jobs"
              className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold"
            >
              Open job board →
            </Link>
          </div>
        </div>

        {error && (
          <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-3.5 text-sm text-red-700">
            {error}
          </div>
        )}

        {attentionJobs.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <div>
              <b className="text-sm">
                {attentionJobs.length}{" "}
                {attentionJobs.length === 1 ? "job needs" : "jobs need"} advisor attention
              </b>
              <p className="mt-0.5">
                Includes jobs currently <b>On Hold</b> or returned for corrections after Quality Check.
              </p>
            </div>
            <Link
              href="/advisor/repair-jobs"
              className="rounded-lg bg-amber-900 px-3.5 py-2 font-bold text-white hover:bg-amber-950"
            >
              Review on board →
            </Link>
          </div>
        )}

        <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <KpiCard
            label="Booking requests"
            value={requestedAppointments.length}
            tone={requestedAppointments.length ? "amber" : "slate"}
            href="/advisor/appointments"
          />
          <KpiCard
            label="Ready for check-in"
            value={confirmedWithoutJob.length}
            tone="blue"
            href="/advisor/appointments"
          />
          <KpiCard
            label="Needs estimate"
            value={needsEstimateJobs.length}
            tone="blue"
            href="/advisor/estimates"
          />
          <KpiCard
            label="Open repair jobs"
            value={openJobs.length}
            tone="slate"
            href="/advisor/repair-jobs"
          />
          <KpiCard
            label="Ready for pickup"
            value={readyJobs.length}
            tone={readyJobs.length ? "emerald" : "slate"}
            href="/advisor/quality"
          />
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-2">
          <div className="sf-card p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="sf-kicker">Step 2 · Customer requests</div>
                <h2 className="mt-1 text-lg font-bold text-slate-900">
                  Pending appointment confirmations
                </h2>
              </div>
              <Link
                href="/advisor/appointments"
                className="text-xs font-bold text-blue-600 hover:underline"
              >
                View all →
              </Link>
            </div>
            {loading ? (
              <p className="mt-5 text-sm text-slate-500">Loading requests...</p>
            ) : requestedAppointments.length === 0 ? (
              <div className="mt-5 rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                No unconfirmed booking requests right now.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {requestedAppointments.slice(0, 6).map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900">
                        {a.customer?.user?.name || "Customer"} ·{" "}
                        <span className="font-mono text-slate-600">
                          {a.vehicle?.plate_number}
                        </span>
                      </div>
                      <div className="mt-0.5 text-slate-600">
                        {a.service?.name} ·{" "}
                        {new Date(a.start_at).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </div>
                      {a.notes && (
                        <div className="mt-1 line-clamp-1 text-slate-500">
                          “{a.notes}”
                        </div>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={savingId === a.id}
                        onClick={() => void confirmRequest(a.id,a.updated_at)}
                        className="sf-primary rounded-lg px-3 py-1.5 text-xs font-bold"
                      >
                        {savingId === a.id ? "Confirming..." : "Confirm"}
                      </button>
                      <Link
                        href="/advisor/appointments"
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700"
                      >
                        Review
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="sf-card p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="sf-kicker">Step 3–10 · Active pipeline</div>
                <h2 className="mt-1 text-lg font-bold text-slate-900">
                  Repair jobs requiring attention
                </h2>
              </div>
              <Link
                href="/advisor/repair-jobs"
                className="text-xs font-bold text-blue-600 hover:underline"
              >
                Job board →
              </Link>
            </div>
            {loading ? (
              <p className="mt-5 text-sm text-slate-500">Loading repair jobs...</p>
            ) : openJobs.length === 0 ? (
              <div className="mt-5 rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                No active repair jobs.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {openJobs.slice(0, 6).map((j) => (
                  <div
                    key={j.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/advisor/repair-jobs/${j.id}`}
                          className="font-mono font-bold text-blue-600 hover:underline"
                        >
                          {j.job_number}
                        </Link>
                        <span className={statusBadgeClass(j.status)}>
                          {statusLabel(j.status)}
                        </span>
                      </div>
                      <div className="mt-1 font-bold text-slate-900">
                        {j.vehicle?.make} {j.vehicle?.model} ·{" "}
                        {j.vehicle?.plate_number}
                      </div>
                      <div className="mt-0.5 text-slate-500">
                        {j.appointment?.customer?.user?.name}
                        {j.estimate
                          ? ` · Est ${formatPeso(j.estimate.total_amount)}`
                          : ""}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      {["received", "inspection"].includes(j.status) &&
                        !j.estimate && (
                          <Link
                            href={`/advisor/repair-jobs/${j.id}/estimate`}
                            className="sf-primary rounded-lg px-3 py-1.5 text-xs font-bold"
                          >
                            Estimate →
                          </Link>
                        )}
                      <Link
                        href={`/advisor/repair-jobs/${j.id}`}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-blue-400"
                      >
                        Open hub →
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="sf-card mt-6 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Active jobs</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {openJobs.length} open {openJobs.length === 1 ? "record" : "records"} · showing the next {Math.min(3, openJobs.length)} actions
              </p>
            </div>
            <Link
              href="/advisor/repair-jobs"
              className="inline-flex items-center rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 shadow-2xs transition hover:border-blue-300 hover:text-blue-700"
            >
              + New job
            </Link>
          </div>

          {loading ? (
            <p className="mt-5 text-sm text-slate-500">Loading active jobs...</p>
          ) : openJobs.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
              No active repair jobs.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3">Job / Plate</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Service</th>
                    <th className="px-4 py-3">Mechanic</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Next action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {openJobs.slice(0, 3).map((j, index) => {
                    const nextAction =
                      j.status === "awaiting_approval"
                        ? {
                            label: "Review estimate →",
                            href: `/advisor/repair-jobs/${j.id}/estimate`,
                          }
                        : j.status === "on_hold"
                          ? {
                              label: "Review hold →",
                              href: `/advisor/repair-jobs/${j.id}`,
                            }
                          : ["received", "inspection"].includes(j.status) &&
                              !j.estimate
                            ? {
                                label: "Prepare estimate →",
                                href: `/advisor/repair-jobs/${j.id}/estimate`,
                              }
                            : j.status === "ready_for_pickup"
                              ? {
                                  label: "Complete delivery →",
                                  href: `/advisor/repair-jobs/${j.id}`,
                                }
                              : {
                                  label: "View job →",
                                  href: `/advisor/repair-jobs/${j.id}`,
                                };
                    return (
                      <tr
                        key={j.id}
                        className={
                          index === 0
                            ? "bg-[#EEF2FF]/75 transition hover:bg-[#EEF2FF]"
                            : "bg-white transition hover:bg-slate-50/70"
                        }
                      >
                        <td className="px-4 py-3.5 font-bold text-blue-600">
                          <Link
                            href={`/advisor/repair-jobs/${j.id}`}
                            className="hover:underline"
                          >
                            {j.job_number}
                            {j.vehicle?.plate_number
                              ? ` / ${j.vehicle.plate_number}`
                              : ""}
                          </Link>
                        </td>
                        <td className="px-4 py-3.5 font-medium text-slate-800">
                          {j.appointment?.customer?.user?.name || "—"}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">
                          {j.appointment?.service?.name || j.complaint || "—"}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">
                          {j.assigned_mechanic?.name || "Unassigned"}
                        </td>
                        <td className="px-4 py-3.5 font-medium text-slate-700">
                          {statusLabel(j.status)}
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-slate-800">
                          <Link
                            href={nextAction.href}
                            className="hover:text-blue-600 hover:underline"
                          >
                            {nextAction.label}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </StaffFrame>
  );
}

function KpiCard({
  label,
  value,
  tone,
  href,
}: {
  label: string;
  value: number;
  tone: "amber" | "blue" | "emerald" | "slate";
  href: string;
}) {
  const accent =
    tone === "amber"
      ? "text-amber-700"
      : tone === "emerald"
        ? "text-emerald-700"
        : tone === "blue"
          ? "text-blue-600"
          : "text-slate-900";
  return (
    <Link
      href={href}
      className="sf-card block p-5 transition hover:border-blue-300"
    >
      <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
        {label}
      </div>
      <div className={`mt-2 text-3xl font-extrabold ${accent}`}>{value}</div>
    </Link>
  );
}
