import type { Prisma } from '@prisma/client';
import { BadRequestException } from '@nestjs/common';
import { calendarConflicts } from './calendar.js';
import { overrides, calendarFrom } from '../appointment/scheduling.js';
import { bookingState } from '../appointment/workshop-calendar.js';
type DB = Prisma.TransactionClient;
type Query = Record<string, string>;
const day = (date: Date) =>
  new Date(+date + 28800000).toISOString().slice(0, 10);
export function range(q: Query) {
  const parse = (v: string) => {
    const d = new Date(v + 'T00:00:00+08:00');
    if (!Number.isFinite(+d) || day(d) !== v)
      throw new BadRequestException('Invalid report date');
    return d;
  };
  const gte = q.from ? parse(q.from) : undefined,
    lt = q.to ? new Date(+parse(q.to) + 86400000) : undefined;
  if (gte && lt && gte >= lt)
    throw new BadRequestException('Choose an end date on or after the start.');
  return { gte, lt };
}
export function durations(pairs: [Date | null, Date | null][]) {
  const values = pairs
    .flatMap(([a, b]) => (a && b && b >= a ? [(+b - +a) / 3600000] : []))
    .sort((a, b) => a - b);
  const n = values.length;
  return {
    n,
    excluded: pairs.length - n,
    mean: n ? values.reduce((x, y) => x + y, 0) / n : null,
    median: n
      ? (values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2
      : null,
  };
}
export async function archiveCounts(db: DB) {
  const where = { archive_request: { not: null }, archived_at: null };
  const [customers, vehicles] = await Promise.all([
    db.customer.count({ where }),
    db.vehicle.count({ where }),
  ]);
  return { Customers: customers, Vehicles: vehicles };
}
export async function analytics(db: DB, q: Query) {
  const now = new Date(),
    today = day(now),
    live = q.view === 'dashboard';
  const period = range({ from: q.from || today, to: q.to || today });
  function inside(d?: Date | null): d is Date {
    return !!d && d >= period.gte! && d < period.lt!;
  }
  const jobFilter = {
    assigned_mechanic_id: q.mechanic || undefined,
    status: q.status || undefined,
  };
  const service = q.service
    ? {
        OR: [
          { service_id: q.service },
          { services: { some: { service_id: q.service } } },
        ],
      }
    : {};
  const bookingFilter = {
    ...service,
    ...(q.mechanic || q.status ? { repair_job: jobFilter } : {}),
  };
  const active = { notIn: ['cancelled', 'delivered'] };
  const [appointments, jobs, staff, services, changes, undated, requests] =
    await Promise.all([
      db.appointment.findMany({
        where: {
          AND: [
            bookingFilter,
            {
              OR: [
                { start_at: period },
                ...(live
                  ? [{ start_at: range({ from: today, to: today }) }]
                  : []),
              ],
            },
          ],
        },
        orderBy: { start_at: 'asc' },
        select: {
          id: true,
          start_at: true,
          status: true,
          vehicle: { select: { plate_number: true } },
          service: { select: { name: true } },
          services: { select: { service: { select: { name: true } } } },
          repair_job: { select: { id: true, status: true } },
        },
      }),
      db.repairJob.findMany({
        where: {
          ...jobFilter,
          appointment: service,
          OR: [
            { created_at: period },
            { delivered_at: period },
            { completed_at: period },
            { status_history: { some: { changed_at: period } } },
            { quality_inspections: { some: { submitted_at: period } } },
            {
              estimate: {
                revisions: {
                  some: { items: { some: { decision_at: period } } },
                },
              },
            },
            ...(live ? [{ status: active }] : []),
          ],
        },
        select: {
          id: true,
          job_number: true,
          status: true,
          created_at: true,
          checked_in_at: true,
          work_started_at: true,
          completed_at: true,
          delivered_at: true,
          assigned_mechanic_id: true,
          assigned_mechanic: { select: { name: true } },
          vehicle: { select: { plate_number: true } },
          status_history: {
            where: {
              new_status: {
                in: ['ready_for_pickup', 'completed_for_quality_check'],
              },
            },
            orderBy: { changed_at: 'desc' },
            select: { changed_at: true, new_status: true },
          },
          quality_inspections: {
            where: { status: 'submitted' },
            orderBy: { attempt_number: 'desc' },
            select: { submitted_at: true, attempt_number: true, outcome: true },
          },
          estimate: {
            select: {
              revisions: {
                select: {
                  items: {
                    select: {
                      decision: true,
                      decision_at: true,
                      unit_price: true,
                      quantity: true,
                    },
                  },
                },
              },
            },
          },
        },
      }),
      db.user.findMany({
        where: { OR: [{ role: 'mechanic',staff_profile:{invitation:'accepted'} }, { assigned_jobs: { some: {} } }] },
        select: { id: true, name: true, is_active: true, role: true },
        orderBy: { name: 'asc' },
      }),
      db.service.findMany({
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      db.auditLog.findMany({
        where: { action: 'appointment_rescheduled', created_at: period },
        select: { entity_id: true },
      }),
      db.repairJob.count({
        where: {
          ...jobFilter,
          appointment: service,
          AND: [{ status: 'delivered', delivered_at: null }],
        },
      }),
      live ? archiveCounts(db) : null,
    ]);
  const changed =
    q.mechanic || q.status || q.service
      ? new Set(
          (
            await db.appointment.findMany({
              where: {
                ...bookingFilter,
                id: { in: changes.map((c) => c.entity_id) },
              },
              select: { id: true },
            })
          ).map((v) => v.id),
        )
      : null;
  const reschedules = changes.filter(
    (c) => !changed || changed.has(c.entity_id),
  ).length;
  const visits = appointments.map((a) => ({
    id: a.id,
    at: a.start_at,
    status:
      a.repair_job?.status === 'delivered'
        ? 'completed'
        : bookingState(a).status,
    plate: a.vehicle.plate_number,
    services:
      a.services.map((x) => x.service.name).join(', ') || a.service.name,
    job: a.repair_job?.id,
  }));
  const scheduled = visits.filter((v) => inside(v.at)),
    schedule = visits.filter(
      (v) =>
        day(v.at) === today && ['requested', 'confirmed'].includes(v.status),
    );
  const open = jobs.filter((j) => !active.notIn.includes(j.status));
  const eta = live
    ? await overrides(
        db,
        open.map((j) => j.id),
      )
    : new Map<string, { at: Date | null }>();
  const attention: { id: string; label: string; reason: string }[] = [];
  const rows = jobs
    .map((j) => {
      const milestone = (s: string) =>
        j.status_history.find((h) => h.new_status === s)?.changed_at;
      const ready = milestone('ready_for_pickup') ?? j.completed_at;
      const done = milestone('completed_for_quality_check');
      const items = j.estimate?.revisions.flatMap((r) => r.items) ?? [];
      const value = (items2: typeof items) =>
        items2.reduce(
          (sum, i) =>
            sum + (i.decision === 'approved' ? i.unit_price * i.quantity : 0),
          0,
        );
      const decisions = items.filter((i) => inside(i.decision_at));
      const due = eta.get(j.id)?.at;
      const reasons = [];
      if (
        j.status === 'in_progress' &&
        j.quality_inspections[0]?.outcome === 'failed'
      )
        reasons.push('Failed quality check');
      if (j.status === 'on_hold') reasons.push('On hold');
      if (
        ['in_progress', 'scheduled', 'on_hold'].includes(j.status) &&
        due &&
        due < now
      )
        reasons.push('Past promised time');
      if (
        j.status === 'awaiting_approval' &&
        j.checked_in_at &&
        !j.assigned_mechanic_id &&
        items.some((i) => i.decision === 'approved') &&
        !items.some((i) => i.decision === 'pending')
      )
        reasons.push('Assign mechanic');
      if (reasons.length)
        attention.push({
          id: j.id,
          label: j.job_number + ' · ' + j.vehicle.plate_number,
          reason: reasons.join(' · '),
        });
      return {
        id: j.id,
        number: j.job_number,
        status: j.status,
        mechanic: j.assigned_mechanic?.name,
        staff: j.assigned_mechanic_id,
        plate: j.vehicle.plate_number,
        created: inside(j.created_at) ? j.created_at : null,
        arrival: j.checked_in_at,
        start: j.work_started_at,
        ready: inside(ready) ? ready : null,
        done: inside(done) ? done : null,
        delivery: inside(j.delivered_at) ? j.delivered_at : null,
        approved: value(decisions),
        decisions: decisions.length,
        accepted: decisions.filter((i) => i.decision === 'approved').length,
        deliveredValue: inside(j.delivered_at) ? value(items) : 0,
        qc: j.quality_inspections.filter((qc) => inside(qc.submitted_at)),
      };
    })
    .filter(
      (r) =>
        r.created ||
        r.ready ||
        r.done ||
        r.delivery ||
        r.decisions ||
        r.qc.length,
    );
  const qc = rows.flatMap((r) => r.qc),
    first = qc.filter((x) => x.attempt_number === 1);
  const sum = (f: (r: (typeof rows)[number]) => number) =>
    rows.reduce((t, r) => t + f(r), 0);
  const delivered = rows.filter((r) => r.delivery),
    ready = rows.filter((r) => r.ready),
    finished = rows.filter((r) => r.done);
  const team = staff.map((s) => {
    const assigned = open.filter((j) => j.assigned_mechanic_id === s.id);
    const work = rows.filter((r) => r.staff === s.id);
    return {
      ...s,
      load: assigned.filter((j) =>
        ['scheduled', 'in_progress', 'on_hold'].includes(j.status),
      ).length,
      progress: assigned.filter((j) => j.status === 'in_progress').length,
      held: assigned.filter((j) => j.status === 'on_hold').length,
      finished: work.filter((r) => r.done).length,
      deliveries: work.filter((r) => r.delivery).length,
      failures: work.flatMap((r) => r.qc).filter((c) => c.outcome === 'failed')
        .length,
    };
  });
  const trend = new Map<
    string,
    { day: string; bookings: number; repairs: number; deliveries: number }
  >();
  function point(d: Date, k: 'bookings' | 'repairs' | 'deliveries') {
    const key = day(d);
    const v = trend.get(key) ?? {
      day: key,
      bookings: 0,
      repairs: 0,
      deliveries: 0,
    };
    v[k]++;
    trend.set(key, v);
  }
  scheduled.forEach((a) => point(a.at, 'bookings'));
  rows.forEach((r) => {
    if (r.done) point(r.done, 'repairs');
    if (r.delivery) point(r.delivery, 'deliveries');
  });
  const count = (status: string) =>
    open.filter((j) => j.status === status).length;
  return {
    conflicts: live
      ? await calendarConflicts(db, await calendarFrom(db), now)
      : [],
    team,
    services,
    requests,
    reschedules,
    undated,
    trend: [...trend.values()].sort((a, b) => a.day.localeCompare(b.day)),
    schedule,
    attention,
    visits: live ? [] : scheduled,
    rows: live ? [] : rows,
    snapshot: {
      inside: open.filter((j) => j.checked_in_at).length,
      progress: count('in_progress'),
      held: count('on_hold'),
      waiting: count('awaiting_approval'),
      ready: count('ready_for_pickup'),
    },
    totals: {
      bookings: scheduled.length,
      created: rows.filter((r) => r.created).length,
      delivered: delivered.length,
      finished: finished.length,
      approved: sum((r) => r.approved),
      deliveredValue: sum((r) => r.deliveredValue),
      accepted: sum((r) => r.accepted),
      decisions: sum((r) => r.decisions),
      checks: qc.length,
      failed: qc.filter((c) => c.outcome === 'failed').length,
      first: first.length,
      passed: first.filter((c) => c.outcome === 'passed').length,
    },
    times: {
      workshop: durations(ready.map((r) => [r.arrival, r.ready])),
      repair: durations(finished.map((r) => [r.start, r.done])),
      cycle: durations(delivered.map((r) => [r.arrival, r.delivery])),
    },
  };
}
