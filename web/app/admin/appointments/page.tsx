"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import type {
  Appointment,
  Customer,
  RepairJob,
  Service,
} from "@/lib/types";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import StaffFrame from "@/components/StaffFrame";
import NewAppointmentModal from "@/components/NewAppointmentModal";

const formatTimelineDetails = (details?: string | null) => {
  if (!details) return "";
  try {
    const parsed: unknown = JSON.parse(details);
    if (parsed && typeof parsed === "object") {
      const record = parsed as Record<string, unknown>;
      const parts: string[] = [];
      if (record.old_status && record.new_status) {
        parts.push(
          `${String(record.old_status).replaceAll("_", " ")} → ${String(record.new_status).replaceAll("_", " ")}`,
        );
      } else if (record.new_status) {
        parts.push(String(record.new_status).replaceAll("_", " "));
      }
      if (record.reason) parts.push(`Reason: ${String(record.reason)}`);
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

const labels: Record<string, string> = {
  requested: "Requested",
  expired: "Expired",
  no_show: "No-show",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  completed: "Completed",
  received: "Received",
};
const statusClass = (status: string) =>
  status === "confirmed"
    ? "sf-status sf-status-success"
    : status === "requested"
      ? "sf-status sf-status-warning"
      : "sf-status";

export default function AdminAppointments() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [jobs, setJobs] = useState<RepairJob[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [serviceFilter, setServiceFilter] = useState("all");
  const [todayKey, setTodayKey] = useState("");
  const [weekOffset, setWeekOffset] = useState(0);
  const [viewMode, setViewMode] = useState<"day" | "week">("day");
  const [page, setPage] = useState(1);
  const pageSize = 8;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modal, setModal] = useState<
    "reschedule" | "cancel" | "job" | "create" | "timeline" | null
  >(null);
  const [date, setDate] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [complaint, setComplaint] = useState("");
  const [createCustomer, setCreateCustomer] = useState("");
  const [createVehicle, setCreateVehicle] = useState("");
  const [createService, setCreateService] = useState("");
  const [createStart, setCreateStart] = useState("");
  const [createNotes, setCreateNotes] = useState("");

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [a, j, c, s] = await Promise.all([
        staffApi.appointments(),
        staffApi.repairJobs(),
        staffApi.customers(),
        staffApi.servicesAll(),
      ]);
      setAppointments(a);
      setJobs(j);
      setCustomers(c);
      setServices(s);
      setSelectedId((current) => current || a[0]?.id || "");
    } catch {
      // Handled gracefully by empty/cached view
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
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        setTodayKey(new Date().toISOString().slice(0, 10));
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = useMemo(
    () =>
      appointments.filter((a) => {
        const matchesStatus = filter === "all" || a.status === filter;
        const matchesDate =
          !dateFilter ||
          new Date(a.start_at).toISOString().slice(0, 10) === dateFilter;
        const matchesService =
          serviceFilter === "all" || a.service?.name === serviceFilter;
        const haystack =
          `${a.customer?.user?.name || ""} ${a.vehicle?.plate_number || ""} ${a.service?.name || ""}`.toLowerCase();
        return (
          matchesStatus &&
          matchesDate &&
          matchesService &&
          haystack.includes(search.toLowerCase())
        );
      }),
    [appointments, dateFilter, filter, search, serviceFilter],
  );
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const paginated = visible.slice((safePage - 1) * pageSize, safePage * pageSize);
  const selected = appointments.find((a) => a.id === selectedId) || visible[0];
  const selectedJob = selected
    ? jobs.find((job) => job.appointment_id === selected.id)
    : null;

  const action = async (fn: () => Promise<unknown>) => {
    setSaving(true);
    try {
      await fn();
      setModal(null);
      await load();
    } catch {
      // Handled by backend error response
    } finally {
      setSaving(false);
    }
  };
  const openCreateAppointment = () => {
    setCreateCustomer("");
    setCreateVehicle("");
    setCreateService(services[0]?.id || "");
    setCreateStart(
      dateFilter ? `${dateFilter}T09:00` : `${todayKey || "2026-12-06"}T09:00`,
    );
    setCreateNotes("");
    setModal("create");
  };
  const submitModal = async (event: FormEvent) => {
    event.preventDefault();
    if (modal === "create") {
      if (!createCustomer || !createVehicle || !createService || !createStart)
        return;
      await action(() =>
        staffApi.createStaffAppointment({
          customer_id: createCustomer,
          vehicle_id: createVehicle,
          service_id: createService,
          start_at: new Date(createStart).toISOString(),
          notes: createNotes.trim() || undefined,
        }),
      );
      return;
    }
    if (!selected) return;
    if (modal === "reschedule") {
      if (!date) return;
      await action(() =>
        staffApi.rescheduleAppointment(
          selected.id,
          new Date(date + "+08:00").toISOString(),selected.updated_at,
        ),
      );
    }
    if (modal === "cancel") {
      if (!cancelReason.trim()) return;
      await action(() =>
        staffApi.cancelAppointment(selected.id, cancelReason.trim(),selected.updated_at),
      );
    }
    if (modal === "job") {
      if (!complaint.trim()) return;
      await action(() =>
        staffApi.createRepairJob({
          appointment_id: selected.id,
          complaint: complaint.trim(),
        }),
      );
    }
  };

  return (
    <StaffFrame role="admin" active="Appointments">
      <main className="sf-page p-5 lg:p-8 xl:p-10">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="sf-kicker">Owner operations</div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              All appointments
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Owner view Manage every shop booking with advisor-confirmed
              scheduling.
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
              onClick={openCreateAppointment}
              className="sf-primary rounded-lg px-4 py-2.5 text-xs font-bold"
            >
              + New appointment
            </button>
          </div>
        </div>
        <section className="mt-7 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="text-xs font-bold text-slate-500">
            Date
            <input
              aria-label="Choose appointment date"
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
              className="sf-input mt-2 w-full p-3 text-sm"
            />
          </label>
          <label className="text-xs font-bold text-slate-500">
            Service
            <select
              aria-label="Filter appointment service"
              className="sf-input mt-2 w-full p-3 text-sm"
              value={serviceFilter}
              onChange={(e) => {
                setServiceFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All services</option>
              {Array.from(
                new Set(
                  appointments
                    .map((a) => a.service?.name)
                    .filter((name): name is string => Boolean(name)),
                ),
              ).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-500">
            Status
            <select
              aria-label="Filter appointment status"
              className="sf-input mt-2 w-full p-3 text-sm"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All statuses</option>
              <option value="requested">Requested</option>
              <option value="confirmed">Confirmed</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
              <option value="expired">Expired</option>
              <option value="no_show">No-show</option>
            </select>
          </label>
          <label className="text-xs font-bold text-slate-500">
            Search
            <input
              aria-label="Search appointments"
              className="sf-input mt-2 w-full p-3 text-sm"
              placeholder="Customer, plate or AP number"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </label>
        </section>
        <div className="mt-5 flex items-center justify-between gap-3">
          <button
            onClick={() => {
              setWeekOffset((value) => value - 1);
              setDateFilter("");
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
          >
            Previous week
          </button>
          <span className="text-xs font-bold text-slate-500">
            Live appointment week
          </span>
          <button
            onClick={() => {
              setWeekOffset((value) => value + 1);
              setDateFilter("");
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
          >
            Next week →
          </button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {[...Array(7)].map((_, index) => {
            const d = new Date(todayKey || "2000-01-01");
            d.setDate(d.getDate() + index - 2 + weekOffset * 7);
            const key = d.toISOString().slice(0, 10);
            const count = appointments.filter(
              (a) => new Date(a.start_at).toISOString().slice(0, 10) === key,
            ).length;
            return (
              <button
                key={key}
                onClick={() => {
                  setDateFilter(key);
                  setPage(1);
                }}
                className={`rounded-lg border p-3 text-left ${dateFilter === key ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}
              >
                <b className="block text-xs">
                  {d.toLocaleDateString("en-US", {
                    weekday: "short",
                    day: "2-digit",
                  })}
                </b>
                <small className="mt-1 block text-xs opacity-70">
                  {count ? `${count} records` : "Past"}
                </small>
              </button>
            );
          })}
        </div>

        <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,.75fr)]">
          <div>
            <div className="mb-4 flex rounded-lg bg-slate-200 p-1 text-center text-xs font-bold">
              <button
                onClick={() => setViewMode("day")}
                className={`flex-1 rounded-md px-3 py-2 ${viewMode === "day" ? "bg-white text-blue-600 shadow-sm" : "text-slate-500"}`}
              >
                Day list
              </button>
              <button
                onClick={() => setViewMode("week")}
                className={`flex-1 rounded-md px-3 py-2 ${viewMode === "week" ? "bg-white text-blue-600 shadow-sm" : "text-slate-500"}`}
              >
                Week calendar
              </button>
            </div>
            <div className="sf-card overflow-hidden">
              <div className="flex items-start justify-between px-5 pb-3">
                <div>
                  <h2 className="text-sm font-bold">
                    {viewMode === "day" ? "Appointment day" : "Week calendar"}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {visible.length} appointments 
                  </p>
                </div>
              </div>
              {viewMode === "week" ? (
                <div className="space-y-2 px-5 pb-5">
                  {[...Array(7)].map((_, index) => {
                    const d = new Date(todayKey || "2000-01-01");
                    d.setDate(d.getDate() + index - 2 + weekOffset * 7);
                    const key = d.toISOString().slice(0, 10);
                    const items = appointments.filter(
                      (a) =>
                        new Date(a.start_at).toISOString().slice(0, 10) === key,
                    );
                    return (
                      <button
                        key={key}
                        onClick={() => {
                          setDateFilter(key);
                          setViewMode("day");
                          setPage(1);
                        }}
                        className="grid w-full grid-cols-[110px_1fr] gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3 text-left text-xs"
                      >
                        <span className="font-bold text-slate-600">
                          {d.toLocaleDateString("en-US", {
                            weekday: "short",
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                        <span className="text-slate-500">
                          {items.length
                            ? items
                                .map(
                                  (a) =>
                                    `${new Date(a.start_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · ${a.customer?.user?.name || "Customer"}`,
                                )
                                .join("  •  ")
                            : "No bookings · click to view this day"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <>
                  <div className="sf-table-head hidden grid-cols-[100px_1.4fr_1fr_125px] gap-3 bg-slate-50 px-5 py-3 md:grid">
                    <span>TIME / ID</span>
                    <span>CUSTOMER / VEHICLE</span>
                    <span>SERVICE</span>
                    <span>STATUS</span>
                  </div>
                  <div>
                    {loading ? (
                      <div className="p-8 text-sm text-slate-500">
                        Loading appointments...
                      </div>
                    ) : visible.length === 0 ? (
                      <div className="p-8 text-sm text-slate-500">
                        No appointments match the selected filters.
                      </div>
                    ) : (
                      paginated.map((appointment) => (
                        <button
                          key={appointment.id}
                          onClick={() => setSelectedId(appointment.id)}
                          className={`grid w-full grid-cols-1 gap-2 border-t border-slate-100 px-5 py-4 text-left text-xs transition hover:bg-blue-50 md:grid-cols-[100px_1.4fr_1fr_125px] md:items-center md:gap-3 ${selected?.id === appointment.id ? "bg-blue-50" : "bg-white"}`}
                        >
                          <span className="font-semibold text-blue-600">
                            {new Date(appointment.start_at).toLocaleString([], {
                              month: "short",
                              day: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                            <small className="mt-1 block">
                              AP-{appointment.id.slice(0, 8).toUpperCase()}
                            </small>
                          </span>
                          <span>
                            <b>
                              {appointment.customer?.user?.name || "Customer"}
                            </b>
                            <small className="mt-1 block text-slate-500">
                              {appointment.vehicle?.make}{" "}
                              {appointment.vehicle?.model} ·{" "}
                              {appointment.vehicle?.plate_number || "No plate"}
                            </small>
                          </span>
                          <span>
                            {appointment.service?.name || "Service appointment"}
                          </span>
                          <span className={statusClass(appointment.status)}>
                            {labels[appointment.status] || appointment.status}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs">
                <span className="text-slate-500">
                  Showing {visible.length ? (safePage - 1) * pageSize + 1 : 0}–
                  {Math.min(safePage * pageSize, visible.length)} of{" "}
                  {visible.length} appointments
                </span>
                <div className="flex items-center gap-2">
                  <button
                    disabled={safePage <= 1}
                    onClick={() =>
                      setPage((current) => Math.max(1, Math.min(current, pageCount) - 1))
                    }
                    className="rounded border border-slate-200 bg-white px-3 py-1.5 font-bold disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="rounded bg-blue-600 px-3 py-1.5 font-bold text-white">
                    Page {safePage} of {pageCount}
                  </span>
                  <button
                    disabled={safePage >= pageCount}
                    onClick={() =>
                      setPage((current) => Math.min(pageCount, Math.min(current, pageCount) + 1))
                    }
                    className="rounded border border-slate-200 bg-white px-3 py-1.5 font-bold disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
            <div className="mt-4 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-700">
              Capacity checks are calculated from operating hours, closed days,
              bays, and active bookings.
            </div>
          </div>

          <aside className="sf-card p-5">
            {!selected ? (
              <p className="text-sm text-slate-500">
                Select an appointment to view its details.
              </p>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="sf-kicker">Selected booking</div>
                    <h2 className="mt-1 text-xl font-bold">
                      {selected.customer?.user?.name || "Customer"}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      AP-{selected.id.slice(0, 8).toUpperCase()}
                    </p>
                  </div>
                  <span className={statusClass(selected.status)}>
                    {labels[selected.status] || selected.status}
                  </span>
                </div>
                <div className="mt-5 space-y-3 rounded-xl bg-slate-50 p-4 text-xs">
                  <Detail
                    label="Date and time"
                    value={new Date(selected.start_at).toLocaleString()}
                  />
                  <Detail
                    label="Vehicle"
                    value={`${selected.vehicle?.year || ""} ${selected.vehicle?.make || ""} ${selected.vehicle?.model || ""}`}
                  />
                  <Detail
                    label="Plate number"
                    value={selected.vehicle?.plate_number || "Not recorded"}
                  />
                  <Detail
                    label="Service"
                    value={selected.services?.map(row=>row.service?.name).join(", ") || selected.service?.name || "Service appointment"}
                  />
                  <Detail
                    label="Duration"
                    value={`${selected.services?.reduce((sum,row)=>sum+Number(row.service?.estimated_duration_minutes||0),0) || selected.service?.estimated_duration_minutes || "—"} minutes`}
                  />
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  {selected.is_overloaded && <p className="w-full text-amber-800">Capacity or calendar conflict. Review this reservation.</p>}
                  {selected.status === "confirmed" && selected.is_overloaded && (
                  <p className="mt-3 text-xs text-amber-800">Capacity or calendar conflict. Review this reservation.</p>
                )}
                {selected.status === "confirmed" && !selectedJob && selected.no_show_after && new Date(selected.no_show_after)<=new Date() && (
                    <button type="button" disabled={saving} className="rounded border p-2 text-xs"
                      onClick={()=>{ if(window.confirm("Mark this customer as a no-show?")) void action(()=>staffApi.markAppointmentNoShow(selected.id,undefined,selected.updated_at)); }}>
                      Mark no-show
                    </button>
                  )}
                  {selected.status === "requested" && (
                    <button
                      disabled={saving}
                      onClick={() =>
                        action(() => staffApi.confirmAppointment(selected.id,selected.updated_at))
                      }
                      className="sf-primary rounded-lg px-3 py-2 text-xs font-bold"
                    >
                      Confirm appointment
                    </button>
                  )}
                  {["requested", "confirmed"].includes(selected.status) && !selectedJob && (
                    <>
                      <button
                        disabled={saving}
                        onClick={() => {
                          setDate("");
                          setModal("reschedule");
                        }}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold"
                      >
                        Reschedule
                      </button>
                      <button
                        disabled={saving}
                        onClick={() => {
                          setCancelReason("");
                          setModal("cancel");
                        }}
                        className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-600"
                      >
                        Cancel
                      </button>
                    </>
                  )}
                  {selected.status === "confirmed" && !selectedJob && (
                    <button
                      disabled={saving}
                      onClick={() => {
                        setComplaint("");
                        setModal("job");
                      }}
                      className="rounded-lg border border-blue-200 px-3 py-2 text-xs font-bold text-blue-600"
                    >
                      Create repair job
                    </button>
                  )}
                </div>
                {selectedJob && (
                  <div className="mt-5 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-xs text-emerald-800">
                    <b>Repair job {selectedJob.job_number}</b>
                    <div className="mt-1">
                      Stage: {labels[selectedJob.status] || selectedJob.status}
                    </div>
                    <a
                      href={`/admin/repair-jobs/${selectedJob.id}`}
                      className="mt-2 block font-bold underline"
                    >
                      Open repair job hub →
                    </a>
                  </div>
                )}
                {(selected.history?.length ?? 0) > 0 && (
                  <div className="mt-5 rounded-xl border border-slate-200 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold uppercase tracking-wider text-slate-400">
                        Timeline ({selected.history?.length ?? 0})
                      </span>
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
                    <div className="mt-2.5 space-y-2">
                      {(selected.history || []).slice(-5).map((h, idx) => (
                        <div
                          key={h.id || idx}
                          className="border-t border-slate-100 pt-2 first:border-0 first:pt-0"
                        >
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
                          <div className="mt-0.5 text-slate-500">
                            {h.created_at
                              ? new Date(h.created_at).toLocaleString()
                              : ""}
                            {h.actor?.name ? ` · ${h.actor.name}` : ""}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <p className="mt-5 text-xs leading-5 text-slate-500">
                  Appointment changes are validated by the backend against
                  operating hours, closed dates, daily capacity, and conflicts.
                </p>
              </>
            )}
          </aside>
        </section>
        {modal === "create" && (
          <NewAppointmentModal
            open
            customers={customers}
            services={services}
            onClose={() => setModal(null)}
            onSuccess={async () => {
              await load();
            }}
          />
        )}
        {modal && modal !== "create" && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => {
              if (!saving && (modal === "timeline" || modal === "reschedule")) {
                setModal(null);
              }
            }}
          >
            <form
              onSubmit={submitModal}
              className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="sf-kicker">
                    {modal === "timeline" ? "Full history" : "Connected action"}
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
                  className="text-2xl text-slate-400"
                >
                  ×
                </button>
              </div>
              {modal === "reschedule" ? (
                <label className="mt-6 block text-xs font-bold text-slate-600">
                  New date and time (Manila)
                  <input
                    required
                    autoFocus
                    type="datetime-local"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                  />
                  <span className="mt-2 block font-normal text-slate-500">
                    The backend will validate hours, closed dates, capacity, and
                    conflicts.
                  </span>
                </label>
              ) : modal === "timeline" ? (
                <div className="mt-5 max-h-[55vh] space-y-2.5 overflow-y-auto pr-1 text-xs">
                  {(selected?.history || []).map((h, idx) => (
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
                      {formatTimelineDetails(h.details) && (
                        <div className="mt-1 text-slate-500">
                          {formatTimelineDetails(h.details)}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : modal === "cancel" ? (
                <label className="mt-6 block text-xs font-bold text-slate-600">
                  Cancellation reason
                  <textarea
                    required
                    autoFocus
                    rows={4}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                    placeholder="Reason for cancelling this appointment..."
                  />
                </label>
              ) : (
                <label className="mt-6 block text-xs font-bold text-slate-600">
                  Customer concern
                  <textarea
                    required
                    autoFocus
                    rows={5}
                    value={complaint}
                    onChange={(e) => setComplaint(e.target.value)}
                    className="sf-input mt-2 w-full p-3 text-sm"
                    placeholder="Describe the reported concern..."
                  />
                </label>
              )}
              <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold"
                >
                  {modal === "timeline" ? "Close" : "Cancel"}
                </button>
                {modal !== "timeline" && (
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
                )}
              </div>
            </form>
          </div>
        )}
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
