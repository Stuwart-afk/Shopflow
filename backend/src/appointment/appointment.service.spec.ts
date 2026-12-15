import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AppointmentService } from './appointment.service.js';
import { getWorkshopTimeParts } from './appointment.domain.js';

function nextOpenWeekdayAt(hour: number, minute = 0, daysAhead = 3) {
  const base = new Date(Date.now() + daysAhead * 86_400_000);
  const datePart = base.toISOString().slice(0, 10);
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return new Date(`${datePart}T${hh}:${mm}:00+08:00`);
}

function bookedBays(start: Date, count: number) {
  return Array.from({ length: count }, () => ({
    service: { estimated_duration_minutes: 60 },
    start_at: start,
    end_at: new Date(+start + 3_600_000),
  }));
}

describe('AppointmentService', () => {
  function makeAppointmentHarness() {
    const prisma: any = {
      customer: { findUnique: vi.fn() },
      vehicle: { findUnique: vi.fn() },
      service: { findMany: vi.fn(), findUnique: vi.fn() },
      operatingHour: { findUnique: vi.fn() },
      closedDay: { findFirst: vi.fn() },
      appointment: {
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      auditLog: { create: vi.fn() },
      notification: { create: vi.fn() },
    };
    prisma.$transaction = vi.fn((fn) => fn(prisma));
    prisma.$executeRaw = vi.fn();
    prisma.repairJob = { findFirst: vi.fn().mockResolvedValue(null) };
    prisma.operatingHour.findMany = vi.fn(async () => {
      const row = await prisma.operatingHour.findUnique();
      return row
        ? Array.from({ length: 7 }, (_, day_of_week) => ({
            ...row,
            day_of_week,
          }))
        : [];
    });
    prisma.closedDay.findMany = vi.fn(async () => {
      const row = await prisma.closedDay.findFirst();
      return row ? [{ ...row, date: nextOpenWeekdayAt(10) }] : [];
    });
    const realtime: any = { emit: vi.fn() };
    const notifications: any = {
      notifyUser: vi.fn(),
      notifyRoles: vi.fn(),
    };

    return {
      service: new AppointmentService(prisma, realtime, notifications),
      prisma,
      realtime,
      notifications,
    };
  }

  it('rejects bookings on a closed day', async () => {
    const { service, prisma } = makeAppointmentHarness();
    const startAt = nextOpenWeekdayAt(10, 0);
    prisma.customer.findUnique.mockResolvedValue({ id: 'cust-1' });
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'veh-1',
      customer_id: 'cust-1',
    });
    prisma.service.findMany.mockResolvedValue([
      { id: 'svc-1', is_active: true, estimated_duration_minutes: 60 },
    ]);
    prisma.operatingHour.findUnique.mockResolvedValue({
      day_of_week: startAt.getDay(),
      open_time: '08:00',
      close_time: '17:00',
      capacity: 4,
      is_closed: false,
    });
    prisma.closedDay.findFirst.mockResolvedValue({
      id: 'closed-1',
      reason: 'Holiday',
    });

    await expect(
      service.create('user-1', {
        vehicle_id: 'veh-1',
        service_id: 'svc-1',
        start_at: startAt.toISOString(),
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects bookings outside operating hours', async () => {
    const { service, prisma } = makeAppointmentHarness();
    const startAt = nextOpenWeekdayAt(19, 0);
    prisma.customer.findUnique.mockResolvedValue({ id: 'cust-1' });
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'veh-1',
      customer_id: 'cust-1',
    });
    prisma.service.findMany.mockResolvedValue([
      { id: 'svc-1', is_active: true, estimated_duration_minutes: 60 },
    ]);
    prisma.operatingHour.findUnique.mockResolvedValue({
      day_of_week: startAt.getDay(),
      open_time: '08:00',
      close_time: '17:00',
      capacity: 4,
      is_closed: false,
    });
    prisma.closedDay.findFirst.mockResolvedValue(null);

    await expect(
      service.create('user-1', {
        vehicle_id: 'veh-1',
        service_id: 'svc-1',
        start_at: startAt.toISOString(),
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects bookings when bay capacity for the day is full', async () => {
    const { service, prisma } = makeAppointmentHarness();
    const startAt = nextOpenWeekdayAt(10, 0);
    prisma.customer.findUnique.mockResolvedValue({ id: 'cust-1' });
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'veh-1',
      customer_id: 'cust-1',
    });
    prisma.service.findMany.mockResolvedValue([
      { id: 'svc-1', is_active: true, estimated_duration_minutes: 60 },
    ]);
    prisma.operatingHour.findUnique.mockResolvedValue({
      day_of_week: getWorkshopTimeParts(startAt).dayOfWeek,
      open_time: '08:00',
      close_time: '17:00',
      capacity: 3,
      is_closed: false,
    });
    prisma.closedDay.findFirst.mockResolvedValue(null);
    prisma.appointment.findMany.mockResolvedValue(bookedBays(startAt, 3));

    await expect(
      service.create('user-1', {
        vehicle_id: 'veh-1',
        service_id: 'svc-1',
        start_at: startAt.toISOString(),
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects overlapping appointments for the same vehicle', async () => {
    const { service, prisma } = makeAppointmentHarness();
    const startAt = nextOpenWeekdayAt(10, 0);
    prisma.customer.findUnique.mockResolvedValue({ id: 'cust-1' });
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'veh-1',
      customer_id: 'cust-1',
    });
    prisma.service.findMany.mockResolvedValue([
      { id: 'svc-1', is_active: true, estimated_duration_minutes: 60 },
    ]);
    prisma.operatingHour.findUnique.mockResolvedValue({
      day_of_week: getWorkshopTimeParts(startAt).dayOfWeek,
      open_time: '08:00',
      close_time: '17:00',
      capacity: 5,
      is_closed: false,
    });
    prisma.closedDay.findFirst.mockResolvedValue(null);
    prisma.appointment.findMany.mockResolvedValue(bookedBays(startAt, 1));
    prisma.appointment.findMany.mockResolvedValue(
      bookedBays(startAt, 1).map((a) => ({ ...a, vehicle_id: 'veh-1' })),
    );

    await expect(
      service.create('user-1', {
        vehicle_id: 'veh-1',
        service_id: 'svc-1',
        start_at: startAt.toISOString(),
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('forbids booking a vehicle belonging to another customer', async () => {
    const { service, prisma } = makeAppointmentHarness();
    const startAt = nextOpenWeekdayAt(10, 0);
    prisma.customer.findUnique.mockResolvedValue({ id: 'cust-1' });
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'veh-other',
      customer_id: 'cust-2',
    });
    prisma.service.findMany.mockResolvedValue([
      { id: 'svc-1', is_active: true, estimated_duration_minutes: 60 },
    ]);

    await expect(
      service.create('user-1', {
        vehicle_id: 'veh-other',
        service_id: 'svc-1',
        start_at: startAt.toISOString(),
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks customer cancellation within 2 hours of appointment start', async () => {
    const { service, prisma } = makeAppointmentHarness();
    prisma.customer.findUnique.mockResolvedValue({ id: 'cust-1' });
    prisma.appointment.findUnique.mockResolvedValue({
      id: 'appt-1',
      customer_id: 'cust-1',
      status: 'confirmed',
      start_at: new Date(Date.now() + 30 * 60_000),
      repair_job: null,
      vehicle: { plate_number: 'ABC123' },
      service: { estimated_duration_minutes: 60 },
      services: [],
    });

    await expect(service.cancel('user-1', 'appt-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('blocks staff rescheduling once a repair job check-in exists', async () => {
    const { service, prisma } = makeAppointmentHarness();
    prisma.appointment.findUnique.mockResolvedValue({
      id: 'appt-1',
      status: 'checked_in',
      repair_job: { id: 'job-1' },
      service: { estimated_duration_minutes: 60 },
    });

    await expect(
      service.rescheduleForStaff(
        'appt-1',
        { start_at: nextOpenWeekdayAt(11, 0).toISOString() },
        'advisor-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces default capacity (4) even when no OperatingHour row exists', async () => {
    const { service, prisma } = makeAppointmentHarness();
    const startAt = nextOpenWeekdayAt(10, 0);
    prisma.customer.findUnique.mockResolvedValue({ id: 'cust-1' });
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'veh-1',
      customer_id: 'cust-1',
    });
    prisma.service.findMany.mockResolvedValue([
      { id: 'svc-1', is_active: true, estimated_duration_minutes: 60 },
    ]);
    prisma.operatingHour.findUnique.mockResolvedValue(null);
    prisma.closedDay.findFirst.mockResolvedValue(null);
    prisma.appointment.findMany.mockResolvedValue(bookedBays(startAt, 4));

    await expect(
      service.create('user-1', {
        vehicle_id: 'veh-1',
        service_id: 'svc-1',
        start_at: startAt.toISOString(),
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('marks past confirmed appointments as no_show and blocks future no_show', async () => {
    const { service, prisma, notifications } = makeAppointmentHarness();
    prisma.appointment.findUnique.mockResolvedValueOnce({
      id: 'appt-future',
      status: 'confirmed',
      start_at: new Date(Date.now() + 60 * 60_000),
      repair_job: null,
      customer: { user_id: 'user-1' },
    });
    await expect(
      service.markNoShowForStaff('appt-future', 'advisor-1'),
    ).rejects.toThrow(BadRequestException);

    prisma.appointment.findUnique.mockResolvedValueOnce({
      id: 'appt-past',
      status: 'confirmed',
      start_at: new Date(Date.now() - 60 * 60_000),
      repair_job: null,
      customer: { user_id: 'user-1' },
    });
    prisma.appointment.update.mockResolvedValue({
      id: 'appt-past',
      status: 'no_show',
      customer: { user: { name: 'Ana', email: 'ana@example.com' } },
      vehicle: { plate_number: 'ABC123' },
      service: { name: 'Oil Change' },
    });

    const updated = await service.markNoShowForStaff('appt-past', 'advisor-1');
    expect(updated.status).toBe('no_show');
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'appointment_no_show',
          entity_id: 'appt-past',
        }),
      }),
    );
    expect(notifications.notifyUser).toHaveBeenCalled();
  });

  it('keeps booking successful even if customer notification delivery fails', async () => {
    const { service, prisma, notifications } = makeAppointmentHarness();
    const startAt = nextOpenWeekdayAt(10, 0);
    prisma.customer.findUnique.mockResolvedValue({
      id: 'cust-1',
      user_id: 'user-1',
      user: { name: 'Ana', email: 'ana@example.com' },
    });
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'veh-1',
      customer_id: 'cust-1',
    });
    prisma.service.findMany.mockResolvedValue([
      { id: 'svc-1', is_active: true, estimated_duration_minutes: 60 },
    ]);
    prisma.operatingHour.findUnique.mockResolvedValue({
      day_of_week: getWorkshopTimeParts(startAt).dayOfWeek,
      open_time: '08:00',
      close_time: '17:00',
      capacity: 4,
      is_closed: false,
    });
    prisma.closedDay.findFirst.mockResolvedValue(null);
    prisma.appointment.findMany.mockResolvedValue(bookedBays(startAt, 0));
    prisma.appointment.findFirst.mockResolvedValue(null);
    prisma.appointment.create.mockResolvedValue({
      id: 'appt-staff-1',
      status: 'confirmed',
    });
    notifications.notifyUser.mockRejectedValue(new Error('SMTP offline'));

    const created = await service.createForStaff('advisor-1', {
      customer_id: 'cust-1',
      vehicle_id: 'veh-1',
      service_id: 'svc-1',
      start_at: startAt.toISOString(),
    });
    expect(created.id).toBe('appt-staff-1');
  });

  it('serializes concurrent bookings via transaction lock and rejects overflow', async () => {
    const { service, prisma } = makeAppointmentHarness();
    const startAt = nextOpenWeekdayAt(10, 0);
    let storedCount = 1; // capacity is 2, 1 already booked
    let lockChain = Promise.resolve();
    prisma.$executeRaw = vi.fn(async () => {
      const prev = lockChain;
      let release!: () => void;
      lockChain = new Promise<void>((res) => {
        release = res;
      });
      await prev;
      return release;
    });
    prisma.$transaction = vi.fn(async (fn: any) => {
      let releaseFn: any;
      const tx = {
        ...prisma,
        $executeRaw: vi.fn(async () => {
          releaseFn = await prisma.$executeRaw();
          return 1;
        }),
        appointment: {
          ...prisma.appointment,
          findMany: vi.fn(async () => bookedBays(startAt, storedCount)),
          create: vi.fn(async () => {
            storedCount += 1;
            return {
              id: `appt-${storedCount}`,
              vehicle: { plate_number: 'ABC123' },
            };
          }),
        },
      };
      try {
        return await fn(tx);
      } finally {
        if (typeof releaseFn === 'function') releaseFn();
      }
    });
    prisma.customer.findUnique.mockResolvedValue({ id: 'cust-1' });
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'veh-1',
      customer_id: 'cust-1',
    });
    prisma.service.findMany.mockResolvedValue([
      { id: 'svc-1', is_active: true, estimated_duration_minutes: 60 },
    ]);
    prisma.operatingHour.findUnique.mockResolvedValue({
      day_of_week: getWorkshopTimeParts(startAt).dayOfWeek,
      open_time: '08:00',
      close_time: '17:00',
      capacity: 2,
      is_closed: false,
    });
    prisma.closedDay.findFirst.mockResolvedValue(null);
    prisma.appointment.findFirst.mockResolvedValue(null);

    const results = await Promise.allSettled([
      service.create('user-1', {
        vehicle_id: 'veh-1',
        service_id: 'svc-1',
        start_at: startAt.toISOString(),
      }),
      service.create('user-2', {
        vehicle_id: 'veh-1',
        service_id: 'svc-1',
        start_at: startAt.toISOString(),
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      ConflictException,
    );
  });
});
