import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  WorkshopCalendar,
  durationOf,
  terminal,
  type Visit,
  type Work,
} from './workshop-calendar.js';
import { getWorkshopDayBounds } from './appointment.domain.js';

type DB = Prisma.TransactionClient;
export const adjustmentAction = 'completion_estimate_adjusted';

// One shop, one short write lock. A job may occupy more than one working day.
export async function lockSchedule(db: DB) {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('shopflow:schedule'))`;
}

export async function calendarFrom(db: DB) {
  // Both queries can share one PostgreSQL transaction connection.
  const hours = await db.operatingHour.findMany();
  const closed = await db.closedDay.findMany();
  return new WorkshopCalendar(hours, closed);
}

// A reset is also an event. Never fall back to an older override after a reset.
async function overrides(db: DB, ids: string[]) {
  const result = new Map<string, Date | null>();
  if (!ids.length) return result;
  const events = await db.auditLog.findMany({
    where: {
      action: adjustmentAction,
      entity_type: 'repair_job',
      entity_id: { in: ids },
    },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: { entity_id: true, details: true },
  });
  for (const event of events) {
    if (!result.has(event.entity_id))
      result.set(
        event.entity_id,
        event.details ? new Date(event.details) : null,
      );
  }
  return result;
}

export async function withEstimates<T extends Work & { appointment: Visit }>(
  db: DB,
  jobs: T[],
) {
  if (!jobs.length) return [];
  const [calendar, manual] = await Promise.all([
    calendarFrom(db),
    overrides(
      db,
      jobs.map((j) => j.id),
    ),
  ]);
  return jobs.map((job) => ({
    ...job,
    ...calendar.estimate(job, job.appointment, manual.get(job.id)),
  }));
}

export type Reservation = {
  id: string;
  start_at: Date;
  end_at: Date;
  vehicle_id: string;
};
export async function loadReservations(
  db: DB,
  calendar: WorkshopCalendar,
  now: Date,
  exclude?: string,
) {
  const rows = await db.appointment.findMany({
    where: {
      ...(exclude ? { id: { not: exclude } } : {}),
      OR: [
        {
          status: 'confirmed',
          OR: [
            { end_at: { gt: now } },
            { start_at: { gte: new Date(+now - 366 * 86400000) } },
          ],
        },
        { status: 'requested', start_at: { gt: now } },
        { repair_job: { is: { status: { notIn: terminal } } } },
      ],
    },
    select: {
      id: true,
      vehicle_id: true,
      start_at: true,
      end_at: true,
      service: { select: { estimated_duration_minutes: true } },
      services: {
        select: { service: { select: { estimated_duration_minutes: true } } },
      },
      repair_job: {
        select: {
          id: true,
          status: true,
          work_started_at: true,
          status_history: {
            orderBy: { changed_at: 'asc' },
            select: { changed_at: true, new_status: true },
          },
        },
      },
    },
  });
  const manual = await overrides(
    db,
    rows.flatMap((a) => (a.repair_job ? [a.repair_job.id] : [])),
  );
  return rows.flatMap((a): Reservation[] => {
    const { id, vehicle_id, start_at, end_at } = a;
    const job = a.repair_job;
    if (!job) {
      // Older long visits ended at closing. Extend those reservations across working days.
      let end = end_at;
      try {
        const planned = calendar.plan(start_at, durationOf(a)).at(-1)!.end_at;
        if (planned > end) end = planned;
      } catch (error) {
        if (!(error instanceof BadRequestException)) throw error;
        // Preserve the saved reservation if its catalog entry is no longer valid.
      }
      return end > now ? [{ id, vehicle_id, start_at, end_at: end }] : [];
    }
    if (terminal.includes(job.status)) return [];
    const eta = calendar.estimate(
      job,
      a,
      manual.get(job.id),
    ).estimated_completion_at;
    // An indefinite hold consumes no scheduled work until an advisor supplies a date.
    if (job.status === 'on_hold' && !eta) return [];
    const start = job.work_started_at ?? start_at;
    let end = eta ?? end_at;
    // Unfinished, overdue work stays reserved through this shift pending a revised ETA.
    if (end <= now && job.work_started_at)
      end = calendar.shift(getWorkshopDayBounds(now).dayStart).end_at;
    return [{ id, vehicle_id, start_at: start, end_at: end }];
  });
}
