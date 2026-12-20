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
  age,
  closed,
  jobLink,
  needsArrival,
  shopDate,
  tasks,
} from "@/lib/advisor";
import { statusLabel } from "@/lib/workflow";
import { useReviewClock } from "@/components/CompletionEstimate";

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
    setError("");
    try {
      const workspace = await staffApi.staffWorkspace("dashboard");
      setAppointments(workspace.appointments || []);
      setJobs(workspace.jobs || []);
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to refresh live workshop data."));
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
      await staffApi.confirmAppointment(id, version);
      await load();
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to confirm booking."));
    } finally {
      setSavingId("");
    }
  };

  const now = useReviewClock();
  const [filter, setFilter] = useState("");
  const [page, changePage] = useState(1);
  const today = shopDate(new Date(now));
  const requests = appointments.filter(
    (a) => a.status === "requested" && Date.parse(a.start_at) > now,
  );
  const arrivals = appointments.filter(
    (a) => needsArrival(a) && shopDate(a.start_at) === today,
  );
  const active = jobs.filter((j) => !closed(j));
  const queue = useMemo(
    () =>
      jobs
        .filter((j) => !closed(j))
        .flatMap((j) => tasks(j, now))
        .sort(
          (a, b) =>
            a.priority - b.priority || (a.at || "").localeCompare(b.at || ""),
        ),
    [jobs, now],
  );
  const filtered = queue.filter((t) => !filter || t.title === filter);
  const pages = Math.max(1, Math.ceil(filtered.length / 7));
  const current = Math.min(page, pages);
  const cards = [
    ["Booking requests", requests.length, "appointments?queue=requested"],
    ["Arrivals today", arrivals.length, "appointments?queue=today"],
    ["Active repairs", active.length, "repair-jobs"],
    [
      "Ready for pickup",
      active.filter((j) => j.status === "ready_for_pickup").length,
      "quality?queue=ready_for_pickup",
    ],
  ] as const;
  if (!user) return <p className="p-8">Loading workspace…</p>;
  return (
    <StaffFrame role="advisor" active="Overview">
      <main className="sf-page space-y-6 p-4 pb-24 sm:p-7 xl:p-9">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="sf-kicker">
              {new Date(now).toLocaleDateString("en-PH", {
                weekday: "long",
                month: "long",
                day: "numeric",
                timeZone: "Asia/Manila",
              })}{" "}
              · Manila {live && " · Live"}
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Workshop overview
            </h1>
          </div>
          <Link
            className="sf-primary rounded-xl px-4 py-3 text-sm font-bold"
            href="/advisor/appointments?new=1"
          >
            ＋ New appointment
          </Link>
        </header>
        {error && (
          <p role="alert" className="text-red-700">
            {error} <button onClick={() => void load()}>Retry</button>
          </p>
        )}
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {cards.map(([label, count, path]) => (
            <Link
              key={label}
              className="sf-card group p-4 hover:border-blue-400"
              href={"/advisor/" + path}
            >
              <div className="text-xs font-semibold text-slate-600">
                {label}
              </div>
              <div className="mt-2 flex items-center justify-between text-3xl font-bold">
                {loading ? "…" : count}
                <span className="text-lg text-blue-600">↗</span>
              </div>
            </Link>
          ))}
        </div>
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">
          <section className="sf-card min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 p-5">
              <h2 className="text-lg font-bold">
                Needs your attention · {queue.length}
              </h2>
              <select
                className="sf-input max-w-full p-2 text-sm"
                aria-label="Filter tasks"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  changePage(1);
                }}
              >
                <option value="">All tasks</option>
                {Array.from(
                  new Set([
                    ...queue.map((t) => t.title),
                    ...(filter ? [filter] : []),
                  ]),
                ).map((k) => (
                  <option key={k} value={k}>
                    {k} ({queue.filter((t) => t.title === k).length})
                  </option>
                ))}
              </select>
            </div>
            {!filtered.length && (
              <p className="border-t border-slate-100 p-6 text-sm text-slate-500">
                {loading
                  ? "Loading jobs…"
                  : error
                    ? "Queue unavailable"
                    : "No outstanding tasks in this view."}
              </p>
            )}
            {filtered
              .slice((current - 1) * 7, current * 7)
              .map(({ job, title, target, priority, at }) => (
                <Link
                  key={job.id + title}
                  href={jobLink(job.id, target)}
                  className="flex items-center gap-3 border-t border-slate-100 px-5 py-4 hover:bg-blue-50"
                >
                  <span
                    className={
                      "h-10 w-1 shrink-0 rounded " +
                      ["bg-red-500", "bg-amber-400", "bg-blue-500"][priority]
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold">{title}</div>
                    <div className="mt-1 break-words text-xs text-slate-600">
                      {job.job_number} · {job.vehicle?.plate_number} ·{" "}
                      {job.vehicle?.make} {job.vehicle?.model}
                    </div>
                  </div>
                  <span className="text-right text-xs text-slate-500">
                    {age(at, now)}
                    <b className="mt-1 block text-blue-700">Open →</b>
                  </span>
                </Link>
              ))}
            {pages > 1 && (
              <div className="flex justify-between border-t border-slate-100 p-4 text-sm">
                <button
                  disabled={current === 1}
                  onClick={() => changePage(current - 1)}
                >
                  Previous
                </button>
                {current} / {pages}
                <button
                  disabled={current === pages}
                  onClick={() => changePage(current + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </section>
          <aside className="space-y-5">
            {(
              [
                ["Today's arrivals", arrivals, "today"],
                ["Booking requests", requests, "requested"],
              ] as const
            ).map(([label, list, key]) => {
              const rows = list;
              return (
                <section key={String(key)} className="sf-card p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-bold">{String(label)}</h2>
                    <Link
                      href={"/advisor/appointments?queue=" + key}
                      className="text-xs font-bold text-blue-700"
                    >
                      View all →
                    </Link>
                  </div>
                  {!rows.length && (
                    <p className="mt-3 text-sm text-slate-500">
                      {loading ? "Loading…" : "Queue clear"}
                    </p>
                  )}
                  {rows.slice(0, 4).map((a) => (
                    <div
                      key={a.id}
                      className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm"
                    >
                      <Link
                        className="hover:text-blue-700"
                        href={
                          "/advisor/appointments?queue=" + key + "&id=" + a.id
                        }
                      >
                        <b>{a.customer?.user?.name}</b>
                        <div className="text-xs text-slate-600">
                          {a.vehicle?.plate_number} ·{" "}
                          {new Date(a.start_at).toLocaleString("en-PH", {
                            timeZone: "Asia/Manila",
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </div>
                      </Link>
                      {key === "requested" && (
                        <button
                          disabled={!!savingId}
                          className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700"
                          onClick={() =>
                            void confirmRequest(a.id, a.updated_at)
                          }
                        >
                          {savingId === a.id ? "Saving…" : "Confirm"}
                        </button>
                      )}
                    </div>
                  ))}
                </section>
              );
            })}
            <section className="sf-card p-5">
              <h2 className="mb-3 font-bold">Workshop stages</h2>
              {Array.from(new Set(active.map((j) => j.status))).map(
                (status) => (
                  <Link
                    className="flex justify-between py-1.5 text-sm hover:text-blue-700"
                    key={status}
                    href={"/advisor/repair-jobs?stage=" + status}
                  >
                    {statusLabel(status)}
                    <b>{active.filter((j) => j.status === status).length}</b>
                  </Link>
                ),
              )}
            </section>
          </aside>
        </div>
      </main>
    </StaffFrame>
  );
}
