"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/api";
import { getErrorMessage, type Customer, type Service } from "@/lib/types";

type Props = {
  open: boolean;
  customers: Customer[];
  services: Service[];
  onClose: () => void;
  onSuccess: (message: string) => void | Promise<void>;
};

function defaultStartLocalIso(): string {
  const defaultStart = new Date(Date.now() + 2 * 60 * 60_000);
  defaultStart.setMinutes(0, 0, 0);
  return new Date(
    defaultStart.getTime() - defaultStart.getTimezoneOffset() * 60_000,
  )
    .toISOString()
    .slice(0, 16);
}

export default function NewAppointmentModal(props: Props) {
  if (!props.open) return null;
  return <NewAppointmentModalBody {...props} />;
}

function NewAppointmentModalBody({
  customers,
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
    () => customers[0]?.vehicles?.[0]?.id || "",
  );
  const [serviceId, setServiceId] = useState(
    () =>
      services.find((s) => s.is_active !== false)?.id || services[0]?.id || "",
  );
  const [startAt, setStartAt] = useState(defaultStartLocalIso);
  const [notes, setNotes] = useState("");

  const [walkInMode, setWalkInMode] = useState(false);
  const [walkInName, setWalkInName] = useState("");
  const [walkInEmail, setWalkInEmail] = useState("");
  const [walkInPhone, setWalkInPhone] = useState("");
  const [walkInPlate, setWalkInPlate] = useState("");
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

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!serviceId || !startAt) {
      setError("Choose a service and date/time.");
      return;
    }

    setSaving(true);
    try {
      let targetCustomerId = customerId;
      let targetVehicleId = vehicleId;

      if (walkInMode) {
        if (
          !walkInName.trim() ||
          !walkInEmail.trim() ||
          !walkInPlate.trim() ||
          !walkInMake.trim() ||
          !walkInModel.trim()
        ) {
          setError("Complete all required walk-in customer and vehicle fields.");
          setSaving(false);
          return;
        }
        const created = await staffApi.createWalkInCustomer({
          name: walkInName.trim(),
          email: walkInEmail.trim(),
          phone: walkInPhone.trim() || undefined,
          plate_number: walkInPlate.trim().toUpperCase(),
          make: walkInMake.trim(),
          model: walkInModel.trim(),
          year: Number(walkInYear) || new Date().getFullYear(),
        });
        const createdCustomer = created.customer;
        targetCustomerId = createdCustomer?.id || "";
        targetVehicleId = created.vehicle?.id || "";
        if (createdCustomer) {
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
        start_at: new Date(startAt).toISOString(),
        notes: notes.trim() || undefined,
      });

      await onSuccess(
        walkInMode
          ? "Walk-in customer registered and appointment confirmed."
          : "Appointment booked and confirmed.",
      );
      onClose();
    } catch (e: unknown) {
      setError(getErrorMessage(e, "Unable to book appointment."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="New appointment"
      onClick={() => {
        if (!saving) onClose();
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
                Phone
                <input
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
                  onChange={(e) => setWalkInPlate(e.target.value.toUpperCase())}
                  placeholder="ABC 1234"
                  className="sf-input mt-1.5 w-full p-2.5 font-mono text-sm font-normal uppercase"
                />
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

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-bold text-slate-600">
              Service *
              <select
                required
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
                className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
              >
                <option value="">Choose service</option>
                {services
                  .filter((service) => service.is_active !== false)
                  .map((service) => (
                    <option key={service.id} value={service.id}>
                      {service.name} · {service.estimated_duration_minutes} min
                    </option>
                  ))}
              </select>
            </label>
            <label className="block text-xs font-bold text-slate-600">
              Date and time *
              <input
                required
                type="datetime-local"
                value={startAt}
                onChange={(e) => setStartAt(e.target.value)}
                className="sf-input mt-1.5 w-full p-2.5 text-sm font-normal"
              />
            </label>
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
              disabled={saving}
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
