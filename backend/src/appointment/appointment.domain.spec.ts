import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  assertConcurrentCapacityAvailable,
  assertVehicleHasNoConflict,
  assertWithinOperatingHours,
  computeDailySlotsAvailability,
  getWorkshopDateKeyBounds,
  getWorkshopDayBounds,
  getWorkshopTimeParts,
} from './appointment.domain.js';

describe('AppointmentDomain (DDD Business Rules)', () => {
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
      assertWithinOperatingHours(startAt, endAt, hours, { id: 'closed-1' }, 'Asia/Manila'),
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
      hours: { open_time: '08:00', close_time: '12:00', is_closed: false, capacity: 2 },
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
});
