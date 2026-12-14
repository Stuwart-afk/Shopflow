import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { toLocalDateKey, type BookingSlot } from "./bookingSlots";

export function useBookingSlots(
  day: Date | undefined,
  durationMinutes: number,
  excludeAppointmentId?: string,
) {
  const [attempt, setAttempt] = useState(0);
  const date = day && toLocalDateKey(day);
  const request = useMemo(
    () => date ? { date, durationMinutes, excludeAppointmentId, attempt } : null,
    [date, durationMinutes, excludeAppointmentId, attempt],
  );
  const [result, setResult] = useState<{
    request: NonNullable<typeof request>;
    slots: BookingSlot[];
    selected?: BookingSlot;
    error: string;
  }>();

  useEffect(() => {
    if (!request) return;
    let cancelled = false;
    api.getAppointmentAvailability({
      date: request.date,
      durationMinutes: request.durationMinutes,
      excludeAppointmentId: request.excludeAppointmentId,
    }).then((response) => {
      if (cancelled) return;
      if (response?.date !== request.date || !Array.isArray(response.slots)) {
        throw new Error("Unexpected availability response");
      }
      const slots: BookingSlot[] = response.slots.filter((s: BookingSlot) => !s.isPast);
      setResult({ request, slots, selected: slots.find(s => !s.isFull), error: "" });
    }).catch(() => {
      if (!cancelled) setResult({
        request, slots: [], error: "Could not load available times. Please try again.",
      });
    });
    return () => { cancelled = true; };
  }, [request]);

  // Invalidate the previous selection during render, before the fetch effect runs.
  const current = result?.request === request ? result : undefined;
  return {
    slots: current?.slots ?? [],
    selected: current?.selected,
    loadingSlots: !!request && !current,
    slotError: current?.error ?? "",
    retrySlots: () => setAttempt(n => n + 1),
    selectSlot: (slot: BookingSlot) => {
      if (current?.slots.includes(slot) && !slot.isFull) {
        setResult({ ...current, selected: slot });
      }
    },
  };
}
