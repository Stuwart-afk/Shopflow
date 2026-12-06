"use client";

import {
  FormEvent,
  ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { staffApi } from "@/lib/api";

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

type ModalKind = "job" | "estimate" | "reschedule" | "cancel" | "review" | null;

type ModalState = {
  kind: ModalKind;
  appointment?: any;
  job?: any;
};

function toLocalDateTime(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

export default function AdvisorDashboard() {
  const [user, setUser] = useState<any>(null);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [mechanics, setMechanics] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<ModalState>({ kind: null });
  const [saving, setSaving] = useState(false);
  const [complaint, setComplaint] = useState("");
  const [estimateDescription, setEstimateDescription] = useState("");
  const [laborDescription, setLaborDescription] = useState("Labor");
  const [laborAmount, setLaborAmount] = useState("800");
  const [partsDescription, setPartsDescription] = useState("Parts");
  const [partsQuantity, setPartsQuantity] = useState("1");
  const [partsUnitPrice, setPartsUnitPrice] = useState("1500");
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [cancellationReason, setCancellationReason] = useState("");
  const router = useRouter();

  const load = useCallback(async () => {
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
    } catch (e: any) {
      setError(
        e?.response?.data?.message || "Cannot load the live workshop data.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const stored = localStorage.getItem("user");
    if (!stored) {
      router.push("/login");
      return;
    }
    try {
      const parsed = JSON.parse(stored);
      if (parsed.role !== "service_advisor") {
        router.push("/login");
        return;
      }
      setUser(parsed);
      load();
    } catch {
      router.push("/login");
    }
  }, [router, load]);

  const action = async (fn: () => Promise<any>) => {
    try {
      setError("");
      await fn();
      await load();
    } catch (e: any) {
      setError(e?.response?.data?.message || "Action failed.");
    }
  };

  const openJobModal = (appointment: any) => {
    setComplaint("");
    setModal({ kind: "job", appointment });
  };

  const openEstimateModal = (job: any) => {
    setEstimateDescription("");
    setLaborDescription("Labor");
    setLaborAmount("800");
    setPartsDescription("Parts");
    setPartsQuantity("1");
    setPartsUnitPrice("1500");
    setModal({ kind: "estimate", job });
  };

  const openRescheduleModal = (appointment: any) => {
    setRescheduleDate(toLocalDateTime(appointment.start_at));
    setModal({ kind: "reschedule", appointment });
  };

  const openCancelModal = (appointment: any) => {
    setCancellationReason("");
    setModal({ kind: "cancel", appointment });
  };

  const openReviewModal = (appointment: any) => {
    setModal({ kind: "review", appointment });
  };

  const closeModal = () => {
    if (!saving) setModal({ kind: null });
  };

  const submitModal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      if (modal.kind === "job" && modal.appointment) {
        if (!complaint.trim())
          throw new Error(
            "Enter the customer concern before creating the job.",
          );
        await staffApi.createRepairJob({
          appointment_id: modal.appointment.id,
          complaint: complaint.trim(),
        });
      }
      if (modal.kind === "estimate" && modal.job) {
        const labor = Number(laborAmount);
        const quantity = Number(partsQuantity);
        const unitPrice = Number(partsUnitPrice);
        if (!estimateDescription.trim())
          throw new Error("Enter a repair recommendation.");
        if (!Number.isInteger(labor) || labor < 0)
          throw new Error("Labor amount must be a whole peso amount.");
        if (!Number.isInteger(quantity) || quantity < 1)
          throw new Error("Parts quantity must be at least 1.");
        if (!Number.isInteger(unitPrice) || unitPrice < 0)
          throw new Error("Parts price must be a whole peso amount.");
        const items = [
          {
            description: laborDescription.trim() || "Labor",
            quantity: 1,
            unit_price: labor,
            item_type: "labor" as const,
            source_type: "requested_service" as const,
            source_id: modal.job.appointment?.service?.id,
            source_label: modal.job.appointment?.service?.name || "Customer-requested service",
          },
          ...(unitPrice > 0
            ? [
                {
                  description: partsDescription.trim() || "Parts",
                  quantity,
                  unit_price: unitPrice,
                  item_type: "part" as const,
                  source_type: "requested_service" as const,
                  source_id: modal.job.appointment?.service?.id,
                  source_label: modal.job.appointment?.service?.name || "Customer-requested service",
                },
              ]
            : []),
        ];
        await staffApi.createEstimate(modal.job.id, {
          description: estimateDescription.trim(),
          labor_amount: labor,
          parts_amount: quantity * unitPrice,
          items,
        });
      }
      if (modal.kind === "reschedule" && modal.appointment) {
        if (!rescheduleDate)
          throw new Error("Choose a new appointment date and time.");
        await staffApi.rescheduleAppointment(
          modal.appointment.id,
          new Date(rescheduleDate).toISOString(),
        );
      }
      if (modal.kind === "cancel" && modal.appointment) {
        if (!cancellationReason.trim())
          throw new Error("Enter a reason for cancelling this appointment.");
        await staffApi.cancelAppointment(
          modal.appointment.id,
          cancellationReason.trim(),
        );
      }
      setModal({ kind: null });
      await load();
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || "Action failed.");
    } finally {
      setSaving(false);
    }
  };

  const logout = () => {
    localStorage.removeItem("access_token");
    localStorage.removeItem("user");
    router.push("/login");
  };

  const activeJobs = useMemo(
    () => jobs.filter((j) => !["delivered", "cancelled"].includes(j.status)),
    [jobs],
  );

  if (!user)
    return (
      <div className="min-h-screen bg-slate-100 p-8 text-sm text-slate-500">
        Loading...
      </div>
    );

  const requested = appointments.filter((a) => a.status === "requested").length;
  const unassigned = activeJobs.filter((j) => !j.assigned_mechanic_id).length;

  return (
    <div className="sf-shell">
      <div className="flex min-h-screen">
        <aside className="sf-sidebar hidden w-64 shrink-0 flex-col px-4 py-7 text-white lg:flex">
          <div className="text-xl font-bold">ShopFlow.</div>
          <div className="mt-8 text-xs">
            <b>Workshop operations</b>
            <div className="mt-1 text-slate-400">Cebu City · Live database</div>
          </div>
          <nav className="mt-8 space-y-2">
            {[
              ["Overview", "/advisor/dashboard"],
              ["Appointments", "/advisor/appointments"],
              ["Repair jobs", "/advisor/repair-jobs"],
              ["Mechanics", "/advisor/mechanics"],
              ["Inspectors", "/advisor/inspectors"],
              ["Customers", "/advisor/customers"],
              ["Estimates", "/advisor/estimates"],
              ["Quality & release", "/advisor/quality"],
              ["Reports", "/advisor/reports"],
            ].map(([item, href]) => (
              <a
                key={item}
                href={href}
                className={`block rounded-xl px-4 py-3 text-xs ${item === "Overview" ? "bg-blue-600 font-bold text-white shadow-lg shadow-blue-950/20" : "text-slate-400 hover:bg-slate-800 hover:text-white"}`}
              >
                {item}
              </a>
            ))}
          </nav>
        </aside>

        <main className="sf-main">
          <header className="sf-topbar flex items-center justify-between px-5 py-4 lg:px-8">
            <div />
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setLoading(true);
                  load();
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold hover:border-blue-600"
              >
                Refresh
              </button>
              <button
                onClick={logout}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold hover:border-blue-600"
              >
                Sign out
              </button>
            </div>
          </header>
          <nav className="flex gap-2 overflow-x-auto border-b border-slate-200 bg-white px-5 py-3 lg:hidden">
            <a
              href="/advisor/dashboard"
              className="whitespace-nowrap rounded bg-blue-600 px-3 py-2 text-xs font-bold text-white"
            >
              Overview
            </a>
            <a
              href="/advisor/appointments"
              className="whitespace-nowrap rounded border px-3 py-2 text-xs"
            >
              Appointments
            </a>
            <a
              href="/advisor/repair-jobs"
              className="whitespace-nowrap rounded border px-3 py-2 text-xs"
            >
              Repair jobs
            </a>
            <a
              href="/advisor/mechanics"
              className="whitespace-nowrap rounded border px-3 py-2 text-xs"
            >
              Mechanics
            </a>
            <a
              href="/advisor/reports"
              className="whitespace-nowrap rounded border px-3 py-2 text-xs"
            >
              Reports
            </a>
            <a href="/advisor/inspectors" className="whitespace-nowrap rounded border px-3 py-2 text-xs">Inspectors</a>
            <a href="/advisor/customers" className="whitespace-nowrap rounded border px-3 py-2 text-xs">Customers</a>
            <a href="/advisor/estimates" className="whitespace-nowrap rounded border px-3 py-2 text-xs">Estimates</a>
            <a href="/advisor/quality" className="whitespace-nowrap rounded border px-3 py-2 text-xs">Quality &amp; release</a>
          </nav>
          <div id="overview" className="space-y-5 p-5 lg:p-8">
            <div>
              <div className="sf-kicker">W02 / workshop operations</div>
              <h1 className="mt-1 text-3xl font-bold">
                Good morning, {user.name}.
              </h1>
              <p className="mt-1 text-xs text-slate-500">
                Coordinate customers, bays, and mechanics from one live queue.
              </p>
            </div>
            {error && (
              <div className="flex items-start justify-between gap-4 rounded-lg border border-red-100 bg-red-50 p-3 text-xs text-red-700">
                <span>{error}</span>
                <button onClick={() => setError("")} className="font-bold">
                  Dismiss
                </button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat value={String(appointments.length)} label="Appointments" />
              <Stat value={String(requested)} label="Needs confirmation" />
              <Stat
                value={String(activeJobs.length)}
                label="Open repair jobs"
              />
              <Stat value={String(unassigned)} label="Unassigned jobs" />
            </div>

            <div id="appointments">
              <Panel title="Appointment queue">
                <div className="overflow-x-auto">
                  <div className="min-w-[760px]">
                    <div className="grid grid-cols-[150px_1.4fr_1fr_110px_220px] gap-3 bg-slate-100 p-3 text-[10px] font-bold text-slate-500">
                      <div>DATE / TIME</div>
                      <div>CUSTOMER / VEHICLE</div>
                      <div>SERVICE</div>
                      <div>STATUS</div>
                      <div>ADVISOR ACTIONS</div>
                    </div>
                    {loading ? (
                      <div className="p-5 text-xs text-slate-500">
                        Loading appointments...
                      </div>
                    ) : (
                      appointments.map((a) => (
                        <div
                          key={a.id}
                          className="grid grid-cols-[150px_1.4fr_1fr_110px_220px] items-center gap-3 border-b border-slate-200 bg-white p-3 text-xs"
                        >
                          <div className="font-semibold text-blue-600">
                            {new Date(a.start_at).toLocaleString()}
                          </div>
                          <div>
                            <b>{a.customer?.user?.name}</b>
                            <div className="text-slate-500">
                              {a.vehicle?.year} {a.vehicle?.make}{" "}
                              {a.vehicle?.model} · {a.vehicle?.plate_number}
                            </div>
                            {a.notes && (
                              <div className="mt-1 max-w-[260px] text-[11px] text-slate-600">
                                Concern: {a.notes}
                              </div>
                            )}
                            {a.cancellation_reason && (
                              <div className="mt-1 max-w-[260px] text-[11px] text-red-600">
                                Cancellation: {a.cancellation_reason}
                              </div>
                            )}
                          </div>
                          <div>{a.service?.name}</div>
                          <div>
                            <Status label={labels[a.status] || a.status} />
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() => openReviewModal(a)}
                              className="rounded bg-blue-600 px-3 py-1.5 text-[11px] font-bold text-white"
                            >
                              View request
                            </button>
                            {a.history?.length > 0 && (
                              <div className="w-full rounded border border-slate-100 bg-slate-50 p-2 text-[10px] text-slate-500">
                                <div className="mb-1 font-bold text-slate-600">
                                  Decision history
                                </div>
                                {a.history.slice(-3).map((entry: any) => (
                                  <div key={entry.id} className="leading-4">
                                    {new Date(
                                      entry.created_at,
                                    ).toLocaleString()}{" "}
                                    · {entry.action.replaceAll("_", " ")}
                                    {entry.details ? ` · ${entry.details}` : ""}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </Panel>
            </div>

            <div id="repair-jobs">
              <Panel title="Dispatch board">
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {activeJobs.map((job) => (
                    <div
                      key={job.id}
                      className="rounded-xl border border-slate-200 p-4"
                    >
                      <div className="flex justify-between">
                        <b className="font-mono text-xs text-blue-600">
                          {job.job_number}
                        </b>
                        <Status label={labels[job.status] || job.status} />
                      </div>
                      <h3 className="mt-3 font-bold">
                        {job.vehicle?.year} {job.vehicle?.make}{" "}
                        {job.vehicle?.model}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {job.appointment?.customer?.user?.name} ·{" "}
                        {job.vehicle?.plate_number}
                      </p>
                      <p className="mt-3 text-xs">{job.complaint}</p>
                      <label className="mt-4 block text-[11px] font-bold text-slate-500">
                        ASSIGN MECHANIC
                        <select
                          value={job.assigned_mechanic_id || ""}
                          onChange={(e) =>
                            e.target.value &&
                            action(() =>
                              staffApi.assignRepairJob(job.id, e.target.value),
                            )
                          }
                          className="mt-1 w-full rounded border border-slate-200 bg-white p-2 text-xs"
                        >
                          <option value="">Select mechanic</option>
                          {mechanics.map((m) => (
                            <option value={m.id} key={m.id}>
                              {m.name} · {m.email}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-2">
                          {job.status === "received" && (
                            <button
                              onClick={() =>
                                action(() => staffApi.checkInRepairJob(job.id))
                              }
                              className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white"
                            >
                              Check in vehicle
                            </button>
                          )}
                          {job.status === "ready_for_pickup" && (
                            <button
                              onClick={() =>
                                action(() => staffApi.completeDelivery(job.id))
                              }
                              className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white"
                            >
                              Complete delivery
                            </button>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-500">
                          Estimate:{" "}
                          {job.estimate
                            ? `Revision ${job.estimate.revisions?.length || 1} · ₱${job.estimate.total_amount.toLocaleString()} · ${job.estimate.status}`
                            : "Not prepared"}
                        </span>
                        <button
                          onClick={() => openEstimateModal(job)}
                          className="rounded border border-blue-200 px-2 py-1 text-[11px] text-blue-600"
                        >
                          {job.estimate
                            ? "Revise estimate"
                            : "Prepare estimate"}
                        </button>
                      </div>
                    </div>
                  ))}
                  {!loading && activeJobs.length === 0 && (
                    <p className="text-xs text-slate-500">
                      No active repair jobs yet.
                    </p>
                  )}
                </div>
              </Panel>
            </div>
          </div>
        </main>
      </div>

      {modal.kind && (
        <Modal
          title={
            modal.kind === "job"
              ? "Create repair job"
              : modal.kind === "estimate"
                ? "Prepare repair estimate"
                : modal.kind === "reschedule"
                  ? "Reschedule appointment"
                  : modal.kind === "cancel"
                    ? "Cancel appointment"
                    : "Appointment request"
          }
          onClose={closeModal}
        >
          <form onSubmit={submitModal} className="space-y-4">
            {modal.kind === "review" && (
              <>
                <div className="grid gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      Customer
                    </div>
                    <b>{modal.appointment?.customer?.user?.name}</b>
                    <div className="text-slate-500">
                      {modal.appointment?.customer?.user?.email}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      Appointment status
                    </div>
                    <Status
                      label={
                        labels[modal.appointment?.status] ||
                        modal.appointment?.status
                      }
                    />
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      Vehicle
                    </div>
                    <b>
                      {modal.appointment?.vehicle?.year}{" "}
                      {modal.appointment?.vehicle?.make}{" "}
                      {modal.appointment?.vehicle?.model}
                    </b>
                    <div className="text-slate-500">
                      Plate: {modal.appointment?.vehicle?.plate_number}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      Service
                    </div>
                    <b>{modal.appointment?.service?.name}</b>
                    <div className="text-slate-500">
                      {modal.appointment?.service?.estimated_duration_minutes}{" "}
                      minutes
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      Requested schedule
                    </div>
                    <b>
                      {new Date(modal.appointment?.start_at).toLocaleString()}
                    </b>
                    <div className="text-slate-500">
                      Ends{" "}
                      {new Date(modal.appointment?.end_at).toLocaleString()}
                    </div>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 p-4 text-sm">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    Customer concern / booking note
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-slate-700">
                    {modal.appointment?.notes || "No concern or note provided."}
                  </p>
                  {modal.appointment?.cancellation_reason && (
                    <p className="mt-3 border-t border-slate-100 pt-3 text-red-600">
                      <b>Cancellation reason:</b>{" "}
                      {modal.appointment.cancellation_reason}
                    </p>
                  )}
                </div>
                {modal.appointment?.history?.length > 0 && (
                  <div className="rounded-xl border border-slate-200 p-4 text-xs">
                    <div className="mb-2 text-[10px] font-bold uppercase text-slate-400">
                      Decision history
                    </div>
                    {modal.appointment.history.map((entry: any) => (
                      <div
                        key={entry.id}
                        className="border-t border-slate-100 py-2 first:border-0"
                      >
                        <b>{entry.action.replaceAll("_", " ")}</b>
                        <div className="text-slate-500">
                          {new Date(entry.created_at).toLocaleString()}
                          {entry.details ? ` · ${entry.details}` : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                  {modal.appointment?.status === "requested" && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        action(() =>
                          staffApi.confirmAppointment(modal.appointment.id),
                        )
                      }
                      className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                    >
                      Confirm appointment
                    </button>
                  )}
                  {["requested", "confirmed"].includes(
                    modal.appointment?.status,
                  ) && (
                    <>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => openRescheduleModal(modal.appointment)}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold"
                      >
                        Reschedule
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => openCancelModal(modal.appointment)}
                        className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-600"
                      >
                        Cancel appointment
                      </button>
                    </>
                  )}
                  {modal.appointment?.status === "confirmed" &&
                    !jobs.some(
                      (j) => j.appointment_id === modal.appointment.id,
                    ) && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => openJobModal(modal.appointment)}
                        className="rounded-lg border border-blue-200 px-3 py-2 text-xs font-bold text-blue-600"
                      >
                        Create repair job
                      </button>
                    )}
                </div>
              </>
            )}
            {modal.kind === "job" && (
              <>
                <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                  <b>{modal.appointment?.customer?.user?.name}</b>
                  <div>
                    {modal.appointment?.vehicle?.year}{" "}
                    {modal.appointment?.vehicle?.make}{" "}
                    {modal.appointment?.vehicle?.model} ·{" "}
                    {modal.appointment?.vehicle?.plate_number}
                  </div>
                </div>
                <Field label="Customer concern">
                  <textarea
                    required
                    autoFocus
                    value={complaint}
                    onChange={(e) => setComplaint(e.target.value)}
                    rows={5}
                    maxLength={2000}
                    placeholder="Describe the customer's reported concern..."
                    className="input-style resize-none"
                  />
                </Field>
              </>
            )}
            {modal.kind === "estimate" && (
              <>
                <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                  <b>{modal.job?.job_number}</b>
                  <div>
                    {modal.job?.vehicle?.year} {modal.job?.vehicle?.make}{" "}
                    {modal.job?.vehicle?.model} ·{" "}
                    {modal.job?.vehicle?.plate_number}
                  </div>
                </div>
                <Field label="Recommended repair">
                  <textarea
                    required
                    autoFocus
                    value={estimateDescription}
                    onChange={(e) => setEstimateDescription(e.target.value)}
                    rows={3}
                    maxLength={2000}
                    placeholder="Explain the recommended repair..."
                    className="input-style resize-none"
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Labor description">
                    <input
                      value={laborDescription}
                      onChange={(e) => setLaborDescription(e.target.value)}
                      className="input-style"
                    />
                  </Field>
                  <Field label="Labor amount (₱)">
                    <input
                      required
                      type="number"
                      min="0"
                      step="1"
                      value={laborAmount}
                      onChange={(e) => setLaborAmount(e.target.value)}
                      className="input-style"
                    />
                  </Field>
                  <Field label="Parts description">
                    <input
                      value={partsDescription}
                      onChange={(e) => setPartsDescription(e.target.value)}
                      className="input-style"
                    />
                  </Field>
                  <Field label="Parts quantity">
                    <input
                      required
                      type="number"
                      min="1"
                      step="1"
                      value={partsQuantity}
                      onChange={(e) => setPartsQuantity(e.target.value)}
                      className="input-style"
                    />
                  </Field>
                  <Field label="Parts unit price (₱)">
                    <input
                      required
                      type="number"
                      min="0"
                      step="1"
                      value={partsUnitPrice}
                      onChange={(e) => setPartsUnitPrice(e.target.value)}
                      className="input-style"
                    />
                  </Field>
                </div>
                <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-800">
                  Estimated total:{" "}
                  <b>
                    ₱
                    {(
                      Math.max(0, Number(laborAmount) || 0) +
                      Math.max(0, Number(partsQuantity) || 0) *
                        Math.max(0, Number(partsUnitPrice) || 0)
                    ).toLocaleString()}
                  </b>
                </div>
              </>
            )}
            {modal.kind === "reschedule" && (
              <>
                <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                  <b>{modal.appointment?.customer?.user?.name}</b>
                  <div>
                    Current:{" "}
                    {new Date(modal.appointment?.start_at).toLocaleString()}
                  </div>
                </div>
                <Field label="New date and time">
                  <input
                    required
                    autoFocus
                    type="datetime-local"
                    value={rescheduleDate}
                    onChange={(e) => setRescheduleDate(e.target.value)}
                    className="input-style"
                  />
                </Field>
                <p className="text-[11px] text-slate-500">
                  The backend will validate operating hours, closed days,
                  capacity, and conflicts before saving.
                </p>
              </>
            )}
            {modal.kind === "cancel" && (
              <>
                <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                  <b>{modal.appointment?.customer?.user?.name}</b>
                  <div>
                    {new Date(modal.appointment?.start_at).toLocaleString()} ·{" "}
                    {modal.appointment?.service?.name}
                  </div>
                  <div>
                    {modal.appointment?.vehicle?.make}{" "}
                    {modal.appointment?.vehicle?.model} ·{" "}
                    {modal.appointment?.vehicle?.plate_number}
                  </div>
                </div>
                <Field label="Reason for cancellation">
                  <textarea
                    required
                    autoFocus
                    value={cancellationReason}
                    onChange={(e) => setCancellationReason(e.target.value)}
                    rows={4}
                    maxLength={1000}
                    placeholder="Explain why the workshop is cancelling this appointment..."
                    className="input-style resize-none"
                  />
                </Field>
                <p className="text-[11px] text-slate-500">
                  The customer will receive this reason in their cancellation
                  notification and the decision will be recorded in appointment
                  history.
                </p>
              </>
            )}
            {modal.kind !== "review" && (
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
                >
                  {saving
                    ? "Saving..."
                    : modal.kind === "job"
                      ? "Create repair job"
                      : modal.kind === "estimate"
                        ? "Send estimate"
                        : modal.kind === "reschedule"
                          ? "Save new schedule"
                          : "Cancel appointment"}
                </button>
              </div>
            )}
            {modal.kind === "review" && (
              <div className="flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold"
                >
                  Close
                </button>
              </div>
            )}
          </form>
        </Modal>
      )}
    </div>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="advisor-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 id="advisor-modal-title" className="text-xl font-bold">
            {title}
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xl leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close dialog"
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-xs font-bold text-slate-600">
      {label}
      <span className="mt-1 block">{children}</span>
    </label>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="sf-card p-4">
      <h2 className="mb-3 text-base font-bold">{title}</h2>
      {children}
    </section>
  );
}
function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="sf-card p-4">
      <div className="text-3xl font-bold">{value}</div>
      <div className="mt-1 text-xs text-slate-500">{label}</div>
    </div>
  );
}
function Status({ label }: { label: string }) {
  return <span className="sf-status">{label}</span>;
}
