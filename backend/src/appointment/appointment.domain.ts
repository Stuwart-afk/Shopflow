import { BadRequestException, ConflictException } from '@nestjs/common';

export const DEFAULT_WORKSHOP_TIMEZONE =
  process.env.WORKSHOP_TIMEZONE || 'Asia/Manila';

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export type WorkshopTimeParts = {
  year: number;
  month: number;
  day: number;
  dayOfWeek: number;
  minutesOfDay: number;
  dateKey: string;
};

export function getWorkshopTimeParts(
  date: Date,
  timeZone: string = DEFAULT_WORKSHOP_TIMEZONE,
): WorkshopTimeParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? '';

  const year = Number(get('year'));
  const month = Number(get('month'));
  const day = Number(get('day'));
  const hour = Number(get('hour')) % 24;
  const minute = Number(get('minute'));
  const dayOfWeek = WEEKDAY_INDEX[get('weekday')] ?? date.getDay();

  return {
    year,
    month,
    day,
    dayOfWeek,
    minutesOfDay: hour * 60 + minute,
    dateKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

export function getWorkshopDayBounds(
  date: Date,
  timeZone: string = DEFAULT_WORKSHOP_TIMEZONE,
): { dayStart: Date; dayEnd: Date } {
  const parts = getWorkshopTimeParts(date, timeZone);
  const localAsUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    Math.floor(parts.minutesOfDay / 60),
    parts.minutesOfDay % 60,
    0,
    0,
  );
  const offsetMs =
    Math.round((localAsUtcMs - date.getTime()) / 60_000) * 60_000;
  const dayStartMs =
    Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0) - offsetMs;
  const dayStart = new Date(dayStartMs);
  const dayEnd = new Date(dayStartMs + 24 * 60 * 60 * 1000);
  return { dayStart, dayEnd };
}

export function parseTimeMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function assertWithinOperatingHours(
  startAt: Date,
  endAt: Date,
  hours: { open_time: string; close_time: string; is_closed: boolean } | null,
  closedDay: { id: string } | null,
  timeZone: string = DEFAULT_WORKSHOP_TIMEZONE,
) {
  const startParts = getWorkshopTimeParts(startAt, timeZone);
  const endParts = getWorkshopTimeParts(endAt, timeZone);
  if (startParts.dateKey !== endParts.dateKey) {
    throw new BadRequestException(
      'Appointments must start and finish on the same day',
    );
  }
  if (closedDay || hours?.is_closed) {
    throw new BadRequestException(
      'The workshop is closed on the selected date',
    );
  }
  const openingMinutes = parseTimeMinutes(hours?.open_time ?? '08:00');
  const closingMinutes = parseTimeMinutes(hours?.close_time ?? '17:00');
  if (
    openingMinutes === null ||
    closingMinutes === null ||
    startParts.minutesOfDay < openingMinutes ||
    endParts.minutesOfDay > closingMinutes
  ) {
    throw new BadRequestException(
      `Appointments must be between ${hours?.open_time ?? '08:00'} and ${hours?.close_time ?? '17:00'}`,
    );
  }
}

export function assertConcurrentCapacityAvailable(params: {
  capacity: number;
  overlappingConfirmedCount: number;
  todayActiveJobCount: number;
  isTargetToday: boolean;
}) {
  const used =
    params.overlappingConfirmedCount +
    (params.isTargetToday ? params.todayActiveJobCount : 0);
  if (used >= params.capacity) {
    throw new ConflictException(
      'The selected time slot has reached its concurrent capacity',
    );
  }
}

export function assertVehicleHasNoConflict(params: {
  hasActiveRepairJob: boolean;
  hasOverlappingAppointment: boolean;
}) {
  if (params.hasActiveRepairJob) {
    throw new ConflictException(
      'This vehicle already has an active repair job in the workshop',
    );
  }
  if (params.hasOverlappingAppointment) {
    throw new ConflictException(
      'This vehicle already has an appointment during that time',
    );
  }
}

export type SlotAvailability = {
  time: string;
  startAt: string;
  endAt: string;
  remaining: number;
  isFull: boolean;
  isPast: boolean;
};

export function getWorkshopDateKeyBounds(
  dateKey: string,
  timeZone: string = DEFAULT_WORKSHOP_TIMEZONE,
): { dayStart: Date; dayEnd: Date; dateKey: string; dayOfWeek: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) {
    throw new BadRequestException('Date must use YYYY-MM-DD format');
  }
  const probe = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0),
  );
  const { dayStart, dayEnd } = getWorkshopDayBounds(probe, timeZone);
  const parts = getWorkshopTimeParts(probe, timeZone);
  return { dayStart, dayEnd, dateKey: parts.dateKey, dayOfWeek: parts.dayOfWeek };
}

export function computeDailySlotsAvailability(params: {
  dayStart: Date;
  hours: {
    open_time: string;
    close_time: string;
    is_closed: boolean;
    capacity: number;
  } | null;
  closedDay: { reason?: string | null } | null;
  durationMinutes: number;
  confirmedAppointments: Array<{ start_at: Date; end_at: Date }>;
  todayActiveJobs: Array<{
    appointment?: { start_at: Date; end_at: Date; status: string } | null;
  }>;
  isTargetToday: boolean;
  nowMs?: number;
}): {
  isClosed: boolean;
  closedReason: string | null;
  openTime: string | null;
  closeTime: string | null;
  capacity: number;
  slots: SlotAvailability[];
} {
  const { dayStart, hours, closedDay, durationMinutes, confirmedAppointments, todayActiveJobs, isTargetToday } = params;
  const nowMs = params.nowMs ?? Date.now();
  if (closedDay || hours?.is_closed) {
    return {
      isClosed: true,
      closedReason: closedDay?.reason ?? null,
      openTime: hours?.open_time ?? null,
      closeTime: hours?.close_time ?? null,
      capacity: hours?.capacity ?? 0,
      slots: [],
    };
  }
  const effectiveHours = hours ?? {
    open_time: '08:00',
    close_time: '17:00',
    is_closed: false,
    capacity: 4,
  };
  const openMinutes = parseTimeMinutes(effectiveHours.open_time) ?? 8 * 60;
  const closeMinutes = parseTimeMinutes(effectiveHours.close_time) ?? 17 * 60;
  const duration = Math.max(15, durationMinutes || 30);
  const latestStart = closeMinutes - duration;
  const slots: SlotAvailability[] = [];

  for (let mins = openMinutes; mins <= latestStart; mins += 30) {
    const slotStart = new Date(dayStart.getTime() + mins * 60_000);
    const slotEnd = new Date(slotStart.getTime() + duration * 60_000);
    const overlappingConfirmedCount = confirmedAppointments.filter(
      (a) =>
        new Date(a.start_at) < slotEnd && new Date(a.end_at) > slotStart,
    ).length;
    const extraTodayActiveCount = isTargetToday
      ? todayActiveJobs.filter((job) => {
          const appt = job.appointment;
          if (!appt) return true;
          const overlapsAsConfirmed =
            appt.status === 'confirmed' &&
            new Date(appt.start_at) < slotEnd &&
            new Date(appt.end_at) > slotStart;
          return !overlapsAsConfirmed;
        }).length
      : 0;
    const used = overlappingConfirmedCount + extraTodayActiveCount;
    const remaining = Math.max(0, effectiveHours.capacity - used);
    const hh = String(Math.floor(mins / 60)).padStart(2, '0');
    const mm = String(mins % 60).padStart(2, '0');
    slots.push({
      time: `${hh}:${mm}`,
      startAt: slotStart.toISOString(),
      endAt: slotEnd.toISOString(),
      remaining,
      isFull: remaining <= 0,
      isPast: slotStart.getTime() <= nowMs,
    });
  }

  return {
    isClosed: false,
    closedReason: null,
    openTime: effectiveHours.open_time,
    closeTime: effectiveHours.close_time,
    capacity: effectiveHours.capacity,
    slots,
  };
}
