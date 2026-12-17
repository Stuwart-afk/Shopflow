"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import {
  describePhPlate,
  formatPhPlateInput,
  isValidPhPlate,
  PH_PLATE_ERROR_MESSAGE,
  PH_PLATE_HINT,
} from "@/lib/plateNumber";
import { getErrorMessage, type Customer, type Service } from "@/lib/types";

type Props = {
  open: boolean;
  customers: Customer[];
  initialVehicle?:string;
  services: Service[];
  onClose: () => void;
  onSuccess: (message: string) => void | Promise<void>;
};

function defaultDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

type AvailabilitySlot = {
  time: string;
  startAt: string;
  endAt: string;
  remaining: number;
  isFull: boolean;
  isPast: boolean;
};

export default function NewAppointmentModal(props: Props) {
  if (!props.open) return null;
  return <NewAppointmentModalBody {...props} />;
}

function NewAppointmentModalBody({
  customers,initialVehicle,
  services,
  onClose,
  onSuccess,
}: Props) {
  const [addedCustomers, setAddedCustomers] = useState<Customer[]>([]);
  const customerList = useMemo(
    () => [
      ...addedCustomers,
      ...customers.filter(
        (item) => !addedCustomers.some((added) => added.id === item.id),
      ),
    ],
    [addedCustomers, customers],
  );
  const [customerId, setCustomerId] = useState(
    () => customers[0]?.id || "",
  );
  const [vehicleId, setVehicleId] = useState(
    () => initialVehicle || customers[0]?.vehicles?.[0]?.id || "",
  );
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(() => {
    const firstId =
      services.find((s) => s.is_active !== false)?.id || services[0]?.id || "";
    return firstId ? [firstId] : [];
  });
  const serviceId = selectedServiceIds[0] || "";
  const [selectedDate, setSelectedDate] = useState(defaultDateKey);
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [slotsClosedReason, setSlotsClosedReason] = useState<string | null>(null);
  const [isDayClosed, setIsDayClosed] = useState(false);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotError, setSlotError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [loadedFor, setLoadedFor] = useState("");
  const [startAt, setStartAt] = useState("");
  const [notes, setNotes] = useState("");

  const [walkInMode, setWalkInMode] = useState(false);
  const [walkInName, setWalkInName] = useState("");
  const [walkInEmail, setWalkInEmail] = useState("");
  const [walkInPhone, setWalkInPhone] = useState("");
  const [walkInPlate, setWalkInPlate] = useState("");
  const walkInPlateInfo = describePhPlate(walkInPlate);
  const [walkInMake, setWalkInMake] = useState("");
  const [walkInModel, setWalkInModel] = useState("");
  const [walkInYear, setWalkInYear] = useState(() =>
    String(new Date().getFullYear()),
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saving, onClose]);

  const selectedCustomer = customerList.find((c) => c.id === customerId);
  const availableVehicles = selectedCustomer?.vehicles || [];
  const activeServices = useMemo(
    () => services.filter((service) => service.is_active !== false),
    [services],
  );
  const totalDurationMinutes = useMemo(() => {
    const selected = activeServices.filter((s) =>
      selectedServiceIds.includes(s.id),
    );
    const total = selected.reduce(
      (sum, s) => sum + (s.estimated_duration_minutes || 0),
      0,
    );
    return total > 0 ? total : 60;
  }, [activeServices, selectedServiceIds]);

  useEffect(() => {
    let cancelled = false;
    async function loadSlots() {
      if (!selectedDate) return;
      setLoadingSlots(true);
      setSlotError(false);
      try {
        const res = await staffApi.appointmentAvailability(
          selectedDate,
          totalDurationMinutes,
        );
        if (cancelled) return;
        setIsDayClosed(res.isClosed);
        setSlotsClosedReason(res.closedReason);
        setSlots(res.slots);
        setLoadedFor(res.date + "/" + totalDurationMinutes);
        setStartAt((prev) => {
          const stillValid = res.slots.some(
            (slot) => slot.startAt === prev && !slot.isFull && !slot.isPast,
          );
          if (stillValid) return prev;
          const firstOpen = res.slots.find(
            (slot) => !slot.isFull && !slot.isPast,
          );
          return firstOpen?.startAt || "";
        });
      } catch {
        if (!cancelled) {
          setSlots([]);
          setSlotError(true);
          setStartAt("");
          setIsDayClosed(false);
          setSlotsClosedReason(null);
        }
      } finally {
        if (!cancelled) setLoadingSlots(false);
      }
    }
    void loadSlots();
    return () => {
      cancelled = true;
    };
  }, [selectedDate, totalDurationMinutes, retry]);

  const validSlot = !loadingSlots && !slotError &&
    loadedFor === selectedDate + "/" + totalDurationMinutes &&
    slots.some(s => s.startAt === startAt && !s.isFull && !s.isPast);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!serviceId || !validSlot) {
      setError("Choose a service and date/time.");
      return;
    }

    setSaving(true);
    try {
      let targetCustomerId = customerId;
      let targetVehicleId = vehicleId;
      let activationSent=false;

      if (walkInMode) {
        if (
          !walkInName.trim() ||
          !walkInEmail.trim() || !walkInPhone.trim() ||
          !walkInPlate.trim() ||
          !walkInMake.trim() ||
          !walkInModel.trim()
        ) {
          setError("Complete all required walk-in customer and vehicle fields.");
          setSaving(false);
          return;
        }
        if (!isValidPhPlate(walkInPlate)) {
          setError(PH_PLATE_ERROR_MESSAGE);
          setSaving(false);
          return;
        }
        const created = await staffApi.createWalkInCustomer({
          name: walkInName.trim(),
          email: walkInEmail.trim(),
          phone: walkInPhone.trim(),
          plate_number: formatPhPlateInput(walkInPlate),
          make: walkInMake.trim(),
          model: walkInModel.trim(),
          year: Number(walkInYear) || new Date().getFullYear(),
        });
        activationSent=!!created.activationSent;
        const createdCustomer = created.customer;
        targetCustomerId = createdCustomer?.id || "";
        targetVehicleId = created.vehicle?.id || "";
        if (createdCustomer) {
          setCustomerId(targetCustomerId);setVehicleId(targetVehicleId);setWalkInMode(false);
          setAddedCustomers((prev) => [
            createdCustomer,
            ...prev.filter((item) => item.id !== createdCustomer.id),
          ]);
        }
      }

      if (!targetCustomerId || !targetVehicleId) {
        setError("Select a customer and vehicle.");
        setSaving(false);
        return;
      }

      await staffApi.createStaffAppointment({
        customer_id: targetCustomerId,
        vehicle_id: targetVehicleId,
        service_id: serviceId,
        service_ids: selectedServiceIds,
        start_at: new Date(startAt).toISOString(),
        notes: notes.trim() || undefined,
      });

      await onSuccess(
        walkInMode
          ? "Walk-in registered and appointment confirmed. "+(activationSent?"Activation email sent.":"Email not sent. Resend activation from Customers.")
          : "Appointment booked and confirmed.",
      );
      onClose();
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to book appointment."));
    } finally {
      setSaving(false);
    }
  };

  const isDirty = Boolean(
    notes.trim() ||
      (walkInMode &&
        (walkInName.trim() ||
          walkInEmail.trim() ||
          walkInPhone.trim() ||
          walkInPlate.trim() ||
          walkInMake.trim() ||
          walkInModel.trim())),
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="New appointment"
      onClick={() => {
        if (!saving && !isDirty) onClose();
      }}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {walkInMode ? "Walk-in customer & appointment" : "New appointment"}
            </h2>
            <p className="text-xs text-slate-500">
              Confirm a scheduled booking or register a walk-in customer on the spot.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            disabled={saving}
            onClick={onClose}
            className="text-xl text-slate-400 hover:text-slate-600"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-6">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-2.5 text-xs">
            <span className="font-semibold text-blue-900">
              {walkInMode ? "Registering a new walk-in customer" : "Customer not registered yet?"}
            </span>
            <button
              type="button"
              onClick={() => {
                setWalkInMode((v) => !v);
                setError("");
              }}
              className="font-bold text-blue-700 hover:underline"
            >
              {walkInMode ? "Use existing customer" : "+ New walk-in customer"}
            </button>
          </div>

          {walkInMode ? (
            <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-600">
                Customer name *
                <input
                  required
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                  placeholder="Juan Dela Cruz"
                  className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-bold text-slate-600">
                Email *
                <input
                  required
                  type="email"
                  value={walkInEmail}
                  onChange={(e) => setWalkInEmail(e.target.value)}
                  placeholder="juan@example.com"
                  className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-bold text-slate-600">
                Phone *
                <input required type="tel"
                  value={walkInPhone}
                  onChange={(e) => setWalkInPhone(e.target.value)}
                  placeholder="0917 000 0000"
                  className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-bold text-slate-600">
                Plate number *
                <input
                  required
                  value={walkInPlate}
                  onChange={(e) => setWalkInPlate(formatPhPlateInput(e.target.value))}
                  placeholder="NCS-3463 or YX-4821"
                  className="sf-input mt-1.5 w-full p-2.5 font-mono text-sm font-normal uppercase"
                />
                <span
                  className={`mt-1 block text-[11px] font-normal ${
                    walkInPlateInfo.isValid ? "font-semibold text-emerald-700" : "text-slate-400"
                  }`}
                >
                  {walkInPlateInfo.isValid ? `✓ ${walkInPlateInfo.label}` : PH_PLATE_HINT}
                </span>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Make *
                <input
                  required
                  value={walkInMake}
                  onChange={(e) => setWalkInMake(e.target.value)}
                  placeholder="Toyota"
                  className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-bold text-slate-600">
                  Model *
                  <input
                    required
                    value={walkInModel}
                    onChange={(e) => setWalkInModel(e.target.value)}
                    placeholder="Vios"
                    className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                  />
                </label>
                <label className="text-xs font-bold text-slate-600">
                  Year *
                  <input
                    required
                    type="number"
                    min={1950}
                    max={2035}
                    value={walkInYear}
                    onChange={(e) => setWalkInYear(e.target.value)}
                    className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                  />
                </label>
              </div>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-bold text-slate-600">
                Customer *
                <select
                  required
                  value={customerId}
                  onChange={(e) => {
                    const nextCustomer = customerList.find(
                      (c) => c.id === e.target.value,
                    );
                    setCustomerId(e.target.value);
                    setVehicleId(nextCustomer?.vehicles?.[0]?.id || "");
                  }}
                  className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                >
                  <option value="">Choose customer</option>
                  {customerList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.user?.name} · {c.user?.email}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-bold text-slate-600">
                Vehicle *
                <select
                  required
                  value={vehicleId}
                  onChange={(e) => setVehicleId(e.target.value)}
                  className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                >
                  <option value="">Choose vehicle</option>
                  {availableVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plate_number} · {v.year} {v.make} {v.model}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                <span>Services * ({totalDurationMinutes} min total)</span>
                <span className="font-normal text-slate-400">
                  Select one or more
                </span>
              </div>
              <div className="mt-1.5 grid max-h-32 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-slate-200 p-2 sm:grid-cols-2">
                {activeServices.map((service) => {
                  const checked = selectedServiceIds.includes(service.id);
                  return (
                    <label
                      key={service.id}
                      className={`flex cursor-pointer items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${
                        checked
                          ? "border-blue-500 bg-blue-50 text-blue-900"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setSelectedServiceIds((prev) =>
                              prev.includes(service.id)
                                ? prev.length > 1
                                  ? prev.filter((id) => id !== service.id)
                                  : prev
                                : [...prev, service.id],
                            );
                          }}
                        />
                        <span className="truncate font-semibold">
                          {service.name}
                        </span>
                      </span>
                      <span className="ml-2 shrink-0 text-[11px] text-slate-500">
                        {service.estimated_duration_minutes}m
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
              <label className="block text-xs font-bold text-slate-600">
                Date *
                <input
                  required
                  type="date"
                  value={selectedDate}
                  min={defaultDateKey()}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
                />
              </label>

              <div>
                <span className="block text-xs font-bold text-slate-600">
                  Available time slot *
                </span>
                {slotError ? (
                  <button type="button" className="text-sm font-bold text-blue-700" onClick={() => setRetry(n=>n+1)}>Unable to load times. Retry</button>
                ) : loadingSlots ? (
                  <p className="mt-2 text-xs text-slate-500">
                    Checking workshop availability...
                  </p>
                ) : isDayClosed ? (
                  <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
                    Workshop closed{slotsClosedReason ? `: ${slotsClosedReason}` : "."}
                  </p>
                ) : slots.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No slots available for this date.
                  </p>
                ) : (
                  <div className="mt-1.5 grid max-h-32 grid-cols-3 gap-1.5 overflow-y-auto sm:grid-cols-4">
                    {slots.map((slot) => {
                      const disabled = slot.isFull || slot.isPast;
                      const selected = startAt === slot.startAt;
                      return (
                        <button
                          key={slot.startAt}
                          type="button"
                          disabled={disabled}
                          onClick={() => setStartAt(slot.startAt)}
                          className={`rounded-lg border px-2 py-1.5 text-left text-xs transition ${
                            selected
                              ? "border-blue-600 bg-blue-600 text-white"
                              : disabled
                                ? "cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400"
                                : "border-slate-200 bg-white text-slate-700 hover:border-blue-300"
                          }`}
                        >
                          <div className="font-bold">{slot.time}</div>
                          <div
                            className={`text-[10px] ${
                              selected ? "text-blue-100" : "text-slate-400"
                            }`}
                          >
                            {slot.isPast
                              ? "Past"
                              : slot.isFull
                                ? "Full"
                                : `${slot.remaining} left`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          <label className="block text-xs font-bold text-slate-600">
            Booking note
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
              placeholder="Optional customer concern or intake note..."
            />
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !validSlot}
              className="sf-primary rounded-lg px-4 py-2 text-xs font-bold disabled:opacity-50"
            >
              {saving ? "Booking..." : "Create appointment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
