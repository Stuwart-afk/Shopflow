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
const statusClass = (status: string) =>
  ["received", "inspection"].includes(status)
    ? "sf-status sf-status-warning"
    : status === "delivered"
      ? "sf-status sf-status-success"
      : "sf-status";

export default function AdminRepairJobs() {
  const [appointments, setAppointments] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [mechanics, setMechanics] = useState<any[]>([]);
  const [selectedAppointmentId, setSelectedAppointmentId] = useState("");
  const [selectedJobId, setSelectedJobId] = useState("");
  const [complaint, setComplaint] = useState("");
  const [odometer, setOdometer] = useState("");
  const [mechanicId, setMechanicId] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pageSize = 8;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setError("");
      const [a, j, m] = await Promise.all([
        staffApi.appointments(),
        staffApi.repairJobs(),
        staffApi.mechanics(),
      ]);
      setAppointments(a);
      setJobs(j);
      setMechanics(m);
      setSelectedJobId((current) => current || j[0]?.id || "");
      setSelectedAppointmentId(
        (current) =>
          current ||
          a.find(
            (item: any) =>
              item.status === "confirmed" &&
              !j.some((job: any) => job.appointment_id === item.id),
          )?.id ||
          "",
      );
    } catch (e: any) {
      setError(e?.response?.data?.message || "Unable to load repair jobs.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const jobsByAppointment = useMemo(
    () => new Set(jobs.map((job) => job.appointment_id)),
    [jobs],
  );
  const availableAppointments = appointments.filter(
    (item) => item.status === "confirmed" && !jobsByAppointment.has(item.id),
  );
  const selectedAppointment =
    appointments.find((item) => item.id === selectedAppointmentId) ||
    availableAppointments[0];
  const selectedJob = jobs.find((item) => item.id === selectedJobId) || jobs[0];
  const filteredJobs = jobs.filter((job) => {
    const haystack =
      `${job.job_number} ${job.vehicle?.plate_number || ""} ${job.vehicle?.make || ""} ${job.vehicle?.model || ""} ${job.appointment?.customer?.user?.name || ""}`.toLowerCase();
    return (
      (statusFilter === "all" || job.status === statusFilter) &&
      haystack.includes(search.toLowerCase())
    );
  });
  const pageCount = Math.max(1, Math.ceil(filteredJobs.length / pageSize));
  const paginatedJobs = filteredJobs.slice(
    (page - 1) * pageSize,
    page * pageSize,
  );
  useEffect(() => {
    setPage((current) => Math.min(current, pageCount));
  }, [pageCount]);

  const createJob = async () => {
    if (!selectedAppointment || !complaint.trim()) return;
    setSaving(true);
    setError("");
    try {
      const created = await staffApi.createRepairJob({
        appointment_id: selectedAppointment.id,
        complaint: complaint.trim(),
        odometer_reading: odometer ? Number(odometer) : undefined,
        assigned_mechanic_id: mechanicId || undefined,
      });
      setComplaint("");
      setOdometer("");
      setMechanicId("");
      setSelectedJobId(created.id);
      await load();
    } catch (e: any) {
      setError(e?.response?.data?.message || "Unable to create repair job.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <StaffFrame role="admin" active="Repair jobs">
      <main className="sf-page min-h-full bg-[#f3f8fc] p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="sf-kicker">A06 / owner operations</div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Create digital repair job
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              New intake · Review customer concerns and vehicle details before
              creating the job card.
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
        <div className="mt-6 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-700">
          New job preview: linked appointment data is read from the live
          database. A confirmed appointment can only create one repair job.
        </div>
        <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,.75fr)]">
          <div className="space-y-5">
            <div className="sf-card p-5">
              <h2 className="text-sm font-bold">
                Appointment, customer & vehicle
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                The linked appointment provides the customer and vehicle source
                of truth.
              </p>
              <label className="mt-5 block text-xs font-bold text-slate-600">
                Linked appointment *
                <select
                  value={selectedAppointment?.id || ""}
                  onChange={(e) => setSelectedAppointmentId(e.target.value)}
                  className="sf-input mt-2 w-full p-3 text-sm"
                >
                  <option value="">Choose confirmed appointment</option>
                  {availableAppointments.map((item) => (
                    <option key={item.id} value={item.id}>
                      AP-{item.id.slice(0, 8).toUpperCase()} ·{" "}
                      {new Date(item.start_at).toLocaleString()} ·{" "}
                      {item.customer?.user?.name || "Customer"}
                    </option>
                  ))}
                </select>
              </label>
              {selectedAppointment && (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <Detail
                    label="Customer"
                    value={
                      selectedAppointment.customer?.user?.name || "Customer"
                    }
                  />
                  <Detail
                    label="Contact"
                    value={
                      selectedAppointment.customer?.user?.email || "No email"
                    }
                  />
                  <Detail
                    label="Vehicle"
                    value={`${selectedAppointment.vehicle?.year || ""} ${selectedAppointment.vehicle?.make || ""} ${selectedAppointment.vehicle?.model || ""}`}
                  />
                  <Detail
                    label="Plate"
                    value={
                      selectedAppointment.vehicle?.plate_number ||
                      "Not recorded"
                    }
                  />
                </div>
              )}
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <label className="text-xs font-bold text-slate-600">
                  Odometer *
                  <input
                    required
                    type="number"
                    min="0"
                    value={odometer}
                    onChange={(e) => setOdometer(e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                    placeholder="62,410 km"
                  />
                </label>
                <label className="text-xs font-bold text-slate-600">
                  Received at
                  <input
                    readOnly
                    value={
                      selectedAppointment
                        ? new Date(
                            selectedAppointment.start_at,
                          ).toLocaleString()
                        : "Select appointment"
                    }
                    className="sf-input mt-2 w-full p-3 text-sm"
                  />
                </label>
              </div>
            </div>
            <div className="sf-card p-5">
              <h2 className="text-sm font-bold">
                Complaint & requested service
              </h2>
              <label className="mt-5 block text-xs font-bold text-slate-600">
                Customer complaint *
                <textarea
                  required
                  rows={5}
                  value={complaint}
                  onChange={(e) => setComplaint(e.target.value)}
                  className="sf-input mt-2 w-full p-3 text-sm"
                  placeholder="Describe the customer concern and requested work..."
                />
              </label>
              {selectedAppointment && (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <Detail
                    label="Service"
                    value={
                      selectedAppointment.service?.name || "Service appointment"
                    }
                  />
                  <Detail
                    label="Estimated inspection slot"
                    value={`${selectedAppointment.service?.estimated_duration_minutes || "—"} minutes · from catalog`}
                  />
                </div>
              )}
              <p className="mt-4 text-[11px] text-slate-500">
                Preliminary intake observations only. The mechanic records the
                inspection findings after assignment.
              </p>
            </div>
            <div className="sf-card p-5">
              <h2 className="text-sm font-bold">
                Initial status & optional assignment
              </h2>
              <div className="mt-5 grid gap-3 md:grid-cols-2">
                <Detail label="Initial status" value="Received · system-set" />
                <label className="text-xs font-bold text-slate-600">
                  Assigned mechanic (optional)
                  <select
                    value={mechanicId}
                    onChange={(e) => setMechanicId(e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                  >
                    <option value="">Unassigned</option>
                    {mechanics.map((mechanic) => (
                      <option key={mechanic.id} value={mechanic.id}>
                        {mechanic.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="mt-4 text-[11px] text-slate-500">
                Assigning does not skip inspection or estimate approval.
              </p>
            </div>
          </div>
          <aside className="space-y-5">
            <div className="sf-card p-5">
              <h2 className="text-lg font-bold">Job card preview</h2>
              <p className="mt-1 text-xs text-slate-500">
                New record · number generated by the backend
              </p>
              <div className="mt-4 space-y-3 text-xs">
                <Detail label="Status on create" value="Received" />
                <Detail
                  label="Customer"
                  value={
                    selectedAppointment?.customer?.user?.name ||
                    "Choose appointment"
                  }
                />
                <Detail
                  label="Vehicle"
                  value={
                    selectedAppointment?.vehicle?.plate_number ||
                    "Choose appointment"
                  }
                />
                <Detail
                  label="Appointment"
                  value={
                    selectedAppointment
                      ? `AP-${selectedAppointment.id.slice(0, 8).toUpperCase()}`
                      : "—"
                  }
                />
                <Detail
                  label="Requested service"
                  value={selectedAppointment?.service?.name || "—"}
                />
                <Detail
                  label="Mechanic"
                  value={
                    mechanics.find((item) => item.id === mechanicId)?.name ||
                    "Unassigned"
                  }
                />
              </div>
              <div className="mt-5 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-700">
                Required fields complete when a confirmed appointment, odometer,
                and complaint are provided.
              </div>
              <button
                type="button"
                disabled={
                  saving ||
                  !selectedAppointment ||
                  !complaint.trim() ||
                  !odometer
                }
                onClick={createJob}
                className="sf-primary mt-4 w-full rounded-lg px-3 py-2.5 text-xs font-bold"
              >
                {saving ? "Creating repair job..." : "Create repair job"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setComplaint("");
                  setOdometer("");
                  setMechanicId("");
                }}
                className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-bold"
              >
                Clear draft
              </button>
              <p className="mt-4 text-[11px] leading-5 text-slate-500">
                Create records the Received event and creates a customer-visible
                job. Draft values are not saved.
              </p>
            </div>
            <div className="rounded-lg border border-amber-100 bg-amber-50 p-4 text-xs text-amber-800">
              Extra repairs require a versioned estimate and customer approval.
              No repair work is authorized by this intake form.
            </div>
          </aside>
        </section>
        <section className="sf-card mt-7 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <h2 className="text-sm font-bold">Existing repair jobs</h2>
              <p className="mt-1 text-xs text-slate-500">
                Live records · paginate and filter job cards after intake.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                aria-label="Search repair jobs"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="sf-input p-2.5 text-xs"
                placeholder="Search job, plate or customer"
              />
              <select
                aria-label="Filter repair job status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="sf-input p-2.5 text-xs"
              >
                <option value="all">All statuses</option>
                {Object.entries(labels).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="hidden grid-cols-[140px_1.4fr_1fr_150px] gap-3 bg-slate-50 px-5 py-3 text-[10px] font-bold text-slate-500 md:grid">
            <span>JOB</span>
            <span>VEHICLE / CUSTOMER</span>
            <span>MECHANIC</span>
            <span>STATUS</span>
          </div>
          {loading ? (
            <div className="p-8 text-sm text-slate-500">
              Loading repair jobs...
            </div>
          ) : paginatedJobs.length === 0 ? (
            <div className="p-8 text-sm text-slate-500">
              No repair jobs match the selected filters.
            </div>
          ) : (
            paginatedJobs.map((job) => (
              <button
                type="button"
                key={job.id}
                onClick={() => setSelectedJobId(job.id)}
                className={`grid w-full grid-cols-1 gap-2 border-t border-slate-100 px-5 py-4 text-left text-xs md:grid-cols-[140px_1.4fr_1fr_150px] md:items-center ${selectedJob?.id === job.id ? "bg-blue-50" : "bg-white"} hover:bg-blue-50`}
              >
                <span className="font-mono font-bold text-blue-600">
                  {job.job_number}
                </span>
                <span>
                  <b>
                    {job.vehicle?.make} {job.vehicle?.model}
                  </b>
                  <small className="mt-1 block text-slate-500">
                    {job.vehicle?.plate_number} ·{" "}
                    {job.appointment?.customer?.user?.name || "Customer"}
                  </small>
                </span>
                <span>{job.assigned_mechanic?.name || "Unassigned"}</span>
                <span className={statusClass(job.status)}>
                  {labels[job.status] || job.status}
                </span>
              </button>
            ))
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs">
            <span className="text-slate-500">
              Showing {filteredJobs.length ? (page - 1) * pageSize + 1 : 0}–
              {Math.min(page * pageSize, filteredJobs.length)} of{" "}
              {filteredJobs.length}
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
        </section>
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
