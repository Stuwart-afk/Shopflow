import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { parseTimeMinutes } from '../appointment/appointment.domain.js';
import {
  WorkshopCalendar,
  durationOf,
} from '../appointment/workshop-calendar.js';
import { lockSchedule, loadReservations } from '../appointment/scheduling.js';
import type {
  CalendarDto,
  OperatingHourDto,
  ClosedDayDto,
} from './dto/settings.dto.js';
type DB = Prisma.TransactionClient;
export async function currentCalendar(tx: DB) {
  const hours = await tx.operatingHour.findMany({
    orderBy: { day_of_week: 'asc' },
  });
  const closed = await tx.closedDay.findMany({ orderBy: { date: 'asc' } });
  return {
    hours,
    closed,
    version: createHash('sha256')
      .update(JSON.stringify([hours, closed]))
      .digest('hex'),
  };
}
export async function changeCalendar(
  tx: DB,
  actor: string,
  input:
    | CalendarDto
    | { hour: OperatingHourDto }
    | { add: ClosedDayDto }
    | { remove: string },
) {
  await lockSchedule(tx);
  const before = await currentCalendar(tx);
  const full = 'hours' in input;
  if (full && input.version !== before.version)
    throw new ConflictException(
      'Calendar changed. Reload and review the new hours.',
    );
  const hours = (
    full
      ? input.hours
      : 'hour' in input
        ? [
            ...before.hours.filter(
              (h) => h.day_of_week !== input.hour.day_of_week,
            ),
            input.hour,
          ]
        : before.hours
  ).map(({ day_of_week, open_time, close_time, is_closed, capacity }) => ({
    day_of_week,
    open_time,
    close_time,
    is_closed: is_closed ?? false,
    capacity,
  }));
  if (new Set(hours.map((h) => h.day_of_week)).size !== hours.length)
    throw new BadRequestException('Each weekday must appear once.');
  for (const h of hours) {
    const a = parseTimeMinutes(h.open_time),
      b = parseTimeMinutes(h.close_time);
    if (
      a === null ||
      b === null ||
      (!h.is_closed && (a >= b || h.capacity < 1))
    )
      throw new BadRequestException(
        'Open days need valid hours and at least one bay.',
      );
  }
  const date = (v: string) => new Date(v.slice(0, 10) + 'T00:00:00Z');
  const closed = full
    ? input.closed.map((c) => ({
        date: date(c.date),
        reason: c.reason ?? null,
      }))
    : before.closed
        .filter((c) =>
          'remove' in input
            ? c.id !== input.remove
            : 'add' in input
              ? +c.date !== +date(input.add.date)
              : true,
        )
        .map(({ date, reason }) => ({ date, reason }));
  if ('add' in input)
    closed.push({
      date: date(input.add.date),
      reason: input.add.reason ?? null,
    });
  if (new Set(closed.map((c) => +c.date)).size !== closed.length)
    throw new BadRequestException('Duplicate closure date.');
  const next = new WorkshopCalendar(hours, closed),
    now = new Date();
  const conflicts = await calendarConflicts(tx, next, now);
  if (full && input.preview) return { conflicts };
  if (conflicts.length)
    throw new ConflictException({
      message: 'Resolve confirmed appointments before publishing.',
      conflicts,
    });
  for (const h of hours)
    await tx.operatingHour.upsert({
      where: { day_of_week: h.day_of_week },
      create: h,
      update: h,
    });
  await tx.closedDay.deleteMany({
    where: { date: { notIn: closed.map((c) => c.date) } },
  });
  for (const c of closed)
    await tx.closedDay.upsert({
      where: { date: c.date },
      create: c,
      update: { reason: c.reason },
    });
  const after = await currentCalendar(tx);
  await tx.auditLog.create({
    data: {
      actor_id: actor,
      action: 'calendar_published',
      entity_type: 'calendar',
      entity_id: 'workshop',
      details: JSON.stringify({ before, after }),
    },
  });
  if ('hour' in input)
    return after.hours.find((h) => h.day_of_week === input.hour.day_of_week);
  if ('add' in input)
    return after.closed.find((c) => +c.date === +date(input.add.date));
  return { conflicts, message: 'Calendar published' };
}
export async function calendarConflicts(
  tx: DB,
  next: WorkshopCalendar,
  now: Date,
) {
  const bookings = await tx.appointment.findMany({
    where: {
      status: 'confirmed',
      end_at: { gt: now },
      OR: [{ repair_job: null }, { repair_job: { checked_in_at: null } }],
    },
    include: {
      vehicle: { select: { plate_number: true } },
      service: { select: { estimated_duration_minutes: true } },
      services: {
        select: { service: { select: { estimated_duration_minutes: true } } },
      },
    },
  });
  const occupied = bookings.length ? await loadReservations(tx, next, now) : [];
  return bookings.flatMap((a) => {
    let reason = '';
    try {
      const parts = next.reserve(a.start_at, durationOf(a));
      if (
        +parts[0].start_at !== +a.start_at ||
        +parts.at(-1)!.end_at > +a.end_at
      )
        reason = 'Outside the reserved hours';
      else if (
        !next.remaining(
          parts,
          occupied.filter((r) => r.id !== a.id),
        )
      )
        reason = 'Bay capacity exceeded';
    } catch (e) {
      if (!(e instanceof BadRequestException)) throw e;
      reason = 'No available shift';
    }
    return reason
      ? [{ id: a.id, plate: a.vehicle.plate_number, start: a.start_at, reason }]
      : [];
  });
}
