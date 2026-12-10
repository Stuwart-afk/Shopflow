import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { NotificationService } from '../notification/notification.service.js';
import { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import { CreateStaffAppointmentDto } from './dto/create-staff-appointment.dto.js';
import { RescheduleAppointmentDto } from './dto/reschedule-appointment.dto.js';
import {
  assertConcurrentCapacityAvailable,
  assertVehicleHasNoConflict,
  assertWithinOperatingHours,
  computeDailySlotsAvailability,
  getWorkshopDateKeyBounds,
  getWorkshopDayBounds,
  getWorkshopTimeParts,
} from './appointment.domain.js';

const BOOKABLE_STATUSES = ['requested', 'confirmed'];
const CUSTOMER_CHANGE_CUTOFF_MS = 2 * 60 * 60 * 1000;

@Injectable()
export class AppointmentService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly notifications?: NotificationService,
  ) {}

  private async audit(
    actorId: string,
    action: string,
    appointmentId: string,
    details?: string,
  ) {
    await this.prisma.auditLog.create({
      data: {
        actor_id: actorId,
        action,
        entity_type: 'appointment',
        entity_id: appointmentId,
        details,
      },
    });
    this.realtime?.emit('appointments', action, appointmentId);
  }

  private async notifyCustomer(
    userId: string,
    type: string,
    message: string,
    emailSubject?: string,
  ) {
    if (this.notifications) {
      await this.notifications.notifyUser(userId, type, message, {
        emailSubject,
        pushTitle: emailSubject ?? 'ShopFlow Appointment Update',
      });
      return;
    }
    await this.prisma.notification.create({
      data: { user_id: userId, type, message },
    });
  }

  private async runInTransaction<T>(fn: (db: any) => Promise<T>): Promise<T> {
    if (typeof (this.prisma as any).$transaction === 'function') {
      return (this.prisma as any).$transaction(fn);
    }
    return fn(this.prisma);
  }

  private async validateConfiguredSlot(
    startAt: Date,
    endAt: Date,
    excludeAppointmentId?: string,
    vehicleId?: string,
    db: any = this.prisma,
  ) {
    const startParts = getWorkshopTimeParts(startAt);
    const todayParts = getWorkshopTimeParts(new Date());
    const isTargetToday = startParts.dateKey === todayParts.dateKey;
    const { dayStart, dayEnd } = getWorkshopDayBounds(startAt);

    const [hours, closedDay] = await Promise.all([
      db.operatingHour.findUnique({
        where: { day_of_week: startParts.dayOfWeek },
      }),
      db.closedDay.findFirst({
        where: { date: { gte: dayStart, lt: dayEnd } },
      }),
    ]);
    assertWithinOperatingHours(startAt, endAt, hours, closedDay);

    if (hours) {
      const where: any = {
        status: 'confirmed',
        start_at: { lt: endAt },
        end_at: { gt: startAt },
      };
      if (excludeAppointmentId) where.id = { not: excludeAppointmentId };
      const overlappingConfirmedCount = await db.appointment.count({ where });
      const todayActiveJobCount =
        isTargetToday && typeof db.repairJob?.count === 'function'
          ? await db.repairJob.count({
              where: {
                status: {
                  notIn: ['ready_for_pickup', 'delivered', 'cancelled'],
                },
                appointment: {
                  is: {
                    NOT: {
                      status: 'confirmed',
                      start_at: { lt: endAt },
                      end_at: { gt: startAt },
                    },
                  },
                },
              },
            })
          : 0;
      assertConcurrentCapacityAvailable({
        capacity: hours.capacity,
        overlappingConfirmedCount,
        todayActiveJobCount,
        isTargetToday,
      });
    }

    if (vehicleId) {
      const [activeRepairJob, overlappingAppointment] = await Promise.all([
        typeof db.repairJob?.findFirst === 'function'
          ? db.repairJob.findFirst({
              where: {
                vehicle_id: vehicleId,
                status: { notIn: ['delivered', 'cancelled'] },
              },
              select: { id: true },
            })
          : null,
        db.appointment.findFirst({
          where: {
            ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
            vehicle_id: vehicleId,
            status: { in: BOOKABLE_STATUSES },
            start_at: { lt: endAt },
            end_at: { gt: startAt },
          },
          select: { id: true },
        }),
      ]);
      assertVehicleHasNoConflict({
        hasActiveRepairJob: Boolean(activeRepairJob),
        hasOverlappingAppointment: Boolean(overlappingAppointment),
      });
    }
  }

  private async getCustomerId(userId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { user_id: userId },
    });
    if (!customer) throw new ForbiddenException('Customer profile not found');
    return customer.id;
  }

  async getAvailability(params: {
    date?: string;
    durationMinutes?: number;
    excludeAppointmentId?: string;
  }) {
    const todayParts = getWorkshopTimeParts(new Date());
    const targetDateKey = params.date?.trim() || todayParts.dateKey;
    const { dayStart, dayEnd, dateKey, dayOfWeek } =
      getWorkshopDateKeyBounds(targetDateKey);
    const isTargetToday = dateKey === todayParts.dateKey;

    const [hours, closedDay, confirmedAppointments, todayActiveJobs] =
      await Promise.all([
        this.prisma.operatingHour.findUnique({
          where: { day_of_week: dayOfWeek },
        }),
        this.prisma.closedDay.findFirst({
          where: { date: { gte: dayStart, lt: dayEnd } },
        }),
        this.prisma.appointment.findMany({
          where: {
            status: 'confirmed',
            start_at: { lt: dayEnd },
            end_at: { gt: dayStart },
            ...(params.excludeAppointmentId
              ? { id: { not: params.excludeAppointmentId } }
              : {}),
          },
          select: { start_at: true, end_at: true },
        }),
        isTargetToday && typeof (this.prisma as any).repairJob?.findMany === 'function'
          ? this.prisma.repairJob.findMany({
              where: {
                status: {
                  notIn: ['ready_for_pickup', 'delivered', 'cancelled'],
                },
              },
              select: {
                appointment: {
                  select: { start_at: true, end_at: true, status: true },
                },
              },
            })
          : Promise.resolve([]),
      ]);

    const computed = computeDailySlotsAvailability({
      dayStart,
      hours,
      closedDay,
      durationMinutes: params.durationMinutes ?? 60,
      confirmedAppointments,
      todayActiveJobs,
      isTargetToday,
    });
    return { date: dateKey, ...computed };
  }

  async create(userId: string, dto: CreateAppointmentDto) {
    const customerId = await this.getCustomerId(userId);
    const startAt = new Date(dto.start_at);
    if (Number.isNaN(startAt.getTime()))
      throw new BadRequestException('Invalid appointment date');
    if (startAt <= new Date())
      throw new BadRequestException(
        'Appointment must be scheduled in the future',
      );

    const requestedServiceIds = Array.from(new Set([dto.service_id, ...(dto.service_ids ?? [])]));
    const [vehicle, services] = await Promise.all([
      this.prisma.vehicle.findUnique({ where: { id: dto.vehicle_id } }),
      this.prisma.service.findMany({ where: { id: { in: requestedServiceIds } } }),
    ]);
    if (!vehicle || vehicle.customer_id !== customerId) {
      throw new ForbiddenException('You do not have access to this vehicle');
    }
    if (services.length !== requestedServiceIds.length || services.some((item) => !item.is_active))
      throw new BadRequestException('Selected service is unavailable');
    const serviceById = new Map(services.map((item) => [item.id, item]));
    const selectedServices = requestedServiceIds.map((id) => serviceById.get(id)!);
    const primaryService = selectedServices[0];
    const totalDuration = selectedServices.reduce((total, item) => total + item.estimated_duration_minutes, 0);

    const endAt = new Date(
      startAt.getTime() + totalDuration * 60_000,
    );
    const created = await this.runInTransaction(async (tx) => {
      await this.validateConfiguredSlot(
        startAt,
        endAt,
        undefined,
        vehicle.id,
        tx,
      );
      return tx.appointment.create({
        data: {
          customer_id: customerId,
          vehicle_id: vehicle.id,
          service_id: primaryService.id,
          start_at: startAt,
          end_at: endAt,
          notes: dto.notes,
          services: {
            create: selectedServices.map((item, index) => ({
              service_id: item.id,
              sort_order: index,
            })),
          },
        },
        include: {
          vehicle: true,
          service: true,
          services: {
            include: { service: true },
            orderBy: { sort_order: 'asc' },
          },
        },
      });
    });
    this.realtime?.emit('appointments', 'appointment_requested', created.id);
    if (this.notifications) {
      void this.notifications.notifyRoles(
        ['service_advisor', 'admin'],
        'appointment_requested',
        `New booking request from customer for ${created.vehicle?.plate_number || 'vehicle'} on ${startAt.toLocaleString()}.`,
        'New Booking Request',
      );
    }
    return created;
  }

  async listMine(userId: string) {
    const customerId = await this.getCustomerId(userId);
    const appointments = await this.prisma.appointment.findMany({
      where: { customer_id: customerId },
      include: {
        vehicle: true,
        service: true,
        services: { include: { service: true }, orderBy: { sort_order: 'asc' } },
        repair_job: { select: { id: true, job_number: true, status: true } },
      },
      orderBy: { start_at: 'desc' },
    });
    return appointments.map((appointment) =>
      appointment.repair_job?.status === 'delivered' &&
      appointment.status !== 'completed'
        ? { ...appointment, status: 'completed' }
        : appointment,
    );
  }

  async getMine(userId: string, appointmentId: string) {
    const customerId = await this.getCustomerId(userId);
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        vehicle: true,
        service: true,
        services: { include: { service: true }, orderBy: { sort_order: 'asc' } },
        repair_job: { select: { id: true, job_number: true, status: true } },
      },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    if (appointment.customer_id !== customerId)
      throw new ForbiddenException(
        'You do not have access to this appointment',
      );
    if (
      appointment.repair_job?.status === 'delivered' &&
      appointment.status !== 'completed'
    ) {
      return { ...appointment, status: 'completed' };
    }
    return appointment;
  }

  async cancel(userId: string, appointmentId: string, reason?: string) {
    const appointment = await this.getMine(userId, appointmentId);
    if (appointment.repair_job) {
      throw new BadRequestException(
        'Checked-in or completed appointments cannot be cancelled',
      );
    }
    if (!BOOKABLE_STATUSES.includes(appointment.status)) {
      throw new BadRequestException(
        'Only requested or confirmed appointments can be cancelled',
      );
    }
    if (
      new Date(appointment.start_at).getTime() - Date.now() <
      CUSTOMER_CHANGE_CUTOFF_MS
    ) {
      throw new BadRequestException(
        'Appointments within 2 hours of start time must be cancelled through the workshop',
      );
    }
    const cancelled = await this.prisma.appointment.update({
      where: { id: appointment.id },
      data: {
        status: 'cancelled',
        cancellation_reason: reason?.trim() || 'Cancelled by customer',
      },
      include: { vehicle: true, service: true },
    });
    this.realtime?.emit('appointments', 'appointment_cancelled', appointment.id);
    if (this.notifications) {
      void this.notifications.notifyRoles(
        ['service_advisor', 'admin'],
        'appointment_cancelled',
        `Customer cancelled appointment for ${cancelled.vehicle?.plate_number || 'vehicle'}.`,
        'Appointment Cancelled',
      );
    }
    return cancelled;
  }

  async rescheduleMine(
    userId: string,
    appointmentId: string,
    dto: RescheduleAppointmentDto,
  ) {
    const appointment = await this.getMine(userId, appointmentId);
    if (appointment.repair_job) {
      throw new BadRequestException(
        'Checked-in or completed appointments cannot be rescheduled',
      );
    }
    if (!BOOKABLE_STATUSES.includes(appointment.status)) {
      throw new BadRequestException(
        'Only requested or confirmed appointments can be rescheduled',
      );
    }
    if (
      new Date(appointment.start_at).getTime() - Date.now() <
      CUSTOMER_CHANGE_CUTOFF_MS
    ) {
      throw new BadRequestException(
        'Appointments within 2 hours of start time must be rescheduled through the workshop',
      );
    }

    const startAt = new Date(dto.start_at);
    if (Number.isNaN(startAt.getTime()) || startAt <= new Date()) {
      throw new BadRequestException(
        'Appointment must be scheduled in the future',
      );
    }
    const durationMinutes = appointment.services?.length
      ? appointment.services.reduce(
          (sum, item) => sum + item.service.estimated_duration_minutes,
          0,
        )
      : appointment.service.estimated_duration_minutes;
    const endAt = new Date(startAt.getTime() + durationMinutes * 60_000);
    const updated = await this.runInTransaction(async (tx) => {
      await this.validateConfiguredSlot(
        startAt,
        endAt,
        appointment.id,
        appointment.vehicle_id,
        tx,
      );
      return tx.appointment.update({
        where: { id: appointment.id },
        data: {
          start_at: startAt,
          end_at: endAt,
          status: 'requested',
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        },
        include: {
          vehicle: true,
          service: true,
          services: {
            include: { service: true },
            orderBy: { sort_order: 'asc' },
          },
        },
      });
    });
    this.realtime?.emit('appointments', 'appointment_rescheduled', appointment.id);
    if (this.notifications) {
      void this.notifications.notifyRoles(
        ['service_advisor', 'admin'],
        'appointment_rescheduled',
        `Customer rescheduled appointment for ${updated.vehicle?.plate_number || 'vehicle'} to ${startAt.toLocaleString()}.`,
        'Appointment Rescheduled',
      );
    }
    return updated;
  }

  async listForStaff() {
    const appointments = await this.prisma.appointment.findMany({
      include: {
        customer: {
          include: { user: { select: { name: true, email: true } } },
        },
        vehicle: true,
        service: true,
        repair_job: { select: { id: true, job_number: true, status: true } },
      },
      orderBy: { start_at: 'asc' },
    });
    const jobIds = appointments
      .map((appointment) => appointment.repair_job?.id)
      .filter((id): id is string => Boolean(id));
    const MILESTONE_ACTIONS = [
      'appointment_created_by_staff',
      'appointment_confirmed',
      'appointment_rescheduled',
      'appointment_cancelled',
      'repair_job_created',
      'appointment_checked_in',
      'inspection_submitted',
      'estimate_sent',
      'estimate_decision_submitted',
      'estimate_approved',
      'repair_status_changed',
      'repair_returned_to_work',
      'quality_inspection_submitted',
      'quality_inspection_passed',
      'vehicle_delivered',
    ];
    const history = await this.prisma.auditLog.findMany({
      where: {
        action: { in: MILESTONE_ACTIONS },
        OR: [
          {
            entity_type: 'appointment',
            entity_id: { in: appointments.map((appointment) => appointment.id) },
          },
          ...(jobIds.length
            ? [{ entity_type: 'repair_job', entity_id: { in: jobIds } }]
            : []),
        ],
      },
      orderBy: { created_at: 'asc' },
      select: {
        id: true,
        entity_type: true,
        entity_id: true,
        action: true,
        details: true,
        created_at: true,
        actor: { select: { name: true, role: true } },
      },
    });
    return appointments.map((appointment) => ({
      ...appointment,
      status:
        appointment.repair_job?.status === 'delivered' &&
        appointment.status !== 'completed'
          ? 'completed'
          : appointment.status,
      history: history.filter(
        (item) =>
          (item.entity_type === 'appointment' &&
            item.entity_id === appointment.id) ||
          (item.entity_type === 'repair_job' &&
            item.entity_id === appointment.repair_job?.id),
      ),
    }));
  }

  async createForStaff(actorId: string, dto: CreateStaffAppointmentDto) {
    const startAt = new Date(dto.start_at);
    if (Number.isNaN(startAt.getTime()) || startAt <= new Date())
      throw new BadRequestException(
        'Appointment must be scheduled in the future',
      );
    const [customer, vehicle, service] = await Promise.all([
      this.prisma.customer.findUnique({
        where: { id: dto.customer_id },
        include: { user: true },
      }),
      this.prisma.vehicle.findUnique({ where: { id: dto.vehicle_id } }),
      this.prisma.service.findUnique({ where: { id: dto.service_id } }),
    ]);
    if (!customer) throw new NotFoundException('Customer not found');
    if (!vehicle || vehicle.customer_id !== customer.id)
      throw new BadRequestException(
        'The selected vehicle does not belong to this customer',
      );
    if (!service || !service.is_active)
      throw new BadRequestException('Selected service is unavailable');
    const endAt = new Date(
      startAt.getTime() + service.estimated_duration_minutes * 60_000,
    );
    const appointment = await this.runInTransaction(async (tx) => {
      await this.validateConfiguredSlot(
        startAt,
        endAt,
        undefined,
        vehicle.id,
        tx,
      );
      return tx.appointment.create({
        data: {
          customer_id: customer.id,
          vehicle_id: vehicle.id,
          service_id: service.id,
          start_at: startAt,
          end_at: endAt,
          status: 'confirmed',
          notes: dto.notes,
        },
        include: {
          customer: {
            include: { user: { select: { name: true, email: true } } },
          },
          vehicle: true,
          service: true,
        },
      });
    });
    await this.audit(actorId, 'appointment_created_by_staff', appointment.id);
    await this.notifyCustomer(
      customer.user_id,
      'appointment_confirmed',
      `Your ShopFlow appointment was booked for ${startAt.toLocaleString()}.`,
      'ShopFlow Appointment Confirmed',
    );
    return appointment;
  }

  async confirmForStaff(appointmentId: string, actorId: string) {
    const updated = await this.runInTransaction(async (tx) => {
      const appointment = await tx.appointment.findUnique({
        where: { id: appointmentId },
        include: { customer: true },
      });
      if (!appointment) throw new NotFoundException('Appointment not found');
      if (appointment.status !== 'requested') {
        throw new BadRequestException(
          'Only requested appointments can be confirmed',
        );
      }
      await this.validateConfiguredSlot(
        new Date(appointment.start_at),
        new Date(appointment.end_at),
        appointment.id,
        appointment.vehicle_id,
        tx,
      );
      return tx.appointment.update({
        where: { id: appointmentId },
        data: { status: 'confirmed' },
        include: {
          customer: {
            include: { user: { select: { name: true, email: true } } },
          },
          vehicle: true,
          service: true,
        },
      });
    });
    await this.audit(actorId, 'appointment_confirmed', appointmentId);
    await this.notifyCustomer(
      updated.customer.user_id,
      'appointment_confirmed',
      'Your ShopFlow appointment was confirmed.',
      'ShopFlow Appointment Confirmed',
    );
    return updated;
  }

  async cancelForStaff(appointmentId: string, actorId: string, reason: string) {
    if (!reason?.trim()) {
      throw new BadRequestException('Cancellation reason is required');
    }
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { customer: true, repair_job: { select: { id: true } } },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    if (appointment.repair_job) {
      throw new BadRequestException(
        'Checked-in or completed appointments cannot be cancelled',
      );
    }
    if (!BOOKABLE_STATUSES.includes(appointment.status)) {
      throw new BadRequestException(
        'Only requested or confirmed appointments can be cancelled',
      );
    }
    const updated = await this.prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: 'cancelled', cancellation_reason: reason.trim() },
      include: {
        customer: {
          include: { user: { select: { name: true, email: true } } },
        },
        vehicle: true,
        service: true,
      },
    });
    await this.audit(
      actorId,
      'appointment_cancelled',
      appointmentId,
      reason.trim(),
    );
    await this.notifyCustomer(
      appointment.customer.user_id,
      'appointment_cancelled',
      `Your ShopFlow appointment was cancelled by the workshop. Reason: ${reason.trim()}`,
      'ShopFlow Appointment Cancelled',
    );
    return updated;
  }

  async rescheduleForStaff(
    appointmentId: string,
    dto: RescheduleAppointmentDto,
    actorId: string,
  ) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        service: true,
        services: { include: { service: true } },
        repair_job: { select: { id: true } },
      },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    if (appointment.repair_job) {
      throw new BadRequestException(
        'Checked-in or completed appointments cannot be rescheduled',
      );
    }
    if (!BOOKABLE_STATUSES.includes(appointment.status)) {
      throw new BadRequestException(
        'Only requested or confirmed appointments can be rescheduled',
      );
    }
    const startAt = new Date(dto.start_at);
    if (Number.isNaN(startAt.getTime()) || startAt <= new Date()) {
      throw new BadRequestException(
        'Appointment must be scheduled in the future',
      );
    }
    const durationMinutes = appointment.services?.length
      ? appointment.services.reduce(
          (sum, item) => sum + item.service.estimated_duration_minutes,
          0,
        )
      : appointment.service.estimated_duration_minutes;
    const endAt = new Date(startAt.getTime() + durationMinutes * 60_000);
    const updated = await this.runInTransaction(async (tx) => {
      await this.validateConfiguredSlot(
        startAt,
        endAt,
        appointmentId,
        appointment.vehicle_id,
        tx,
      );
      return tx.appointment.update({
        where: { id: appointmentId },
        data: { start_at: startAt, end_at: endAt },
        include: {
          customer: {
            include: { user: { select: { name: true, email: true } } },
          },
          vehicle: true,
          service: true,
        },
      });
    });
    const customer = await this.prisma.customer.findUnique({
      where: { id: appointment.customer_id },
    });
    await this.audit(actorId, 'appointment_rescheduled', appointmentId);
    if (customer)
      await this.notifyCustomer(
        customer.user_id,
        'appointment_rescheduled',
        `Your appointment was moved to ${startAt.toLocaleString()}.`,
        'ShopFlow Appointment Rescheduled',
      );
    return updated;
  }
}
