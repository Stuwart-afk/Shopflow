import { describe, expect, it, vi } from 'vitest';
import {
  getWorkshopDateKeyBounds,
  getWorkshopDayBounds,
} from './appointment.domain.js';
import {
  durationOf,
  WorkshopCalendar,
  bookingState,
} from './workshop-calendar.js';
import {
  withEstimates,
  revisedFinish,
  loadReservations,
} from './scheduling.js';

const at = (hour: number, day = 7) =>
  new Date(Date.UTC(2030, 0, day, hour - 8));
const hours = Array.from({ length: 7 }, (_, day_of_week) => ({
  day_of_week,
  open_time: '08:00',
  close_time: '17:00',
  capacity: 2,
  is_closed: day_of_week === 0,
}));
const calendar = new WorkshopCalendar(hours, []);
const job = { id: 'j', status: 'in_progress', work_started_at: at(13) };
const service = { estimated_duration_minutes: 360 };
const visit = { start_at: at(9), service };
const eta = (
  work: typeof job & {
    status_history?: { new_status: string; changed_at: Date }[];
  },
) => calendar.estimate(work, visit).estimated_completion_at;

describe('Workshop scheduling and customer completion times', () => {
  it('carries combined services beyond one full day of work', () => {
    const long = { service: { estimated_duration_minutes: 750 } };
    const total = durationOf({ ...long, services: [long, long] });
    expect(calendar.reserve(at(8), total).at(-1)?.end_at).toEqual(at(15, 9));
  });
  it('uses actual work start and skips overnight hours', () => {
    expect(eta(job)).toEqual(at(10, 8));
    expect(
      calendar.estimate({ ...job, work_started_at: null }, visit)
        .estimated_completion_at,
    ).toEqual(at(15));
  });
  it('sums selected services only once and skips nonworking days', () => {
    const minutes = durationOf({
      service,
      services: [{ service }, { service: { estimated_duration_minutes: 60 } }],
    });
    expect(minutes).toBe(420);
    expect(calendar.plan(at(16, 12), minutes).at(-1)?.end_at).toEqual(
      at(14, 14),
    );
  });
  it('does not advance the work clock during holds or count closed hours twice', () => {
    expect(
      eta({
        ...job,
        status_history: [
          { new_status: 'on_hold', changed_at: at(15) },
          { new_status: 'in_progress', changed_at: at(9, 8) },
          { new_status: 'on_hold', changed_at: at(10, 8) },
          { new_status: 'in_progress', changed_at: at(11, 8) },
        ],
      }),
    ).toEqual(at(14, 8));
    expect(eta({ ...job, status: 'on_hold' })).toBeNull();
  });
  it('retains staff adjustments until reset and hides closed estimates', () => {
    expect(
      calendar.estimate(job, visit, at(12, 9)).estimated_completion_at,
    ).toEqual(at(12, 9));
    expect(
      calendar.estimate(
        { ...job, status: 'ready_for_pickup' },
        visit,
        at(12, 9),
      ).estimated_completion_at,
    ).toBeNull();
  });
  it('respects the lowest remaining capacity across all shifts', () => {
    const cal = new WorkshopCalendar(
      hours.map((h) => ({ ...h, capacity: h.day_of_week === 2 ? 1 : 2 })),
      [],
    );
    const visit = cal.reserve(at(16), 120);
    expect(
      cal.remaining(visit, [{ start_at: at(8, 8), end_at: at(9, 8) }]),
    ).toBe(0);
    expect(
      cal.remaining(visit, [{ start_at: at(9, 8), end_at: at(10, 8) }]),
    ).toBe(1);
  });
  it('uses one reservation per linked job across partial overlaps and overtime', async () => {
    const rows = [
      {
        id: 'a',
        vehicle_id: '1',
        start_at: at(9),
        end_at: at(10),
        service: { estimated_duration_minutes: 60 },
        repair_job: { ...job, work_started_at: new Date(+at(9) + 30 * 60000) },
      },
      {
        id: 'b',
        vehicle_id: '2',
        start_at: at(10),
        end_at: at(11),
        repair_job: null,
        service: { estimated_duration_minutes: 60 },
      },
    ];
    const db: any = {
      appointment: { findMany: vi.fn().mockResolvedValue(rows) },
      auditLog: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const booked = await loadReservations(db, calendar, at(9));
    expect(booked.length).toBe(2);
    expect(
      calendar.remaining(
        calendar.reserve(new Date(+at(9) + 30 * 60000), 60),
        booked,
      ),
    ).toBe(0);
    expect(calendar.remaining(calendar.reserve(at(10), 60), booked)).toBe(0);
    expect(calendar.remaining(calendar.reserve(at(11), 60), booked)).toBe(2);
    const overtime = await loadReservations(db, calendar, at(12));
    expect(calendar.remaining(calendar.reserve(at(13), 60), overtime)).toBe(1);
    expect(calendar.remaining(calendar.reserve(at(8, 8), 60), overtime)).toBe(
      2,
    );
  });
  it('rejects malformed dates, invalid durations and off-grid starts', () => {
    expect(() => getWorkshopDateKeyBounds('2030-02-31')).toThrow();
    expect(() =>
      durationOf({ service: { estimated_duration_minutes: 0 } }),
    ).toThrow();
    expect(() => calendar.reserve(new Date(+at(9) + 60000), 60)).toThrow();
    expect(() => calendar.plan(at(9), -1)).toThrow();
    expect(getWorkshopDayBounds(new Date(+at(9) + 59000)).dayStart).toEqual(
      at(0),
    );
  });
  it('expires pending requests at the start without treating confirmed visits as no-shows', () => {
    expect(bookingState({ ...visit, status: 'requested' }, +at(9)).status).toBe(
      'expired',
    );
    expect(
      bookingState({ ...visit, status: 'confirmed' }, +at(10)).status,
    ).toBe('confirmed');
  });
});

describe('Additional work suggestions', () => {
  it('carries work past Saturday closing and skips Sunday', () => {
    expect(revisedFinish(calendar, at(16, 12), 120)).toEqual(at(9, 14));
  });
  it('preserves short and zero duration changes', () => {
    expect(revisedFinish(calendar, at(10), 5)).toEqual(
      new Date(+at(10) + 300000),
    );
    expect(revisedFinish(calendar, at(10), 0)).toEqual(at(10));
  });
});

it('only treats the last estimate as superseded when the hold is newer', async () => {
  const event = {
    entity_id: job.id,
    details: at(16).toISOString(),
    created_at: at(12),
  };
  const db = {
    auditLog: { findMany: vi.fn().mockResolvedValue([event]) },
  } as unknown as Parameters<typeof withEstimates>[0];
  const held = {
    ...job,
    appointment: visit,
    status: 'on_hold',
    status_history: [{ new_status: 'on_hold', changed_at: at(13) }],
  };
  const [paused] = await withEstimates(db, [held], true);
  expect(paused.estimated_completion_at).toBeNull();
  expect(paused.previous_eta).toEqual(at(16));
  event.created_at = at(14);
  const [confirmed] = await withEstimates(db, [held], true);
  expect(confirmed.estimated_completion_at).toEqual(at(16));
  expect(confirmed.completion_source).toBe('advisor');
});
