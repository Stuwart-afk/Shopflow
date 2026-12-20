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
export async function overrides(db: DB, ids: string[]) {
  const result = new Map<string, { at: Date | null; publishedAt: Date }>();
  if (!ids.length) return result;
  const events = await db.auditLog.findMany({
    where: {
      action: adjustmentAction,
      entity_type: 'repair_job',
      entity_id: { in: ids },
    },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: { entity_id: true, details: true, created_at: true },
  });
  for (const event of events) {
    if (!result.has(event.entity_id))
      result.set(event.entity_id, {
        at: event.details ? new Date(event.details) : null,
        publishedAt: event.created_at,
      });
  }
  return result;
}

export const timingActions = [
  'completion_proposed',
  'completion_confirmed',
  'completion_clarification',
  'mechanic_assigned',
  'mechanic_reassigned',
];
export type Proposal = {
  created_at?: Date;
  id: string;
  at: string;
  note: string;
  state: 'pending' | 'confirmed' | 'clarification';
  feedback?: string;
  mechanicId: string;
};
export async function proposals(db: DB, ids: string[]) {
  const result = new Map<string, Proposal | null>();
  if (!ids.length) return result;
  const events = await db.auditLog.findMany({
    where: {
      entity_type: 'repair_job',
      entity_id: { in: ids },
      action: { in: timingActions },
    },
    select: {
      id: true,
      details: true,
      action: true,
      entity_id: true,
      created_at: true,
    },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  for (const event of events) {
    if (result.has(event.entity_id)) continue;
    // Reassignment starts a new review. Keep the previously published customer time until replaced.
    result.set(
      event.entity_id,
      event.action.startsWith('completion_') && event.details
        ? {
            ...JSON.parse(event.details),
            id: event.id,
            created_at: event.created_at,
          }
        : null,
    );
  }
  return result;
}
export function revisedFinish(
  calendar: WorkshopCalendar,
  baseline: Date,
  minutes: number,
) {
  if (!minutes) return baseline;
  try {
    let cursor = baseline;
    let remaining = minutes;
    while (remaining > 0) {
      const chunk = Math.min(30240, remaining);
      for (const part of calendar.plan(cursor, Math.max(15, chunk))) {
        const used = Math.min(
          remaining,
          (+part.end_at - +part.start_at) / 60000,
        );
        cursor = new Date(+part.start_at + used * 60000);
        remaining -= used;
        if (remaining <= 0) return cursor;
      }
    }
    return cursor;
  } catch {
    return null;
  }
}
export async function withEstimates<T extends Work & { appointment: Visit }>(
  db: DB,
  jobs: T[],
  customer = false,
) {
  if (!jobs.length) return [];
  const ids = jobs.map((j) => j.id);
  const [manual, calendar, reviews] = await Promise.all([
    overrides(db, ids),
    customer ? null : calendarFrom(db),
    customer ? null : proposals(db, ids),
  ]);
  return jobs.map((job) => {
    const closed = terminal.includes(job.status);
    const latest = manual.get(job.id);
    const published = closed ? null : (latest?.at ?? null);
    const hold = job.status_history
      ?.filter((event) => event.new_status === 'on_hold')
      .at(-1);
    const pendingHold =
      job.status === 'on_hold' &&
      (!published || !hold || !latest || latest.publishedAt <= hold.changed_at);
    const timing = job as T & {
      eta_review?: string;
      eta_minutes?: number;
      previous_eta?: Date | null;
    };
    const reviewing =
      !closed &&
      (pendingHold ||
        ['required', 'pending'].includes(timing.eta_review ?? ''));
    const common = {
      ...job,
      estimated_completion_at: customer && reviewing ? null : published,
      previous_eta: reviewing ? published : timing.previous_eta,
      completion_source: closed
        ? 'closed'
        : reviewing
          ? 'review'
          : published
            ? 'advisor'
            : 'pending',
    };
    if (customer) {
      const publicView = common as {
        eta_minutes?: number;
        eta_review?: string;
      };
      delete publicView.eta_minutes;
      delete publicView.eta_review;
    }
    if (!calendar || closed) return common;
    const now = new Date();
    const start =
      job.appointment.start_at > now ? job.appointment.start_at : now;
    const suggested = calendar.estimate(
      { ...job, status: 'scheduled' },
      { ...job.appointment, start_at: start },
    );
    return {
      ...common,
      completion_proposal:
        timing.eta_review === 'required' &&
        reviews?.get(job.id)?.state !== 'clarification'
          ? null
          : (reviews?.get(job.id) ?? null),
      suggested_completion_at:
        timing.eta_review && timing.eta_review !== 'none'
          ? revisedFinish(
              calendar,
              published && published > now
                ? published
                : timing.eta_minutes
                  ? now
                  : (suggested.estimated_completion_at ?? now),
              timing.eta_minutes ?? 0,
            )
          : suggested.estimated_completion_at,
    };
  });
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
      booked_minutes:true,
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
          eta_minutes: true,
          eta_review: true,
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
      manual.get(job.id)?.at,
    ).estimated_completion_at;
    // An indefinite hold consumes no scheduled work until an advisor supplies a date.
    if (job.status === 'on_hold' && !eta && !job.eta_minutes) return [];
    const start = job.work_started_at ?? start_at;
    let end = eta ?? end_at;
    if (job.eta_minutes)
      end =
        revisedFinish(calendar, end > now ? end : now, job.eta_minutes) ?? end;
    // Unfinished, overdue work stays reserved through this shift pending a revised ETA.
    if (end <= now && job.work_started_at)
      end = calendar.shift(getWorkshopDayBounds(now).dayStart).end_at;
    return [{ id, vehicle_id, start_at: start, end_at: end }];
  });
}
