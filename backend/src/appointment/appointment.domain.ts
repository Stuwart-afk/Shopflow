import { BadRequestException, ConflictException } from '@nestjs/common';

export const DEFAULT_WORKSHOP_TIMEZONE =
  process.env.WORKSHOP_TIMEZONE || 'Asia/Manila';

export const DEFAULT_OPERATING_HOURS = {
  open_time: '08:00',
  close_time: '17:00',
  is_closed: false,
  capacity: 4,
} as const;

export const BOOKABLE_APPOINTMENT_STATUSES = [
  'requested',
  'confirmed',
] as const;

export type AppointmentStatus =
  | 'requested'
  | 'confirmed'
  | 'checked_in'
  | 'completed'
  | 'cancelled'
  | 'expired'
  | 'no_show';

const ALLOWED_APPOINTMENT_TRANSITIONS: Record<
  AppointmentStatus,
  AppointmentStatus[]
> = {
  requested: ['confirmed', 'cancelled', 'requested'],
  confirmed: ['checked_in', 'cancelled', 'no_show', 'requested', 'confirmed'],
  checked_in: ['completed'],
  completed: [],
  cancelled: [],
  no_show: [],
  expired: [],
};

export function assertAppointmentTransition(
  currentStatus: string,
  targetStatus: AppointmentStatus,
  customMessage?: string,
) {
  const allowed =
    ALLOWED_APPOINTMENT_TRANSITIONS[currentStatus as AppointmentStatus] ?? [];
  if (!allowed.includes(targetStatus)) {
    throw new BadRequestException(
      customMessage ??
        `Cannot transition appointment from ${currentStatus} to ${targetStatus}`,
    );
  }
}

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

const formatters = new Map<string, Intl.DateTimeFormat>();
export function getWorkshopTimeParts(
  date: Date,
  timeZone: string = DEFAULT_WORKSHOP_TIMEZONE,
): WorkshopTimeParts {
  const formatter =
    formatters.get(timeZone) ??
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    });
  formatters.set(timeZone, formatter);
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
  const offsetMs = localAsUtcMs - Math.floor(date.getTime() / 60000) * 60000;
  const dayStartMs =
    Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0) - offsetMs;
  const dayStart = new Date(dayStartMs);
  const dayEnd = new Date(dayStartMs + 24 * 60 * 60 * 1000);
  return { dayStart, dayEnd };
}

export function parseTimeMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  if (Number(match[1]) > 23 || Number(match[2]) > 59) return null;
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

export function resolveOperatingHours(
  hours:
    | {
        open_time: string;
        close_time: string;
        is_closed: boolean;
        capacity: number;
      }
    | null
    | undefined,
) {
  return hours ?? { ...DEFAULT_OPERATING_HOURS };
}

export function assertConcurrentCapacityAvailable(params: {
  capacity: number;
  overlappingBookedCount?: number;
  overlappingConfirmedCount?: number;
  todayActiveJobCount: number;
  isTargetToday: boolean;
}) {
  const overlapping =
    params.overlappingBookedCount ?? params.overlappingConfirmedCount ?? 0;
  const used =
    overlapping + (params.isTargetToday ? params.todayActiveJobCount : 0);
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
    Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      12,
      0,
      0,
    ),
  );
  if (probe.toISOString().slice(0, 10) !== dateKey.trim())
    throw new BadRequestException('Invalid calendar date');
  const { dayStart, dayEnd } = getWorkshopDayBounds(probe, timeZone);
  const parts = getWorkshopTimeParts(probe, timeZone);
  return {
    dayStart,
    dayEnd,
    dateKey: parts.dateKey,
    dayOfWeek: parts.dayOfWeek,
  };
}

// End events precede starts at the same instant so bays can be reused.
export function peakBookedBays(
  bookings: Array<{ start_at: Date; end_at: Date }>,
  start: Date,
  end: Date,
): number {
  const events: [number, number][] = [];
  for (const booking of bookings) {
    const from = Math.max(+start, +booking.start_at);
    const to = Math.min(+end, +booking.end_at);
    if (from < to) events.push([from, 1], [to, -1]);
  }
  events.sort(([a, x], [b, y]) => a - b || x - y);
  let occupied = 0;
  let peak = 0;
  for (const [, change] of events) {
    occupied += change;
    peak = Math.max(peak, occupied);
  }
  return peak;
}

export type BookableDateSummary = {
  date: string;
  dayOfWeek: number;
  isClosed: boolean;
  closedReason: string | null;
  openTime: string | null;
  closeTime: string | null;
  capacity: number;
};

export function computeBookableDates(params: {
  operatingHours: Array<{
    day_of_week: number;
    open_time: string;
    close_time: string;
    is_closed: boolean;
    capacity: number;
  }>;
  closedDays: Array<{ date: Date; reason?: string | null }>;
  days?: number;
  now?: Date;
  timeZone?: string;
}): BookableDateSummary[] {
  const timeZone = params.timeZone ?? DEFAULT_WORKSHOP_TIMEZONE;
  const days = Math.min(31, Math.max(1, params.days ?? 14));
  const now = params.now ?? new Date();
  const todayParts = getWorkshopTimeParts(now, timeZone);
  const hoursByDay = new Map(
    params.operatingHours.map((item) => [item.day_of_week, item]),
  );
  const closedByDateKey = new Map(
    params.closedDays.map((item) => [
      getWorkshopTimeParts(new Date(item.date), timeZone).dateKey,
      item,
    ]),
  );

  const result: BookableDateSummary[] = [];
  for (let offset = 0; offset < days; offset += 1) {
    const probe = new Date(
      Date.UTC(
        todayParts.year,
        todayParts.month - 1,
        todayParts.day + offset,
        12,
        0,
        0,
      ),
    );
    const parts = getWorkshopTimeParts(probe, timeZone);
    const hours = hoursByDay.get(parts.dayOfWeek);
    const closedDay = closedByDateKey.get(parts.dateKey);
    const isClosed = Boolean(
      closedDay || hours?.is_closed || hours?.capacity === 0,
    );
    const effective = resolveOperatingHours(hours);
    result.push({
      date: parts.dateKey,
      dayOfWeek: parts.dayOfWeek,
      isClosed,
      closedReason: closedDay?.reason ?? null,
      openTime: isClosed ? null : effective.open_time,
      closeTime: isClosed ? null : effective.close_time,
      capacity: isClosed ? 0 : effective.capacity,
    });
  }
  return result;
}

export function detectOverloadedAppointmentIds(params: {
  capacity: number;
  todayActiveJobCount: number;
  upcomingConfirmedAppointments: Array<{
    id: string;
    start_at: Date;
    end_at: Date;
  }>;
}): string[] {
  if (params.capacity <= 0) {
    return params.upcomingConfirmedAppointments.map((a) => a.id);
  }
  const overloaded = new Set<string>();
  for (const target of params.upcomingConfirmedAppointments) {
    const start = new Date(target.start_at);
    const end = new Date(target.end_at);
    const overlappingConfirmed = peakBookedBays(
      params.upcomingConfirmedAppointments,
      start,
      end,
    );
    if (params.todayActiveJobCount + overlappingConfirmed > params.capacity) {
      overloaded.add(target.id);
    }
  }
  return Array.from(overloaded);
}
