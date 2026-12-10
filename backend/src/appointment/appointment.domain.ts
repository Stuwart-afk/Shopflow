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
