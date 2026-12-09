"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import {
  getErrorMessage,
  type Appointment,
  type Customer,
  type OperatingHour,
  type RepairJob,
  type Service,
  type StaffUser,
} from "@/lib/types";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import StaffFrame from "@/components/StaffFrame";
import SuccessModal from "@/components/SuccessModal";
import NewAppointmentModal from "@/components/NewAppointmentModal";
import { statusBadgeClass, statusLabel } from "@/lib/workflow";

type ModalKind = "reschedule" | "cancel" | "job" | "timeline" | null;
type QueueTab = "active" | "requested" | "confirmed" | "completed" | "cancelled";

const dateKey = (value: Date | string) => {
  const date = typeof value === "string" ? new Date(value) : value;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const formatTimelineDetails = (details?: string | null) => {
  if (!details) return "";
  try {
    const parsed: unknown = JSON.parse(details);
    if (parsed && typeof parsed === "object") {
      const record = parsed as Record<string, unknown>;
      const parts: string[] = [];
      if (record.old_status && record.new_status) {
        parts.push(
          `${statusLabel(String(record.old_status))} → ${statusLabel(String(record.new_status))}`,
        );
      } else if (record.new_status) {
        parts.push(statusLabel(String(record.new_status)));
      }
      if (record.reason) parts.push(`Reason: ${String(record.reason)}`);
      if (record.findings !== undefined)
        parts.push(`${String(record.findings)} inspection finding(s)`);
      if (record.total_amount !== undefined)
        parts.push(`Total: ₱${Number(record.total_amount).toLocaleString()}`);
      if (record.approved_total !== undefined)
        parts.push(
          `Approved: ₱${Number(record.approved_total).toLocaleString()}`,
        );
      if (record.outcome) parts.push(`Outcome: ${String(record.outcome)}`);
      if (record.recipient_name || record.recipient) {
        parts.push(
          `Recipient: ${String(record.recipient_name || record.recipient)}`,
        );
      }
      if (record.job_number) parts.push(`Job: ${String(record.job_number)}`);
      return parts.join(" · ");
    }
  } catch {
    return details;
  }
  return "";
};

export default function AdvisorAppointments() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [jobs, setJobs] = useState<RepairJob[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [mechanics, setMechanics] = useState<StaffUser[]>([]);
  const [operatingHours, setOperatingHours] = useState<OperatingHour[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [modal, setModal] = useState<ModalKind>(null);
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [complaint, setComplaint] = useState("");
  const [odometer, setOdometer] = useState("");
  const [checkInOnCreate, setCheckInOnCreate] = useState(true);
  const [saving, setSaving] = useState(false);

  const [tab, setTab] = useState<QueueTab>("active");
  const [dateFilter, setDateFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      if (!silent) setError("");
      const [appointmentData, jobData, customerData, serviceData, mechanicData, settingsData] = await Promise.all([
        staffApi.appointments(),
        staffApi.repairJobs(),
        staffApi.customers(),
        staffApi.servicesActive(),
        staffApi.mechanics(),
        staffApi.bookingSettings(),
      ]);
      setAppointments(appointmentData);
      setJobs(jobData);
      setCustomers(customerData);
      setServices(serviceData);
      setMechanics(mechanicData);
      setOperatingHours(settingsData.operating_hours || []);
    } catch (e: unknown) {
      if (!silent) {
        setError(getErrorMessage(e, "Unable to load appointments."));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const live = useRealtimeSync(
    () => load(true),
    ["appointments", "repair_jobs"],
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const counts = useMemo(
    () => ({
      active: appointments.filter((a) => ["requested", "confirmed"].includes(a.status)).length,
      requested: appointments.filter((a) => a.status === "requested").length,
      confirmed: appointments.filter((a) => a.status === "confirmed").length,
      completed: appointments.filter((a) => a.status === "completed").length,
      cancelled: appointments.filter((a) => a.status === "cancelled").length,
    }),
    [appointments],
  );

  const filteredAppointments = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = appointments.filter((a) => {
      const matchesTab =
        tab === "active"
          ? ["requested", "confirmed"].includes(a.status)
          : a.status === tab;
      const matchesDate = !dateFilter || dateKey(a.start_at) === dateFilter;
      const haystack = `${a.id} ${a.customer?.user?.name || ""} ${a.customer?.user?.email || ""} ${a.vehicle?.make || ""} ${a.vehicle?.model || ""} ${a.vehicle?.plate_number || ""} ${a.service?.name || ""} ${a.notes || ""}`.toLowerCase();
      return matchesTab && matchesDate && (!query || haystack.includes(query));
    });
    return [...list].sort((a, b) => {
      if (a.status === "requested" && b.status !== "requested") return -1;
      if (a.status !== "requested" && b.status === "requested") return 1;
      return new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
    });
  }, [appointments, tab, dateFilter, search]);

  const pageCount = Math.max(1, Math.ceil(filteredAppointments.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const paginatedAppointments = filteredAppointments.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  const selected = useMemo(
    () =>
      appointments.find((a) => a.id === selectedId) ||
      filteredAppointments[0] ||
      null,
    [appointments, filteredAppointments, selectedId],
  );

  const selectedJob = useMemo(
    () => (selected ? jobs.find((job) => job.appointment_id === selected.id) : null),
    [selected, jobs],
  );

  const openReschedule = () => {
    if (!selected) return;
    const current = new Date(selected.start_at);
    const offset = current.getTimezoneOffset();
    setDate(new Date(current.getTime() - offset * 60000).toISOString().slice(0, 16));
    setModal("reschedule");
  };

  const openCancel = () => {
    setReason("");
    setModal("cancel");
  };

  const openJob = () => {
    if (!selected) return;
    setComplaint(selected.notes || selected.service?.name || "");
    setOdometer("");
    setCheckInOnCreate(true);
    setModal("job");
  };

  const run = async (fn: () => Promise<unknown>, successMsg?: string) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await fn();
      setModal(null);
      if (successMsg) setNotice(successMsg);
      await load();
    } catch (e: unknown) {
      const fallback =
        e instanceof Error && e.message ? e.message : "Action failed.";
      setError(getErrorMessage(e, fallback));
    } finally {
      setSaving(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    if (modal === "reschedule") {
      if (!date) return setError("Choose a new date and time.");
      await run(
        () => staffApi.rescheduleAppointment(selected.id, new Date(date).toISOString()),
        "Appointment rescheduled.",
      );
    }
    if (modal === "cancel") {
      if (!reason.trim()) return setError("Enter a reason for cancellation.");
      await run(
        () => staffApi.cancelAppointment(selected.id, reason.trim()),
        "Appointment cancelled and customer notified.",
      );
    }
    if (modal === "job") {
      if (!complaint.trim()) {
        return setError("Enter the customer concern before creating the repair job.");
      }
      const reading = odometer.trim() ? Number(odometer) : undefined;
      if (reading !== undefined && (!Number.isInteger(reading) || reading < 0)) {
        return setError("Odometer reading must be a non-negative whole number.");
      }
      await run(async () => {
        const created = await staffApi.createRepairJob({
          appointment_id: selected.id,
          complaint: complaint.trim(),
          odometer_reading: reading,
        });
        if (checkInOnCreate && created?.id) {
          await staffApi.checkInRepairJob(created.id);
        }
      }, checkInOnCreate ? "Repair job created and vehicle checked in." : "Repair job created.");
    }
  };

  return (
    <StaffFrame role="advisor" active="Appointments">
      <main className="sf-page p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="sf-kicker">Advisor intake</div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Appointments & requests
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Review incoming mobile booking requests, confirm slots, and check vehicles into the workshop.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            {live && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                Live
              </span>
            )}
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold"
            >
              + New / Walk-in
            </button>
            <button
              onClick={() => void load()}
              disabled={loading}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-blue-400"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-5 flex items-center justify-between rounded-xl border border-red-100 bg-red-50 p-3.5 text-sm text-red-700">
            <span>{error}</span>
            <button onClick={() => setError("")} className="text-xs font-bold">
              Dismiss
            </button>
          </div>
        )}
        <SuccessModal
          open={Boolean(notice)}
          title="Appointment Updated"
          message={notice}
          onClose={() => setNotice("")}
        />

        <div className="mt-6 flex flex-wrap items-center gap-2">
          {(
            [
              ["active", "Active queue", counts.active],
              ["requested", "Needs confirmation", counts.requested],
              ["confirmed", "Confirmed", counts.confirmed],
              ["completed", "Completed", counts.completed],
              ["cancelled", "Cancelled", counts.cancelled],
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
                  ? "bg-blue-600 text-white shadow-sm"
                  : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300"
              }`}
            >
              <span>{label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  tab === key
                    ? "bg-white/20 text-white"
                    : key === "requested" && count > 0
                      ? "bg-amber-100 text-amber-800"
                      : "bg-slate-100 text-slate-600"
                }`}
              >
                {count}
              </span>
            </button>
          ))}
        </div>

        <section className="sf-card mt-4 flex flex-wrap items-end gap-3 p-4">
          <label className="min-w-[220px] flex-1 text-xs font-bold text-slate-600">
            Search requests
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Customer name, plate, service, or notes..."
              className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
            />
          </label>
          <label className="text-xs font-bold text-slate-600">
            Filter by date
            <input
              type="date"
              value={dateFilter}
              onChange={(event) => {
                setDateFilter(event.target.value);
                setPage(1);
              }}
              className="sf-input mt-1.5 block p-2.5 text-sm font-normal"
            />
          </label>
          {(dateFilter || search || tab !== "active") && (
            <button
              type="button"
              onClick={() => {
                setTab("active");
                setDateFilter("");
                setSearch("");
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              Reset filters
            </button>
          )}
          <div className="ml-auto text-xs text-slate-500">
            {filteredAppointments.length} {filteredAppointments.length === 1 ? "booking" : "bookings"}
          </div>
        </section>

        <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,0.85fr)]">
          <div className="sf-card overflow-hidden">
            <div className="sf-table-head hidden grid-cols-[135px_1.4fr_1fr_115px] gap-3 px-5 py-3.5 md:grid">
              <span>SCHEDULE</span>
              <span>CUSTOMER / VEHICLE</span>
              <span>REQUESTED SERVICE</span>
              <span>STATUS</span>
            </div>
            {loading ? (
              <div className="p-8 text-sm text-slate-500">
                Loading appointment requests...
              </div>
            ) : paginatedAppointments.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No appointments match the current view.
              </div>
            ) : (
              <div>
                {paginatedAppointments.map((a) => {
                  const isSelected = selected?.id === a.id;
                  const linkedJob = jobs.find((job) => job.appointment_id === a.id);
                  return (
                    <button
                      type="button"
                      key={a.id}
                      onClick={() => setSelectedId(a.id)}
                      className={`grid w-full grid-cols-1 items-center gap-2 border-t border-slate-100 px-5 py-4 text-left text-xs transition md:grid-cols-[135px_1.4fr_1fr_115px] md:gap-3 ${
                        isSelected
                          ? "bg-blue-50/80"
                          : a.status === "requested"
                            ? "border-l-4 border-l-amber-400 bg-white hover:bg-slate-50"
                            : "bg-white hover:bg-slate-50"
                      }`}
                    >
                      <div>
                        <div className="font-bold text-blue-600">
                          {new Date(a.start_at).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                          })}
                        </div>
                        <div className="text-xs font-semibold text-slate-700">
                          {new Date(a.start_at).toLocaleTimeString([], {
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </div>
                        <div className="mt-0.5 font-mono text-xs text-slate-400">
                          AP-{a.id.slice(0, 8).toUpperCase()}
                        </div>
                      </div>
                      <div>
                        <div className="font-bold text-slate-900">
                          {a.customer?.user?.name || "Customer"}
                        </div>
                        <div className="mt-0.5 text-slate-500">
                          {a.vehicle?.year} {a.vehicle?.make} {a.vehicle?.model} ·{" "}
                          <span className="font-mono font-semibold text-slate-700">
                            {a.vehicle?.plate_number || "No plate"}
                          </span>
                        </div>
                        {a.notes && (
                          <div className="mt-1 line-clamp-1 text-xs text-slate-500">
                            “{a.notes}”
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="font-semibold text-slate-800">
                          {a.service?.name || "Service"}
                        </div>
                        {linkedJob && (
                          <div className="mt-1 font-mono text-xs font-bold text-emerald-700">
                            {linkedJob.job_number} · {statusLabel(linkedJob.status)}
                          </div>
                        )}
                      </div>
                      <div>
                        <span className={statusBadgeClass(a.status)}>
                          {statusLabel(a.status)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
            {!loading && filteredAppointments.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs">
                <span className="text-slate-500">
                  Showing {(safePage - 1) * pageSize + 1}–
                  {Math.min(safePage * pageSize, filteredAppointments.length)} of{" "}
                  {filteredAppointments.length}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPage((current) => Math.max(1, Math.min(current, pageCount) - 1))}
                    disabled={safePage === 1}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="px-2 font-semibold text-slate-700">
                    Page {safePage} / {pageCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPage((current) => Math.min(pageCount, Math.min(current, pageCount) + 1))}
                    disabled={safePage === pageCount}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-bold disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>

          <aside className="sf-card h-fit p-5 lg:sticky lg:top-6">
            {!selected ? (
              <div className="py-10 text-center text-sm text-slate-500">
                Select an appointment request from the queue to review customer details and take action.
              </div>
            ) : (
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="sf-kicker">Booking review</div>
                    <h2 className="mt-1 text-xl font-bold text-slate-900">
                      {selected.customer?.user?.name || "Customer"}
                    </h2>
                    <div className="mt-1 font-mono text-xs text-slate-500">
                      AP-{selected.id.slice(0, 8).toUpperCase()}
                    </div>
                  </div>
                  <span className={statusBadgeClass(selected.status)}>
                    {statusLabel(selected.status)}
                  </span>
                </div>

                {selected.status === "requested" && (() => {
                  const targetStart = new Date(selected.start_at);
                  const targetEnd = new Date(selected.end_at);
                  const targetDay = dateKey(targetStart);
                  const isToday = targetDay === dateKey(new Date());
                  const dayRule = operatingHours.find(
                    (h) => h.day_of_week === targetStart.getDay(),
                  );
                  const capacity = dayRule?.capacity ?? 4;
                  const overlappingConfirmed = appointments.filter(
                    (a) =>
                      a.id !== selected.id &&
                      a.status === "confirmed" &&
                      new Date(a.start_at) < targetEnd &&
                      new Date(a.end_at) > targetStart,
                  ).length;
                  const dayConfirmed = appointments.filter(
                    (a) =>
                      a.id !== selected.id &&
                      a.status === "confirmed" &&
                      dateKey(a.start_at) === targetDay,
                  ).length;
                  const activeInShop = jobs.filter(
                    (j) =>
                      !["ready_for_pickup", "delivered", "cancelled"].includes(
                        j.status,
                      ),
                  );
                  const activeCarryover = isToday
                    ? activeInShop.filter((j) => {
                        const appt = appointments.find(
                          (a) => a.id === j.appointment_id,
                        );
                        return !(
                          appt &&
                          appt.status === "confirmed" &&
                          new Date(appt.start_at) < targetEnd &&
                          new Date(appt.end_at) > targetStart
                        );
                      }).length
                    : 0;
                  const activeMechanics = mechanics.filter(
                    (m) => m.is_active !== false,
                  );
                  const busyMechanicIds = new Set(
                    jobs
                      .filter((j) => j.status === "in_progress")
                      .map((j) => j.assigned_mechanic_id)
                      .filter(Boolean),
                  );
                  const freeMechanics = Math.max(
                    0,
                    activeMechanics.length - busyMechanicIds.size,
                  );
                  const slotUsed = overlappingConfirmed + activeCarryover;
                  const slotFull = slotUsed >= capacity;
                  const onHoldCount = jobs.filter(
                    (j) => j.status === "on_hold",
                  ).length;
                  const closeTimeStr = dayRule?.close_time || "17:00";
                  const [closeH, closeM] = closeTimeStr.split(":").map(Number);
                  const closingMin = (closeH || 17) * 60 + (closeM || 0);
                  const endMin =
                    targetStart.getHours() * 60 +
                    targetStart.getMinutes() +
                    Number(selected.service?.estimated_duration_minutes || 60);
                  const fitsBeforeClose = endMin <= closingMin && freeMechanics > 0 && !slotFull;
                  return (
                    <div className="mt-4 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                      <div>
                        This booking is a <b>request</b> only. Check workshop
                        workload below before confirming.
                      </div>
                      <div className="grid grid-cols-2 gap-2 border-t border-amber-200/80 pt-2">
                        <div>
                          <span className="block text-[10px] font-bold uppercase text-amber-700">
                            Slot capacity
                          </span>
                          <b className={slotFull ? "text-red-700" : ""}>
                            {slotUsed} / {capacity} used
                          </b>
                          <span className="block text-[11px] text-amber-800">
                            {dayConfirmed} confirmed on this day
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-bold uppercase text-amber-700">
                            Mechanics {isToday ? "(live)" : "(team)"}
                          </span>
                          <b>
                            {freeMechanics} free / {activeMechanics.length}{" "}
                            active
                          </b>
                          <span className="block text-[11px] text-amber-800">
                            {activeInShop.length} active · {onHoldCount} on hold
                          </span>
                        </div>
                      </div>
                      <div className="border-t border-amber-200/80 pt-2 text-[11px] font-semibold">
                        Same-day outlook:{" "}
                        <span className={fitsBeforeClose ? "text-emerald-800" : "text-red-700"}>
                          {slotFull
                            ? "Slot at capacity — reschedule or free a slot first."
                            : fitsBeforeClose
                              ? `Fits before ${closeTimeStr} closing.`
                              : "Tight workload — confirm only if team can absorb."}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                <div className="mt-4 space-y-2.5 rounded-xl bg-slate-50 p-4 text-xs">
                  <DetailRow label="Customer email" value={selected.customer?.user?.email || "—"} />
                  <DetailRow
                    label="Vehicle"
                    value={`${selected.vehicle?.year || ""} ${selected.vehicle?.make || ""} ${selected.vehicle?.model || ""}`.trim()}
                  />
                  <DetailRow
                    label="Plate number"
                    value={selected.vehicle?.plate_number || "Not recorded"}
                  />
                  <DetailRow
                    label="Requested service"
                    value={selected.service?.name || "Service"}
                  />
                  <DetailRow
                    label="Duration"
                    value={`${selected.service?.estimated_duration_minutes || "—"} min`}
                  />
                  <DetailRow
                    label="Requested slot"
                    value={`${new Date(selected.start_at).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })} – ${new Date(selected.end_at).toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    })}`}
                  />
                </div>

                <div className="mt-4 rounded-xl border border-slate-200 p-4 text-xs">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Customer notes / concerns
                  </div>
                  <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-700">
                    {selected.notes || "No concern or note provided."}
                  </p>
                  {selected.cancellation_reason && (
                    <p className="mt-3 border-t border-slate-100 pt-2.5 text-red-700">
                      <b>Cancellation reason:</b> {selected.cancellation_reason}
                    </p>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                  {selected.status === "requested" && (
                    <button
                      disabled={saving}
                      onClick={() =>
                        run(
                          () => staffApi.confirmAppointment(selected.id),
                          "Appointment confirmed. You can now create a repair job.",
                        )
                      }
                      className="sf-primary flex-1 rounded-lg px-4 py-2.5 text-xs font-bold"
                    >
                      Confirm appointment
                    </button>
                  )}
                  {selected.status === "confirmed" && !selectedJob && (
                    <button
                      disabled={saving}
                      onClick={openJob}
                      className="sf-primary flex-1 rounded-lg px-4 py-2.5 text-xs font-bold"
                    >
                      Create repair job & check in →
                    </button>
                  )}
                  {["requested", "confirmed"].includes(selected.status) && !selectedJob && (
                    <>
                      <button
                        disabled={saving}
                        onClick={openReschedule}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:border-blue-400"
                      >
                        Reschedule
                      </button>
                      <button
                        disabled={saving}
                        onClick={openCancel}
                        className="rounded-lg border border-red-200 bg-white px-3 py-2.5 text-xs font-bold text-red-600 hover:bg-red-50"
                      >
                        Cancel
                      </button>
                    </>
                  )}
                </div>

                {selectedJob && (
                  <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-emerald-950">
                          Repair job {selectedJob.job_number}
                        </div>
                        <div className="mt-0.5 text-emerald-800">
                          Current stage: {statusLabel(selectedJob.status)}
                        </div>
                      </div>
                      <Link
                        href={`/advisor/repair-jobs/${selectedJob.id}`}
                        className="rounded-lg bg-emerald-700 px-3 py-2 font-bold text-white hover:bg-emerald-800"
                      >
                        Open job hub →
                      </Link>
                    </div>
                    {selectedJob.status === "received" && !selectedJob.checked_in_at && (
                      <button
                        disabled={saving}
                        onClick={() =>
                          run(
                            () => staffApi.checkInRepairJob(selectedJob.id),
                            "Vehicle checked in.",
                          )
                        }
                        className="mt-3 w-full rounded-lg border border-emerald-300 bg-white px-3 py-2 font-bold text-emerald-800 hover:bg-emerald-100"
                      >
                        Check in vehicle now
                      </button>
                    )}
                  </div>
                )}

                {(selected.history?.length ?? 0) > 0 && (
                  <div className="mt-5 rounded-xl border border-slate-200 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Appointment & repair timeline ({selected.history?.length ?? 0})
                      </div>
                      {(selected.history?.length ?? 0) > 5 && (
                        <button
                          type="button"
                          onClick={() => setModal("timeline")}
                          className="font-bold text-blue-600 hover:underline"
                        >
                          View all →
                        </button>
                      )}
                    </div>
                    <div className="mt-2.5 space-y-2.5">
                      {(selected.history || []).slice(-5).map((h, idx) => (
                        <div key={h.id || idx} className="border-t border-slate-100 pt-2 first:border-0 first:pt-0">
                          <div className="flex items-center justify-between gap-2">
                            <b className="capitalize text-slate-800">
                              {(h.action || "").replaceAll("_", " ")}
                            </b>
                            {h.entity_type === "repair_job" && (
                              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                                Workshop
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500">
                            {h.created_at
                              ? new Date(h.created_at).toLocaleString()
                              : ""}
                            {h.actor?.name ? ` · ${h.actor.name}` : ""}
                            {h.details ? ` · ${formatTimelineDetails(h.details)}` : ""}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </aside>
        </section>
      </main>

      {modal && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="sf-kicker">
                  {modal === "timeline" ? "Full history" : "Appointment action"}
                </div>
                <h2 className="mt-1 text-xl font-bold">
                  {modal === "reschedule"
                    ? "Reschedule appointment"
                    : modal === "cancel"
                      ? "Cancel appointment"
                      : modal === "timeline"
                        ? "Appointment & repair timeline"
                        : "Create repair job"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="text-2xl leading-none text-slate-400 hover:text-slate-700"
              >
                ×
              </button>
            </div>
            {modal === "timeline" ? (
              <div className="mt-5 space-y-3">
                <div className="max-h-[55vh] space-y-2.5 overflow-y-auto pr-1 text-xs">
                  {(selected.history || []).map((h, idx) => (
                    <div
                      key={h.id || idx}
                      className="rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <b className="capitalize text-slate-900">
                          {(h.action || "").replaceAll("_", " ")}
                        </b>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            h.entity_type === "repair_job"
                              ? "bg-blue-100 text-blue-700"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {h.entity_type === "repair_job" ? "Workshop" : "Booking"}
                        </span>
                      </div>
                      <div className="mt-1 text-slate-600">
                        {h.created_at
                          ? new Date(h.created_at).toLocaleString()
                          : ""}
                        {h.actor?.name ? ` · ${h.actor.name}` : ""}
                      </div>
                      {h.details && (
                        <div className="mt-1 text-slate-500">
                          {formatTimelineDetails(h.details)}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex justify-end border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setModal(null)}
                    className="sf-primary rounded-lg px-4 py-2 text-xs font-bold"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : (
            <form onSubmit={submit} className="mt-5 space-y-4">
              {modal === "reschedule" && (
                <label className="block text-xs font-bold text-slate-600">
                  New date and time
                  <input
                    required
                    type="datetime-local"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                  />
                  <span className="mt-2 block font-normal text-slate-500">
                    Operating hours, capacity, closed days, and conflicts are validated automatically.
                  </span>
                </label>
              )}
              {modal === "cancel" && (
                <label className="block text-xs font-bold text-slate-600">
                  Reason for cancellation
                  <textarea
                    required
                    maxLength={1000}
                    rows={4}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                    placeholder="Explain why the workshop is cancelling this appointment..."
                  />
                </label>
              )}
              {modal === "job" && (
                <>
                  <div className="rounded-xl bg-slate-50 p-3.5 text-xs">
                    <b className="text-slate-900">{selected.customer?.user?.name}</b>
                    <div className="mt-0.5 text-slate-600">
                      {selected.vehicle?.year} {selected.vehicle?.make}{" "}
                      {selected.vehicle?.model} · {selected.vehicle?.plate_number}
                    </div>
                  </div>
                  <label className="block text-xs font-bold text-slate-600">
                    Customer concern / intake summary
                    <textarea
                      required
                      maxLength={2000}
                      rows={4}
                      value={complaint}
                      onChange={(e) => setComplaint(e.target.value)}
                      className="sf-input mt-2 w-full p-3 text-sm"
                      placeholder="Describe the customer's reported concern..."
                    />
                  </label>
                  <label className="block text-xs font-bold text-slate-600">
                    Odometer reading (km, optional)
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={odometer}
                      onChange={(e) => setOdometer(e.target.value)}
                      className="sf-input mt-2 w-full p-3 text-sm"
                      placeholder="e.g. 48620"
                    />
                  </label>
                  <label className="flex items-start gap-2.5 rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900">
                    <input
                      type="checkbox"
                      checked={checkInOnCreate}
                      onChange={(e) => setCheckInOnCreate(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-blue-600"
                    />
                    <span>
                      <b>Check in vehicle immediately</b> so an inspector can be assigned right away.
                    </span>
                  </label>
                </>
              )}
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  disabled={saving}
                  className={`rounded-lg px-4 py-2 text-xs font-bold text-white ${
                    modal === "cancel" ? "bg-red-600 hover:bg-red-700" : "sf-primary"
                  }`}
                >
                  {saving
                    ? "Saving..."
                    : modal === "reschedule"
                      ? "Save schedule"
                      : modal === "cancel"
                        ? "Confirm cancellation"
                        : "Create repair job"}
                </button>
              </div>
            </form>
            )}
          </div>
        </div>
      )}
      <NewAppointmentModal
        open={createOpen}
        customers={customers}
        services={services}
        onClose={() => setCreateOpen(false)}
        onSuccess={async (msg) => {
          setNotice(msg);
          await load();
        }}
      />
    </StaffFrame>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-slate-500">{label}</span>
      <b className="text-right text-slate-800">{value}</b>
    </div>
  );
}
