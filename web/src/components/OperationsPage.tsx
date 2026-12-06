"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import StaffFrame from "@/components/StaffFrame";

const labels: Record<string, string> = {
  requested: "Requested",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  received: "Received",
  inspection: "Inspection",
  awaiting_approval: "Awaiting approval",
  scheduled: "Scheduled",
  in_progress: "In progress",
  quality_check: "Quality check",
  ready_for_pickup: "Ready for pickup",
  delivered: "Delivered",
  on_hold: "On hold",
};
type Kind =
  | "appointments"
  | "jobs"
  | "mechanics"
  | "customers"
  | "estimates"
  | "quality";

type Props = {
  role: "admin" | "advisor";
  active: string;
  kind: Kind;
  title: string;
  description: string;
};

export default function OperationsPage({
  role,
  active,
  kind,
  title,
  description,
}: Props) {
  const [data, setData] = useState<any>({
    appointments: [],
    jobs: [],
    mechanics: [],
    customers: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await staffApi.staffWorkspace());
    } catch (e: any) {
      setError(
        e?.response?.data?.message || "Unable to load live operations data.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const action = async (fn: () => Promise<any>) => {
    try {
      await fn();
      await load();
    } catch (e: any) {
      setError(e?.response?.data?.message || "Action failed.");
    }
  };
  const rows = useMemo(
    () =>
      kind === "appointments"
        ? data.appointments
        : kind === "jobs" || kind === "estimates" || kind === "quality"
          ? data.jobs.filter((j: any) =>
              kind === "estimates"
                ? Boolean(j.estimate)
                : kind === "quality"
                  ? ["quality_check", "ready_for_pickup", "delivered"].includes(
                      j.status,
                    )
                  : true,
            )
          : kind === "mechanics"
            ? data.mechanics
            : data.customers,
    [data, kind],
  );
  return (
    <StaffFrame role={role} active={active}>
      <main className="sf-page p-5 lg:p-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="sf-kicker">
              {role === "admin" ? "A" : "W"} / {active}
            </div>
            <h1 className="mt-2 text-3xl font-bold">{title}</h1>
            <p className="mt-1 text-sm text-slate-500">{description}</p>
          </div>
          <button
            onClick={load}
            disabled={loading}
            className="sf-primary rounded-lg px-4 py-2 text-xs font-bold"
          >
            {loading ? "Refreshing..." : "Refresh data"}
          </button>
        </div>
        {error && (
          <div className="mt-6 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}
        <section className="sf-card mt-8 overflow-x-auto">
          <div className="min-w-0">
            {kind === "appointments" && (
              <>
                <div className="sf-table-head hidden grid-cols-[150px_1.4fr_1fr_130px_190px] gap-3 p-4 md:grid">
                  <span>DATE / TIME</span>
                  <span>CUSTOMER / VEHICLE</span>
                  <span>SERVICE</span>
                  <span>STATUS</span>
                  <span>ACTIONS</span>
                </div>
                {rows.map((a: any) => (
                  <div
                    key={a.id}
                    className="grid grid-cols-1 items-center gap-3 border-t border-slate-100 p-4 text-xs md:grid-cols-[150px_1.4fr_1fr_130px_190px]"
                  >
                    <span className="font-semibold text-blue-600">
                      {new Date(a.start_at).toLocaleString()}
                    </span>
                    <span>
                      <b>{a.customer?.user?.name || "Customer"}</b>
                      <small className="block text-slate-500">
                        {a.vehicle?.make} {a.vehicle?.model} ·{" "}
                        {a.vehicle?.plate_number}
                      </small>
                    </span>
                    <span>{a.service?.name || "Service"}</span>
                    <span className="sf-status">
                      {labels[a.status] || a.status}
                    </span>
                    <span className="flex flex-wrap gap-2">
                      {a.status === "requested" && (
                        <button
                          onClick={() =>
                            action(() => staffApi.confirmAppointment(a.id))
                          }
                          className="sf-primary rounded px-2 py-1 text-[11px] font-bold"
                        >
                          Confirm
                        </button>
                      )}
                      {["requested", "confirmed"].includes(a.status) && (
                        <button
                          onClick={() =>
                            action(() => staffApi.cancelAppointment(a.id))
                          }
                          className="rounded border border-slate-200 px-2 py-1 text-[11px]"
                        >
                          Cancel
                        </button>
                      )}
                    </span>
                  </div>
                ))}
              </>
            )}
            {(kind === "jobs" ||
              kind === "estimates" ||
              kind === "quality") && (
              <>
                <div className="sf-table-head hidden grid-cols-[130px_1.4fr_1fr_150px_210px] gap-3 p-4 md:grid">
                  <span>JOB</span>
                  <span>VEHICLE / CUSTOMER</span>
                  <span>MECHANIC</span>
                  <span>STATUS</span>
                  <span>WORKFLOW</span>
                </div>
                {rows.map((j: any) => (
                  <div
                    key={j.id}
                    className="grid grid-cols-1 items-center gap-3 border-t border-slate-100 p-4 text-xs md:grid-cols-[130px_1.4fr_1fr_150px_210px]"
                  >
                    <span className="font-mono font-bold text-blue-600">
                      {j.job_number}
                    </span>
                    <span>
                      <b>
                        {j.vehicle?.make} {j.vehicle?.model}
                      </b>
                      <small className="block text-slate-500">
                        {j.appointment?.customer?.user?.name} ·{" "}
                        {j.vehicle?.plate_number}
                      </small>
                    </span>
                    <span>
                      {j.assigned_mechanic?.name || (
                        <select
                          className="sf-input p-2 text-xs"
                          defaultValue=""
                          onChange={(e) =>
                            e.target.value &&
                            action(() =>
                              staffApi.assignRepairJob(j.id, e.target.value),
                            )
                          }
                        >
                          <option value="">Assign mechanic</option>
                          {data.mechanics.map((m: any) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </span>
                    <span className="sf-status">
                      {labels[j.status] || j.status}
                    </span>
                    <span className="text-slate-500">
                      {j.estimate
                        ? `Estimate ₱${Number(j.estimate.total_amount).toLocaleString()} · ${j.estimate.status}`
                        : "No estimate prepared"}
                      {j.inspection_report?.status === "submitted" && (
                        <a
                          className="mt-1 block font-bold text-emerald-700"
                          href={`/advisor/repair-jobs/${j.id}/inspection`}
                        >
                          View inspection report →
                        </a>
                      )}
                      <a
                        className="mt-1 block font-bold text-blue-600"
                        href={`${role === "admin" ? "/admin/dashboard" : "/advisor/dashboard"}#repair-jobs`}
                      >
                        Open workflow →
                      </a>
                    </span>
                  </div>
                ))}
              </>
            )}
            {kind === "mechanics" && (
              <>
                <div className="sf-table-head hidden grid-cols-[1.5fr_1.5fr_1fr] gap-3 p-4 md:grid">
                  <span>MECHANIC</span>
                  <span>CONTACT</span>
                  <span>ACTIVE JOBS</span>
                </div>
                {rows.map((m: any) => (
                  <div
                    key={m.id}
                    className="grid grid-cols-1 gap-3 border-t border-slate-100 p-4 text-xs md:grid-cols-[1.5fr_1.5fr_1fr]"
                  >
                    <span>
                      <b>{m.name}</b>
                      <small className="block text-slate-500">
                        Mechanic account
                      </small>
                    </span>
                    <span>{m.email}</span>
                    <span className="sf-status">
                      {
                        data.jobs.filter(
                          (j: any) =>
                            j.assigned_mechanic_id === m.id &&
                            !["delivered", "cancelled"].includes(j.status),
                        ).length
                      }{" "}
                      active jobs
                    </span>
                  </div>
                ))}
              </>
            )}
            {kind === "customers" && (
              <>
                <div className="sf-table-head hidden grid-cols-[1.4fr_1.5fr_1fr_1fr] gap-3 p-4 md:grid">
                  <span>CUSTOMER</span>
                  <span>CONTACT</span>
                  <span>VEHICLES</span>
                  <span>ACCOUNT</span>
                </div>
                {rows.map((c: any) => (
                  <div
                    key={c.id}
                    className="grid grid-cols-1 gap-3 border-t border-slate-100 p-4 text-xs md:grid-cols-[1.4fr_1.5fr_1fr_1fr]"
                  >
                    <span>
                      <b>{c.user?.name || c.name}</b>
                    </span>
                    <span>
                      {c.user?.email || c.email}
                      <small className="block text-slate-500">
                        {c.phone || c.user?.phone || "No phone recorded"}
                      </small>
                    </span>
                    <span>{c.vehicles?.length ?? 0} registered</span>
                    <span className="sf-status">Active profile</span>
                  </div>
                ))}
              </>
            )}
            {!loading && rows.length === 0 && (
              <div className="p-8 text-sm text-slate-500">
                No records found for this workspace.
              </div>
            )}
          </div>
        </section>
      </main>
    </StaffFrame>
  );
}
