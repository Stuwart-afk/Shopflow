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

describe('AppointmentService', () => {
  function makeAppointmentHarness() {
    const prisma: any = {
      customer: { findUnique: vi.fn() },
      vehicle: { findUnique: vi.fn() },
      service: { findMany: vi.fn(), findUnique: vi.fn() },
      operatingHour: { findUnique: vi.fn() },
      closedDay: { findFirst: vi.fn() },
      appointment: {
        count: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      auditLog: { create: vi.fn() },
      notification: { create: vi.fn() },
    };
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
    prisma.vehicle.findUnique.mockResolvedValue({ id: 'veh-1', customer_id: 'cust-1' });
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
    prisma.closedDay.findFirst.mockResolvedValue({ id: 'closed-1', reason: 'Holiday' });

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
    prisma.vehicle.findUnique.mockResolvedValue({ id: 'veh-1', customer_id: 'cust-1' });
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
    prisma.vehicle.findUnique.mockResolvedValue({ id: 'veh-1', customer_id: 'cust-1' });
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
    prisma.appointment.count.mockResolvedValue(3);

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
    prisma.vehicle.findUnique.mockResolvedValue({ id: 'veh-1', customer_id: 'cust-1' });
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
    prisma.appointment.count.mockResolvedValue(1);
    prisma.appointment.findFirst.mockResolvedValue({ id: 'existing-appt' });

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
    prisma.vehicle.findUnique.mockResolvedValue({ id: 'veh-other', customer_id: 'cust-2' });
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
});
