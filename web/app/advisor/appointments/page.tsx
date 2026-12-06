"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import StaffFrame from "@/components/StaffFrame";

const labels: Record<string, string> = {
  requested: "Requested",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};
type ModalKind = "review" | "reschedule" | "cancel" | "job" | null;
const dateKey = (value: Date | string) => {
  const date = typeof value === "string" ? new Date(value) : value;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

export default function AdvisorAppointments() {
  const [appointments, setAppointments] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<any>(null);
  const [modal, setModal] = useState<ModalKind>(null);
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [complaint, setComplaint] = useState("");
  const [odometer, setOdometer] = useState("");
  const [saving, setSaving] = useState(false);
  const [dateFilter, setDateFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<string[]>([
    "requested",
    "confirmed",
  ]);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setError("");
      const [appointmentData, jobData] = await Promise.all([
        staffApi.appointments(),
        staffApi.repairJobs(),
      ]);
      setAppointments(appointmentData);
      setJobs(jobData);
    } catch (e: any) {
      setError(e?.response?.data?.message || "Unable to load appointments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setDateFilter(dateKey(new Date()));
    load();
  }, [load]);

  const openReview = (appointment: any) => {
    setSelected(appointment);
    setModal("review");
  };
  const openReschedule = () => {
    if (!selected) return;
    const current = new Date(selected.start_at);
    const offset = current.getTimezoneOffset();
    setDate(
      new Date(current.getTime() - offset * 60000).toISOString().slice(0, 16),
    );
    setModal("reschedule");
  };
  const openCancel = () => {
    setReason("");
    setModal("cancel");
  };
  const openJob = () => {
    setComplaint(selected?.notes || "");
    setOdometer("");
    setModal("job");
  };

  const run = async (fn: () => Promise<any>) => {
    setSaving(true);
    try {
      await fn();
      setModal(null);
      setSelected(null);
      await load();
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || "Action failed.");
    } finally {
      setSaving(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    if (modal === "reschedule") {
      if (!date) return setError("Choose a new date and time.");
      await run(() =>
        staffApi.rescheduleAppointment(
          selected.id,
          new Date(date).toISOString(),
        ),
      );
    }
    if (modal === "cancel") {
      if (!reason.trim()) return setError("Enter a reason for cancellation.");
      await run(() => staffApi.cancelAppointment(selected.id, reason.trim()));
    }
    if (modal === "job") {
      if (!complaint.trim())
        return setError(
          "Enter the customer concern before creating the repair job.",
        );
      const reading = odometer.trim() ? Number(odometer) : undefined;
      if (reading !== undefined && (!Number.isInteger(reading) || reading < 0))
        return setError(
          "Odometer reading must be a non-negative whole number.",
        );
      await run(() =>
        staffApi.createRepairJob({
          appointment_id: selected.id,
          complaint: complaint.trim(),
          odometer_reading: reading,
        }),
      );
    }
  };
  const selectedJob = selected
    ? jobs.find((job) => job.appointment_id === selected.id)
    : null;
  const filteredAppointments = useMemo(
    () =>
      appointments.filter(
        (appointment) =>
          (!dateFilter || dateKey(appointment.start_at) === dateFilter) &&
          statusFilter.includes(appointment.status),
      ),
    [appointments, dateFilter, statusFilter],
  );
  const pageCount = Math.max(1, Math.ceil(filteredAppointments.length / pageSize));
  const paginatedAppointments = filteredAppointments.slice(
    (page - 1) * pageSize,
    page * pageSize,
  );
  useEffect(() => {
    setPage((current) => Math.min(current, pageCount));
  }, [pageCount]);
  const toggleStatus = (status: string) => {
    setStatusFilter((current) =>
      current.includes(status)
        ? current.filter((item) => item !== status)
        : [...current, status],
    );
    setPage(1);
  };

  return (
    <StaffFrame role="advisor" active="Appointments">
      <main className="sf-page p-5 lg:p-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="sf-kicker">W01 / advisor workflow</div>
            <h1 className="mt-2 text-3xl font-bold">Appointment requests</h1>
            <p className="mt-1 text-sm text-slate-500">
              Review each customer request before confirming, rescheduling, or
              cancelling it.
            </p>
          </div>
          <button
            onClick={load}
            disabled={loading}
            className="sf-primary rounded-lg px-4 py-2 text-xs font-bold"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
        {error && (
          <div className="mt-6 flex justify-between rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
            <span>{error}</span>
            <button onClick={() => setError("")} className="font-bold">
              Dismiss
            </button>
          </div>
        )}
        <section className="sf-card mt-6 flex flex-wrap items-end gap-4 p-4">
          <label className="text-xs font-bold text-slate-600">
            Appointment date
            <input
              type="date"
              value={dateFilter}
              onChange={(event) => {
                setDateFilter(event.target.value);
                setPage(1);
              }}
              className="sf-input mt-2 block p-2 text-sm"
            />
          </label>
          <div className="text-xs font-bold text-slate-600">
            <div>Status</div>
            <div className="mt-2 flex flex-wrap gap-3 font-normal">
              {(["requested", "confirmed", "cancelled"] as const).map((status) => (
                <label key={status} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={statusFilter.includes(status)}
                    onChange={() => toggleStatus(status)}
                  />
                  {labels[status]}
                </label>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setDateFilter(dateKey(new Date()));
              setStatusFilter(["requested", "confirmed"]);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold"
          >
            Reset filters
          </button>
          <div className="ml-auto text-xs text-slate-500">
            Showing {filteredAppointments.length ? (page - 1) * pageSize + 1 : 0}–
            {Math.min(page * pageSize, filteredAppointments.length)} of {filteredAppointments.length}
          </div>
        </section>
        <section className="sf-card mt-8 overflow-x-auto">
          <div className="min-w-[820px]">
            <div className="sf-table-head grid grid-cols-[165px_1.5fr_1fr_130px_150px] gap-3 p-4">
              <span>DATE / TIME</span>
              <span>CUSTOMER / VEHICLE</span>
              <span>SERVICE</span>
              <span>STATUS</span>
              <span>ACTION</span>
            </div>
            {loading ? (
              <div className="p-8 text-sm text-slate-500">
                Loading appointment requests...
              </div>
            ) : (
              paginatedAppointments.map((a) => (
                <div
                  key={a.id}
                  className="grid grid-cols-[165px_1.5fr_1fr_130px_150px] items-center gap-3 border-t border-slate-100 p-4 text-xs"
                >
                  <span className="font-semibold text-blue-600">
                    {new Date(a.start_at).toLocaleString()}
                  </span>
                  <span>
                    <b>{a.customer?.user?.name || "Customer"}</b>
                    <small className="block text-slate-500">
                      {a.vehicle?.year} {a.vehicle?.make} {a.vehicle?.model} ·{" "}
                      {a.vehicle?.plate_number}
                    </small>
                    {a.notes && (
                      <small className="mt-1 block max-w-[280px] text-slate-600">
                        Concern: {a.notes}
                      </small>
                    )}
                  </span>
                  <span>{a.service?.name || "Service"}</span>
                  <span className="sf-status">
                    {labels[a.status] || a.status}
                  </span>
                  <button
                    onClick={() => openReview(a)}
                    className="sf-primary rounded-lg px-3 py-2 text-[11px] font-bold"
                  >
                    View request
                  </button>
                </div>
              ))
            )}
            {!loading && filteredAppointments.length === 0 && (
              <div className="p-8 text-sm text-slate-500">
                No appointments match the selected date and status filters.
              </div>
            )}
          </div>
          {!loading && filteredAppointments.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-4 py-3 text-xs">
              <span className="text-slate-500">Page {page} of {pageCount}</span>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => setPage(1)} disabled={page === 1} className="rounded border border-slate-200 bg-white px-2 py-1.5 font-bold disabled:opacity-40">First</button>
                <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1} className="rounded border border-slate-200 bg-white px-3 py-1.5 font-bold disabled:opacity-40">Previous</button>
                {Array.from({ length: pageCount }, (_, index) => index + 1).slice(Math.max(0, page - 3), page + 2).map((pageNumber) => <button type="button" key={pageNumber} onClick={() => setPage(pageNumber)} className={`rounded px-3 py-1.5 font-bold ${pageNumber === page ? "bg-blue-600 text-white" : "border border-slate-200 bg-white"}`}>{pageNumber}</button>)}
                <button type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page === pageCount} className="rounded border border-slate-200 bg-white px-3 py-1.5 font-bold disabled:opacity-40">Next</button>
                <button type="button" onClick={() => setPage(pageCount)} disabled={page === pageCount} className="rounded border border-slate-200 bg-white px-2 py-1.5 font-bold disabled:opacity-40">Last</button>
              </div>
            </div>
          )}
        </section>
      </main>

      {modal && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="sf-kicker">Appointment request</div>
                <h2 className="mt-1 text-2xl font-bold">Review booking</h2>
              </div>
              <button
                onClick={() => setModal(null)}
                className="text-2xl text-slate-400"
              >
                ×
              </button>
            </div>
            {modal === "review" && (
              <div className="mt-6 space-y-4">
                <div className="grid gap-4 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-2">
                  <div>
                    <b className="block text-[10px] uppercase text-slate-400">
                      Customer
                    </b>
                    {selected.customer?.user?.name}
                    <small className="block text-slate-500">
                      {selected.customer?.user?.email}
                    </small>
                  </div>
                  <div>
                    <b className="block text-[10px] uppercase text-slate-400">
                      Status
                    </b>
                    <span className="sf-status">
                      {labels[selected.status] || selected.status}
                    </span>
                  </div>
                  <div>
                    <b className="block text-[10px] uppercase text-slate-400">
                      Vehicle
                    </b>
                    {selected.vehicle?.year} {selected.vehicle?.make}{" "}
                    {selected.vehicle?.model}
                    <small className="block text-slate-500">
                      Plate: {selected.vehicle?.plate_number}
                    </small>
                  </div>
                  <div>
                    <b className="block text-[10px] uppercase text-slate-400">
                      Service
                    </b>
                    {selected.service?.name}
                    <small className="block text-slate-500">
                      {selected.service?.estimated_duration_minutes} minutes
                    </small>
                  </div>
                  <div className="sm:col-span-2">
                    <b className="block text-[10px] uppercase text-slate-400">
                      Schedule
                    </b>
                    {new Date(selected.start_at).toLocaleString()} –{" "}
                    {new Date(selected.end_at).toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 p-4 text-sm">
                  <b className="block text-[10px] uppercase text-slate-400">
                    Customer concern / booking note
                  </b>
                  <p className="mt-2 whitespace-pre-wrap">
                    {selected.notes || "No concern or note provided."}
                  </p>
                  {selected.cancellation_reason && (
                    <p className="mt-3 border-t pt-3 text-red-600">
                      <b>Cancellation reason:</b> {selected.cancellation_reason}
                    </p>
                  )}
                </div>
                {selected.history?.length > 0 && (
                  <div className="rounded-xl border border-slate-200 p-4 text-xs">
                    <b className="block text-[10px] uppercase text-slate-400">
                      Decision history
                    </b>
                    {selected.history.map((h: any) => (
                      <div
                        key={h.id}
                        className="border-t border-slate-100 py-2 first:border-0"
                      >
                        <b>{h.action.replaceAll("_", " ")}</b>
                        <small className="block text-slate-500">
                          {new Date(h.created_at).toLocaleString()}
                          {h.details ? ` · ${h.details}` : ""}
                        </small>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 border-t pt-4">
                  {selected.status === "requested" && (
                    <button
                      disabled={saving}
                      onClick={() =>
                        run(() => staffApi.confirmAppointment(selected.id))
                      }
                      className="sf-primary rounded-lg px-3 py-2 text-xs font-bold"
                    >
                      Confirm appointment
                    </button>
                  )}
                  {["requested", "confirmed"].includes(selected.status) && (
                    <>
                      <button
                        disabled={saving}
                        onClick={openReschedule}
                        className="rounded-lg border px-3 py-2 text-xs font-bold"
                      >
                        Reschedule
                      </button>
                      <button
                        disabled={saving}
                        onClick={openCancel}
                        className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-600"
                      >
                        Cancel appointment
                      </button>
                    </>
                  )}
                  {selected.status === "confirmed" && !selectedJob && (
                    <button
                      disabled={saving}
                      onClick={openJob}
                      className="rounded-lg border border-blue-200 px-3 py-2 text-xs font-bold text-blue-600"
                    >
                      Create repair job
                    </button>
                  )}
                  {selectedJob && selectedJob.status === "received" && (
                    <button
                      disabled={saving}
                      onClick={() =>
                        run(() => staffApi.checkInRepairJob(selectedJob.id))
                      }
                      className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
                    >
                      Check in vehicle
                    </button>
                  )}
                </div>
              </div>
            )}
            {modal === "reschedule" && (
              <form onSubmit={submit} className="mt-6 space-y-4">
                <label className="block text-xs font-bold text-slate-600">
                  New date and time
                  <input
                    required
                    type="datetime-local"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                  />
                </label>
                <p className="text-xs text-slate-500">
                  Operating hours, capacity, closed days, and conflicts are
                  validated by the backend.
                </p>
                <div className="flex justify-end gap-2 border-t pt-4">
                  <button
                    type="button"
                    onClick={() => setModal("review")}
                    className="rounded-lg border px-4 py-2 text-xs font-bold"
                  >
                    Back
                  </button>
                  <button
                    disabled={saving}
                    className="sf-primary rounded-lg px-4 py-2 text-xs font-bold"
                  >
                    Save schedule
                  </button>
                </div>
              </form>
            )}
            {modal === "cancel" && (
              <form onSubmit={submit} className="mt-6 space-y-4">
                <label className="block text-xs font-bold text-slate-600">
                  Reason for cancellation
                  <textarea
                    required
                    maxLength={1000}
                    rows={5}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                    placeholder="Explain why the workshop is cancelling this appointment..."
                  />
                </label>
                <p className="text-xs text-slate-500">
                  The reason will be saved, included in the customer
                  notification, and recorded in appointment history.
                </p>
                <div className="flex justify-end gap-2 border-t pt-4">
                  <button
                    type="button"
                    onClick={() => setModal("review")}
                    className="rounded-lg border px-4 py-2 text-xs font-bold"
                  >
                    Back
                  </button>
                  <button
                    disabled={saving}
                    className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white"
                  >
                    Cancel appointment
                  </button>
                </div>
              </form>
            )}
            {modal === "job" && (
              <form onSubmit={submit} className="mt-6 space-y-4">
                <div className="rounded-xl bg-slate-50 p-4 text-xs">
                  <b>{selected.customer?.user?.name}</b>
                  <div>
                    {selected.vehicle?.year} {selected.vehicle?.make}{" "}
                    {selected.vehicle?.model} · {selected.vehicle?.plate_number}
                  </div>
                </div>
                <label className="block text-xs font-bold text-slate-600">
                  Customer concern
                  <textarea
                    required
                    maxLength={2000}
                    rows={5}
                    value={complaint}
                    onChange={(e) => setComplaint(e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                    placeholder="Describe the customer's reported concern..."
                  />
                </label>
                <label className="block text-xs font-bold text-slate-600">
                  Odometer reading (optional)
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={odometer}
                    onChange={(e) => setOdometer(e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                  />
                </label>
                <div className="flex justify-end gap-2 border-t pt-4">
                  <button
                    type="button"
                    onClick={() => setModal("review")}
                    className="rounded-lg border px-4 py-2 text-xs font-bold"
                  >
                    Back
                  </button>
                  <button
                    disabled={saving}
                    className="sf-primary rounded-lg px-4 py-2 text-xs font-bold"
                  >
                    Create repair job
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </StaffFrame>
  );
}
