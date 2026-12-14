import { WorkshopCalendar } from './workshop-calendar.js';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  assertAppointmentTransition,
  assertConcurrentCapacityAvailable,
  assertVehicleHasNoConflict,
  assertWithinOperatingHours,
  computeBookableDates,
  detectOverloadedAppointmentIds,
  getWorkshopDateKeyBounds,
  getWorkshopDayBounds,
  getWorkshopTimeParts,
} from './appointment.domain.js';

describe('AppointmentDomain (DDD Business Rules)', () => {
  it('allows a long visit across back-to-back bookings but detects real overlap', () => {
    const dayStart = new Date('2030-01-07T00:00:00+08:00');
    const at = (hour: number) => new Date(+dayStart + hour * 3_600_000);
    const visits = [
      { id: 'a', start_at: at(9), end_at: at(10) },
      { id: 'b', start_at: at(10), end_at: at(11) },
    ];
    const calendar = new WorkshopCalendar(
      [
        {
          day_of_week: 1,
          open_time: '09:00',
          close_time: '17:00',
          capacity: 2,
          is_closed: false,
        },
      ],
      [],
    );
    const firstSlot = () => {
      const remaining = calendar.remaining(
        calendar.reserve(at(9), 120),
        visits,
      );
      return { remaining, isFull: !remaining };
    };
    expect(firstSlot()).toMatchObject({ remaining: 1, isFull: false });
    const overloaded = () =>
      detectOverloadedAppointmentIds({
        capacity: 2,
        todayActiveJobCount: 0,
        upcomingConfirmedAppointments: [
          ...visits,
          { id: 'c', start_at: at(9), end_at: at(11) },
        ],
      });
    expect(overloaded()).toEqual([]);
    visits[1].start_at = at(9.5);
    expect(firstSlot()).toMatchObject({ remaining: 0, isFull: true });
    expect(overloaded()).toEqual(['a', 'b', 'c']);
  });

  it('evaluates workshop time in Asia/Manila even if server runs in UTC', () => {
    // 2026-12-10 01:00:00Z == 2026-12-10 09:00:00 Asia/Manila
    const utcDate = new Date('2026-12-10T01:00:00.000Z');
    const parts = getWorkshopTimeParts(utcDate, 'Asia/Manila');
    expect(parts.minutesOfDay).toBe(9 * 60);
    expect(parts.dayOfWeek).toBe(4); // Thursday

    const bounds = getWorkshopDayBounds(utcDate, 'Asia/Manila');
    expect(bounds.dayStart.toISOString()).toBe('2026-12-09T16:00:00.000Z');
    expect(bounds.dayEnd.toISOString()).toBe('2026-12-10T16:00:00.000Z');
  });

  it('rejects bookings on a closed day or outside operating hours', () => {
    const startAt = new Date('2026-12-10T01:00:00.000Z'); // 09:00 Manila
    const endAt = new Date('2026-12-10T02:00:00.000Z'); // 10:00 Manila
    const hours = { open_time: '08:00', close_time: '17:00', is_closed: false };

    expect(() =>
      assertWithinOperatingHours(
        startAt,
        endAt,
        hours,
        { id: 'closed-1' },
        'Asia/Manila',
      ),
    ).toThrow(BadRequestException);

    const lateEnd = new Date('2026-12-10T09:30:00.000Z'); // 17:30 Manila
    expect(() =>
      assertWithinOperatingHours(startAt, lateEnd, hours, null, 'Asia/Manila'),
    ).toThrow(BadRequestException);
  });

  it('enforces concurrent confirmed capacity and adds today active repair jobs without blocking future days', () => {
    // 3 confirmed overlapping + 0 active today, capacity 4 -> allowed
    expect(() =>
      assertConcurrentCapacityAvailable({
        capacity: 4,
        overlappingConfirmedCount: 3,
        todayActiveJobCount: 0,
        isTargetToday: true,
      }),
    ).not.toThrow();

    // 3 confirmed overlapping + 1 active overtime job today, capacity 4 -> blocked
    expect(() =>
      assertConcurrentCapacityAvailable({
        capacity: 4,
        overlappingConfirmedCount: 3,
        todayActiveJobCount: 1,
        isTargetToday: true,
      }),
    ).toThrow(ConflictException);

    // Same 1 active job today does NOT block tomorrow's 4-slot capacity
    expect(() =>
      assertConcurrentCapacityAvailable({
        capacity: 4,
        overlappingConfirmedCount: 3,
        todayActiveJobCount: 1,
        isTargetToday: false,
      }),
    ).not.toThrow();
  });

  it('blocks booking if the vehicle already has an active repair job or overlapping appointment', () => {
    expect(() =>
      assertVehicleHasNoConflict({
        hasActiveRepairJob: true,
        hasOverlappingAppointment: false,
      }),
    ).toThrow(ConflictException);

    expect(() =>
      assertVehicleHasNoConflict({
        hasActiveRepairJob: false,
        hasOverlappingAppointment: true,
      }),
    ).toThrow(ConflictException);

    expect(() =>
      assertVehicleHasNoConflict({
        hasActiveRepairJob: false,
        hasOverlappingAppointment: false,
      }),
    ).not.toThrow();
  });

  it('computes daily slot availability with overlapping capacity, past-slot flags, and today active load', () => {
    const { dayStart } = getWorkshopDateKeyBounds('2026-12-10', 'Asia/Manila');
    const nineAm = new Date('2026-12-10T01:00:00.000Z'); // 09:00 Manila
    const tenAm = new Date('2026-12-10T02:00:00.000Z'); // 10:00 Manila
    const calendar = new WorkshopCalendar(
      [
        {
          day_of_week: 4,
          open_time: '08:00',
          close_time: '12:00',
          capacity: 2,
          is_closed: false,
        },
      ],
      [],
    );
    const visits = [
      { start_at: nineAm, end_at: tenAm },
      { start_at: dayStart, end_at: new Date(+dayStart + 12 * 3600000) },
    ];
    expect(calendar.remaining(calendar.reserve(nineAm, 60), visits)).toBe(0);
    expect(calendar.remaining(calendar.reserve(tenAm, 60), visits)).toBe(1);
  });

  it('enforces valid appointment status transitions including no_show', () => {
    expect(() =>
      assertAppointmentTransition('confirmed', 'no_show'),
    ).not.toThrow();
    expect(() =>
      assertAppointmentTransition('requested', 'confirmed'),
    ).not.toThrow();
    expect(() => assertAppointmentTransition('requested', 'no_show')).toThrow(
      BadRequestException,
    );
    expect(() =>
      assertAppointmentTransition('checked_in', 'cancelled'),
    ).toThrow(BadRequestException);
    expect(() => assertAppointmentTransition('no_show', 'confirmed')).toThrow(
      BadRequestException,
    );
  });

  it('reserves all working hours of a long visit and skips holidays', () => {
    const calendar = new WorkshopCalendar(
      [],
      [{ date: new Date('2026-12-11T00:00:00+08:00') }],
    );
    const parts = calendar.reserve(new Date('2026-12-10T08:00:00+08:00'), 720);
    expect(parts).toHaveLength(2);
    expect(parts[1].end_at.toISOString()).toBe('2026-12-12T03:00:00.000Z');
  });

  it('computes bookable dates in workshop timezone and detects capacity overload', () => {
    const dates = computeBookableDates({
      operatingHours: [
        {
          day_of_week: 0,
          open_time: '08:00',
          close_time: '17:00',
          is_closed: true,
          capacity: 0,
        },
      ],
      closedDays: [
        { date: new Date('2026-12-11T00:00:00.000Z'), reason: 'Holiday' },
      ],
      days: 3,
      now: new Date('2026-12-10T01:00:00.000Z'), // 09:00 Manila
      timeZone: 'Asia/Manila',
    });
    expect(dates).toHaveLength(3);
    expect(dates[0]?.date).toBe('2026-12-10');
    expect(dates[0]?.isClosed).toBe(false);
    expect(dates[1]?.date).toBe('2026-12-11');
    expect(dates[1]?.isClosed).toBe(true);
    expect(dates[1]?.closedReason).toBe('Holiday');

    const overloaded = detectOverloadedAppointmentIds({
      capacity: 4,
      todayActiveJobCount: 3,
      upcomingConfirmedAppointments: [
        {
          id: 'appt-1',
          start_at: new Date('2026-12-10T01:00:00.000Z'),
          end_at: new Date('2026-12-10T02:00:00.000Z'),
        },
        {
          id: 'appt-2',
          start_at: new Date('2026-12-10T01:00:00.000Z'),
          end_at: new Date('2026-12-10T02:00:00.000Z'),
        },
      ],
    });
    expect(overloaded).toEqual(['appt-1', 'appt-2']);
  });
});
