"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import StaffFrame from "@/components/StaffFrame";

const labels: Record<string, string> = {
  received: "Received",
  inspection: "Inspection",
  awaiting_approval: "Awaiting approval",
  scheduled: "Scheduled",
  in_progress: "In progress",
  quality_check: "Quality check",
  ready_for_pickup: "Ready for pickup",
  delivered: "Delivered",
  on_hold: "On hold",
  cancelled: "Cancelled",
};
const closed = ["delivered", "cancelled"];

export default function AdminMechanics() {
  const [mechanics, setMechanics] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [draftMechanic, setDraftMechanic] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pageSize = 5;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setError("");
      const [m, j] = await Promise.all([
        staffApi.mechanics(),
        staffApi.repairJobs(),
      ]);
      setMechanics(m);
      setJobs(j);
      setSelectedId(
        (current) =>
          current ||
          j.find(
            (job: any) =>
              job.assigned_mechanic_id && !closed.includes(job.status),
          )?.id ||
          "",
      );
    } catch (e: any) {
      setError(
        e?.response?.data?.message || "Unable to load mechanic workloads.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const openJobs = jobs.filter((job) => !closed.includes(job.status));
  const assignedJobs = openJobs.filter((job) => job.assigned_mechanic_id);
  const selectedJob =
    jobs.find((job) => job.id === selectedId) || assignedJobs[0];
  const selectedMechanicId =
    draftMechanic || selectedJob?.assigned_mechanic_id || "";
  const paginatedJobs = assignedJobs.slice(
    (page - 1) * pageSize,
    page * pageSize,
  );
  const pageCount = Math.max(1, Math.ceil(assignedJobs.length / pageSize));
  useEffect(() => {
    setPage((current) => Math.min(current, pageCount));
  }, [pageCount]);

  const saveAssignment = async () => {
    if (!selectedJob || !selectedMechanicId) return;
    setSaving(true);
    setError("");
    try {
      await staffApi.assignRepairJob(selectedJob.id, selectedMechanicId);
      setDraftMechanic("");
      await load();
    } catch (e: any) {
      setError(e?.response?.data?.message || "Unable to save assignment.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <StaffFrame role="admin" active="Mechanics">
      <main className="sf-page min-h-full bg-[#f3f8fc] p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="sf-kicker">A07 / owner operations</div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Job assignments & workloads
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Match work to skills, protect schedules and keep approval gates
              intact.
            </p>
          </div>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold"
          >
            {loading ? "Refreshing..." : "Refresh data"}
          </button>
        </div>
        {error && (
          <div className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}
        <section className="mt-7 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {mechanics.map((mechanic) => {
            const active = openJobs.filter(
              (job) => job.assigned_mechanic_id === mechanic.id,
            );
            const pending = active.filter((job) =>
              ["received", "inspection", "awaiting_approval"].includes(
                job.status,
              ),
            ).length;
            const current = active[0];
            return (
              <div key={mechanic.id} className="sf-card p-5">
                <h2 className="font-bold text-slate-800">{mechanic.name}</h2>
                <p className="mt-1 text-xs text-slate-500">
                  {current?.appointment?.service?.name ||
                    "General service workload"}
                </p>
                <span className="sf-status sf-status-success mt-4 inline-flex">
                  {current ? `Busy Â· ${labels[current.status]}` : "Available"}
                </span>
                <div className="mt-4 space-y-2 text-xs">
                  <Detail
                    label="Active load"
                    value={`${active.length} assigned Â· ${pending} awaiting approval`}
                  />
                  <Detail label="Email" value={mechanic.email} />
                </div>
              </div>
            );
          })}
        </section>
        <section className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,.75fr)]">
          <div className="sf-card overflow-hidden">
            <div className="p-5">
              <h2 className="text-sm font-bold">Assigned repair jobs</h2>
              <p className="mt-1 text-xs text-slate-500">
                {assignedJobs.length} assigned open records Â· job numbers are
                live database records.
              </p>
            </div>
            <div className="hidden grid-cols-[1.3fr_1fr_1fr_150px] gap-3 bg-slate-50 px-5 py-3 text-xs font-bold text-slate-500 md:grid">
              <span>JOB / VEHICLE</span>
              <span>MECHANIC</span>
              <span>WORK SLOT</span>
              <span>CURRENT STATUS</span>
            </div>
            {loading ? (
              <div className="p-8 text-sm text-slate-500">
                Loading workloads...
              </div>
            ) : paginatedJobs.length === 0 ? (
              <div className="p-8 text-sm text-slate-500">
                No assigned open repair jobs.
              </div>
            ) : (
              paginatedJobs.map((job) => (
                <button
                  type="button"
                  key={job.id}
                  onClick={() => {
                    setSelectedId(job.id);
                    setDraftMechanic("");
                  }}
                  className={`grid w-full grid-cols-1 gap-2 border-t border-slate-100 px-5 py-4 text-left text-xs md:grid-cols-[1.3fr_1fr_1fr_150px] md:items-center ${selectedJob?.id === job.id ? "bg-blue-50" : "bg-white"} hover:bg-blue-50`}
                >
                  <span className="font-bold text-blue-600">
                    {job.job_number}
                    <small className="mt-1 block text-slate-500">
                      {job.vehicle?.make} {job.vehicle?.model} Â·{" "}
                      {job.vehicle?.plate_number}
                    </small>
                  </span>
                  <span>{job.assigned_mechanic?.name || "Unassigned"}</span>
                  <span>
                    {job.appointment
                      ? new Date(job.appointment.start_at).toLocaleTimeString(
                          [],
                          { hour: "2-digit", minute: "2-digit" },
                        )
                      : "No slot"}
                  </span>
                  <span className="sf-status">
                    {labels[job.status] || job.status}
                  </span>
                </button>
              ))
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs">
              <span className="text-slate-500">
                Showing {assignedJobs.length ? (page - 1) * pageSize + 1 : 0}â€“
                {Math.min(page * pageSize, assignedJobs.length)} of{" "}
                {assignedJobs.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  className="rounded border border-slate-200 bg-white px-3 py-1.5 font-bold disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="rounded bg-blue-600 px-3 py-1.5 font-bold text-white">
                  Page {page} of {pageCount}
                </span>
                <button
                  type="button"
                  disabled={page >= pageCount}
                  onClick={() =>
                    setPage((value) => Math.min(pageCount, value + 1))
                  }
                  className="rounded border border-slate-200 bg-white px-3 py-1.5 font-bold disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
          <aside className="space-y-5">
            <div className="sf-card p-5">
              <h2 className="text-lg font-bold">Plan selected job</h2>
              <p className="mt-1 text-xs text-slate-500">
                Draft changes Â· current assignment is kept until saved.
              </p>
              {selectedJob ? (
                <>
                  <div className="mt-5 space-y-3 text-xs">
                    <Detail label="Job" value={selectedJob.job_number} />
                    <Detail
                      label="Status"
                      value={labels[selectedJob.status] || selectedJob.status}
                    />
                    <Detail
                      label="Vehicle"
                      value={`${selectedJob.vehicle?.make || ""} ${selectedJob.vehicle?.model || ""} Â· ${selectedJob.vehicle?.plate_number || ""}`}
                    />
                  </div>
                  <label className="mt-5 block text-xs font-bold text-slate-600">
                    Assigned mechanic
                    <select
                      value={selectedMechanicId}
                      onChange={(e) => setDraftMechanic(e.target.value)}
                      className="sf-input mt-2 w-full p-3 text-sm"
                    >
                      <option value="">Choose mechanic</option>
                      {mechanics.map((mechanic) => (
                        <option key={mechanic.id} value={mechanic.id}>
                          {mechanic.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="mt-4 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-700">
                    Assignment changes notify the mechanic and are audited.
                  </div>
                  <button
                    type="button"
                    disabled={saving || !selectedMechanicId}
                    onClick={saveAssignment}
                    className="sf-primary mt-4 w-full rounded-lg px-3 py-2.5 text-xs font-bold"
                  >
                    {saving ? "Saving assignment..." : "Save assignment plan"}
                  </button>
                  <a
                    href="/admin/repair-jobs"
                    className="mt-2 block rounded-lg border border-slate-200 px-3 py-2.5 text-center text-xs font-bold"
                  >
                    Open repair jobs â†’
                  </a>
                </>
              ) : (
                <p className="mt-5 text-sm text-slate-500">
                  Select an assigned job to plan its workload.
                </p>
              )}
            </div>
            <div className="sf-card p-5">
              <h2 className="text-sm font-bold">Other open job stages</h2>
              <p className="mt-1 text-xs text-slate-500">
                {
                  jobs.filter(
                    (job) =>
                      !job.assigned_mechanic_id && !closed.includes(job.status),
                  ).length
                }{" "}
                additional records Â· no active mechanic allocation.
              </p>
              <div className="mt-4 space-y-3">
                {jobs
                  .filter(
                    (job) =>
                      !job.assigned_mechanic_id && !closed.includes(job.status),
                  )
                  .slice(0, 5)
                  .map((job) => (
                    <div
                      key={job.id}
                      className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs"
                    >
                      <b className="text-blue-600">{job.job_number}</b>
                      <span>{labels[job.status] || job.status}</span>
                    </div>
                  ))}
              </div>
            </div>
          </aside>
        </section>
        <div className="mt-5 rounded-lg border border-blue-100 bg-blue-50 p-4 text-xs text-blue-700">
          Mechanics record findings, start approved assigned work, pause with a
          reason, resume when allowed, and submit completed work for Quality
          Check. Admin assignment does not bypass estimate approval.
        </div>
      </main>
    </StaffFrame>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-slate-500">{label}</span>
      <b className="text-right text-slate-800">{value}</b>
    </div>
  );
}
