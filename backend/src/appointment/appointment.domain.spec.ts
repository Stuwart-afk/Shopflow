import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  assertAppointmentTransition,
  assertConcurrentCapacityAvailable,
  assertVehicleHasNoConflict,
  assertWithinOperatingHours,
  computeAppointmentEndAt,
  computeBookableDates,
  computeDailySlotsAvailability,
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
    const firstSlot = () => computeDailySlotsAvailability({
      dayStart,
      hours: { open_time: '09:00', close_time: '17:00', capacity: 2, is_closed: false },
      closedDay: null,
      durationMinutes: 120,
      bookedAppointments: visits,
      todayActiveJobs: [],
      isTargetToday: false,
      nowMs: +dayStart,
    }).slots[0];
    expect(firstSlot()).toMatchObject({ remaining: 1, isFull: false });
    const overloaded = () => detectOverloadedAppointmentIds({
      capacity: 2, todayActiveJobCount: 0,
      upcomingConfirmedAppointments: [...visits, { id: 'c', start_at: at(9), end_at: at(11) }],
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
    const result = computeDailySlotsAvailability({
      dayStart,
      hours: {
        open_time: '08:00',
        close_time: '12:00',
        is_closed: false,
        capacity: 2,
      },
      closedDay: null,
      durationMinutes: 60,
      confirmedAppointments: [{ start_at: nineAm, end_at: tenAm }],
      todayActiveJobs: [{ appointment: null }],
      isTargetToday: true,
      nowMs: new Date('2026-12-10T00:15:00.000Z').getTime(), // 08:15 Manila
    });

    const slot0800 = result.slots.find((s) => s.time === '08:00');
    const slot0900 = result.slots.find((s) => s.time === '09:00');
    const slot1000 = result.slots.find((s) => s.time === '10:00');
    expect(slot0800?.isPast).toBe(true);
    expect(slot0900?.isFull).toBe(true);
    expect(slot0900?.remaining).toBe(0);
    expect(slot1000?.isFull).toBe(false);
    expect(slot1000?.remaining).toBe(1);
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

  it('caps multi-day service duration to closing time so full-day slots remain bookable', () => {
    const { dayStart } = getWorkshopDateKeyBounds('2026-12-10', 'Asia/Manila');
    const hours = {
      open_time: '08:00',
      close_time: '17:00',
      is_closed: false,
      capacity: 4,
    };
    const startAt = new Date('2026-12-10T00:00:00.000Z'); // 08:00 Manila
    const endAt = computeAppointmentEndAt({
      startAt,
      durationMinutes: 720, // 12 hours > 9 hour shift
      hours,
      timeZone: 'Asia/Manila',
    });
    expect(endAt.toISOString()).toBe('2026-12-10T09:00:00.000Z'); // 17:00 Manila

    const availability = computeDailySlotsAvailability({
      dayStart,
      hours,
      closedDay: null,
      durationMinutes: 720,
      bookedAppointments: [],
      todayActiveJobs: [],
      isTargetToday: false,
      nowMs: new Date('2026-12-09T00:00:00.000Z').getTime(),
    });
    expect(availability.slots.length).toBeGreaterThan(0);
    expect(availability.slots[0]?.endAt).toBe('2026-12-10T09:00:00.000Z');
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
