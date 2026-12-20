import { BadRequestException } from '@nestjs/common';
import {
  getWorkshopDayBounds,
  getWorkshopTimeParts,
  parseTimeMinutes,
  peakBookedBays,
  resolveOperatingHours,
} from './appointment.domain.js';

const MIN = 60_000;
const DAY = 1440 * MIN;
function minutesSetting(key: string, fallback: number) {
  const value = Number(process.env[key] || fallback);
  return Number.isInteger(value) && value >= 0 && value <= 1440
    ? value
    : fallback;
}
export const leadMinutes = minutesSetting('CUSTOMER_LEAD_MINUTES', 120);
export const graceMinutes = minutesSetting('NO_SHOW_GRACE_MINUTES', 30);
export const changeMinutes = minutesSetting('CUSTOMER_CHANGE_MINUTES', 120);
export const terminal = ['cancelled', 'delivered', 'ready_for_pickup'];

type Hours = {
  day_of_week: number;
  open_time: string;
  close_time: string;
  is_closed: boolean;
  capacity: number;
};
type Interval = { start_at: Date; end_at: Date };
type Service = { estimated_duration_minutes: number };
export type Visit = {
  booked_minutes?: number | null;
  start_at: Date;
  service: Service;
  services?: { service: Service }[];
};
export type Work = {
  id: string;
  status: string;
  work_started_at: Date | null;
  status_history?: { new_status: string; changed_at: Date }[];
};

export function durationOf(
  visit: Pick<Visit, 'services' | 'service' | 'booked_minutes'>,
) {
  if (visit.booked_minutes != null) return visit.booked_minutes;
  const services = visit.services?.length
    ? visit.services.map((row) => row.service)
    : [visit.service];
  return services.reduce((sum, service) => {
    const minutes = service?.estimated_duration_minutes;
    if (!Number.isSafeInteger(minutes) || minutes < 15 || minutes > 1440)
      throw new BadRequestException('Every service needs a valid duration.');
    return sum + minutes;
  }, 0);
}

export function bookingState<T extends { status: string; start_at: Date }>(
  a: T,
  now = Date.now(),
) {
  const expired = a.status === 'requested' && +a.start_at <= now;
  return {
    ...a,
    status: expired ? 'expired' : a.status,
    no_show_after: new Date(+a.start_at + graceMinutes * MIN),
    customer_change_until: new Date(+a.start_at - changeMinutes * MIN),
  };
}

type Shift = Interval & {
  capacity: number;
  date: string;
  reason: string | null;
  open: string;
  close: string;
};
export class WorkshopCalendar {
  private readonly days = new Map<number, Shift>();
  private readonly closed = new Map<string, string>();
  constructor(
    private readonly hours: Hours[],
    holidays: { date: Date; reason?: string | null }[],
  ) {
    for (const row of holidays)
      this.closed.set(
        getWorkshopTimeParts(row.date).dateKey,
        row.reason || 'Workshop closed',
      );
  }

  shift(dayStart: Date): Shift {
    const known = this.days.get(+dayStart);
    if (known) return known;
    const { dateKey, dayOfWeek } = getWorkshopTimeParts(dayStart);
    const hours = resolveOperatingHours(
      this.hours.find((h) => h.day_of_week === dayOfWeek),
    );
    const open = parseTimeMinutes(hours.open_time);
    const close = parseTimeMinutes(hours.close_time);
    const reason =
      this.closed.get(dateKey) ??
      (hours.is_closed ||
      hours.capacity <= 0 ||
      open === null ||
      close === null ||
      open >= close
        ? 'Workshop closed'
        : null);
    const shift = {
      date: dateKey,
      reason,
      capacity: reason ? 0 : hours.capacity,
      open: hours.open_time,
      close: hours.close_time,
      start_at: new Date(+dayStart + (open ?? 0) * MIN),
      end_at: new Date(+dayStart + (close ?? 0) * MIN),
    };
    this.days.set(+dayStart, shift);
    return shift;
  }

  // Only working minutes count. A single reservation can span several shifts.
  plan(start: Date, minutes: number, holds: Interval[] = []): Interval[] {
    if (!Number.isSafeInteger(minutes) || minutes < 15 || minutes > 21 * 1440)
      throw new BadRequestException('Invalid service duration.');
    const { dayStart } = getWorkshopDayBounds(start);
    let left = minutes * MIN;
    const parts: Interval[] = [];
    for (let i = 0; i < 366 && left > 0; i++) {
      const day = this.shift(new Date(+dayStart + i * DAY));
      if (day.reason) continue;
      let cursor = Math.max(+start, +day.start_at);
      const useUntil = (limit: number) => {
        const used = Math.min(left, limit - cursor);
        if (used <= 0) return;
        parts.push({
          start_at: new Date(cursor),
          end_at: new Date(cursor + used),
        });
        left -= used;
        cursor += used;
      };
      for (const hold of holds) {
        if (+hold.end_at <= cursor || +hold.start_at >= +day.end_at) continue;
        useUntil(+hold.start_at);
        cursor = Math.max(cursor, +hold.end_at);
      }
      useUntil(+day.end_at);
    }
    if (left > 0)
      throw new BadRequestException(
        'Insufficient workshop hours in the next year. Check the calendar or service duration.',
      );
    return parts;
  }

  reserve(start: Date, minutes: number) {
    const day = this.shift(getWorkshopDayBounds(start).dayStart);
    if (day.reason)
      throw new BadRequestException(
        'The workshop is closed on the selected date',
      );
    if (
      start < day.start_at ||
      start >= day.end_at ||
      (+start - +day.start_at) % (30 * MIN) !== 0
    )
      throw new BadRequestException(
        'Choose an available half-hour start within operating hours.',
      );
    return this.plan(start, minutes);
  }

  remaining(parts: Interval[], reservations: Interval[]) {
    return Math.max(
      0,
      Math.min(
        ...parts.map((p) => {
          const day = this.shift(getWorkshopDayBounds(p.start_at).dayStart);
          return (
            day.capacity - peakBookedBays(reservations, p.start_at, p.end_at)
          );
        }),
      ),
    );
  }

  estimate(job: Work, visit: Visit, override?: Date | null) {
    if (terminal.includes(job.status))
      return { estimated_completion_at: null, completion_source: 'closed' };
    if (override)
      return {
        estimated_completion_at: override,
        completion_source: 'advisor',
      };
    if (job.status === 'on_hold')
      return { estimated_completion_at: null, completion_source: 'paused' };
    const start = job.work_started_at ?? visit.start_at;
    const holds: Interval[] = [];
    let paused: Date | undefined;
    for (const event of job.status_history ?? []) {
      if (event.new_status === 'on_hold') paused ??= event.changed_at;
      else if (paused) {
        holds.push({ start_at: paused, end_at: event.changed_at });
        paused = undefined;
      }
    }
    try {
      const end = this.plan(start, durationOf(visit), holds).at(-1)!.end_at;
      return {
        estimated_completion_at: end,
        completion_source: job.work_started_at ? 'work_start' : 'appointment',
      };
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      return {
        estimated_completion_at: null,
        completion_source: 'unavailable',
      };
    }
  }
}
