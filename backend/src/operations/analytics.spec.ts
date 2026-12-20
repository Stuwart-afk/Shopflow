import { describe, it, expect } from 'vitest';
import { durations, range } from './analytics.js';
import { durationOf } from '../appointment/workshop-calendar.js';
describe('Admin calculations', () => {
  it('uses Manila midnight and an exclusive next day', () => {
    const r = range({ from: '2026-12-31', to: '2026-12-31' });
    expect(r.gte?.toISOString()).toBe('2026-12-30T16:00:00.000Z');
    expect(r.lt?.toISOString()).toBe('2026-12-31T16:00:00.000Z');
    expect(() => range({ from: '2026-02-30' })).toThrow();
  });
  it('keeps the saved multi-service time across catalog changes', () => {
    const service = { estimated_duration_minutes: 180 };
    expect(
      durationOf({
        service,
        services: [{ service }, { service }],
        booked_minutes: 90,
      }),
    ).toBe(90);
    expect(durationOf({ service, services: [{ service }, { service }] })).toBe(
      360,
    );
  });
  it('excludes reversed and missing timestamps while retaining genuine zero-hour work', () => {
    const d = (h: number) => new Date(h * 3600000);
    expect(
      durations([
        [d(1), d(4)],
        [d(6), d(6)],
        [d(0), d(9)],
        [null, d(3)],
        [d(2), d(1)],
      ]),
    ).toEqual({ mean: 4, median: 3, n: 3, excluded: 2 });
    expect(durations([[null, null]])).toMatchObject({
      mean: null,
      median: null,
      n: 0,
      excluded: 1,
    });
  });
});
