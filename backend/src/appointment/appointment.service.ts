import type { Prisma } from '@prisma/client';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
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
  assertAppointmentTransition,
  assertVehicleHasNoConflict,
  BOOKABLE_APPOINTMENT_STATUSES,
  computeBookableDates,
  getWorkshopDateKeyBounds,
  getWorkshopTimeParts,
  type SlotAvailability,
  DEFAULT_WORKSHOP_TIMEZONE,
} from './appointment.domain.js';
import {
  bookingState,
  durationOf,
  changeMinutes,
  graceMinutes,
  leadMinutes,
} from './workshop-calendar.js';
import { calendarFrom, loadReservations, lockSchedule } from './scheduling.js';

function currentVersion(a: { id: string; status: string; updated_at: Date }) {
  return {
    id: a.id,
    status: a.status,
    updated_at: a.updated_at,
    repair_job: null,
  };
}
function assertCurrent(
  appointment: { status: string; start_at: Date; updated_at: Date },
  expected?: string,
) {
  if (expected && +appointment.updated_at !== Date.parse(expected))
    throw new ConflictException(
      'The booking has changed since you opened it. Refresh and review the new schedule.',
    );
  if (
    appointment.status === 'expired' ||
    (appointment.status === 'requested' && +appointment.start_at <= Date.now())
  )
    throw new BadRequestException(
      'This request expired. Create a new appointment.',
    );
}
function workshopTime(date: Date) {
  return date.toLocaleString('en-PH', {
    timeZone: DEFAULT_WORKSHOP_TIMEZONE,
    timeZoneName: 'short',
  });
}

const BOOKABLE_STATUSES: string[] = [...BOOKABLE_APPOINTMENT_STATUSES];
const CUSTOMER_CHANGE_CUTOFF_MS = changeMinutes * 60_000;

@Injectable()
export class AppointmentService {
  private readonly logger = new Logger(AppointmentService.name);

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
    try {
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
    } catch (error) {
      this.logger.warn(
        `Non-fatal customer notification failure (${type}): ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private notifyRolesSafe(
    roles: string[],
    type: string,
    message: string,
    subject: string,
  ) {
    if (!this.notifications) return;
    void Promise.resolve(
      this.notifications.notifyRoles(roles, type, message, subject),
    ).catch((error) => {
      this.logger.warn(
        `Non-fatal role notification failure (${type}): ${error instanceof Error ? error.message : String(error)}`,
      );
    });
  }

  private async resolveSelectedServices(
    db: Prisma.TransactionClient,
    serviceId: string,
    serviceIds?: string[],
  ) {
    const requestedServiceIds = Array.from(
      new Set([serviceId, ...(serviceIds ?? [])]),
    );
    const services = await db.service.findMany({
      where: { id: { in: requestedServiceIds } },
    });
    if (
      services.length !== requestedServiceIds.length ||
      services.some((item) => !item.is_active)
    ) {
      throw new BadRequestException('Selected service is unavailable');
    }
    const serviceById = new Map(services.map((item) => [item.id, item]));
    const selectedServices = requestedServiceIds.map((id) =>
      serviceById.get(id)!,
    );
    const totalDuration = durationOf({
      service: selectedServices[0],
      services: selectedServices.map((service) => ({ service })),
    });
    return {
      selectedServices,
      primaryService: selectedServices[0],
      totalDuration,
    };
  }

  private async runInTransaction<T>(
    fn: (db: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockSchedule(tx);
        return fn(tx);
      });
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2025')
        throw new ConflictException(
          'This appointment changed. Refresh before trying again.',
        );
      throw error;
    }
  }

  private async validateConfiguredSlot(
    startAt: Date,
    duration: number,
    excludeAppointmentId: string | undefined,
    vehicleId: string,
    db: Prisma.TransactionClient,
    customer = false,
  ) {
    const now = new Date();
    if (startAt <= now)
      throw new BadRequestException(
        'This appointment has expired. Select a future time.',
      );
    if (customer && +startAt - +now < leadMinutes * 60000)
      throw new BadRequestException(
        'Customer appointments require ' +
          leadMinutes +
          ' minutes of notice. Contact the workshop for earlier times.',
      );
    const record = await db.vehicle.findUnique({
      where: { id: vehicleId },
      select: {
        archived_at: true,
        customer: { select: { archived_at: true } },
      },
    });
    if (record?.archived_at || record?.customer?.archived_at)
      throw new BadRequestException(
        'Archived customers and vehicles cannot be booked.',
      );
    const calendar = await calendarFrom(db);
    const parts = calendar.reserve(startAt, duration);
    const endAt = parts.at(-1)!.end_at;
    const reservations = await loadReservations(
      db,
      calendar,
      now,
      excludeAppointmentId,
    );
    if (!calendar.remaining(parts, reservations))
      throw new ConflictException(
        'The selected time has reached service capacity. Choose another slot.',
      );
    const activeRepairJob = await db.repairJob.findFirst({
      where: {
        vehicle_id: vehicleId,
        status: { notIn: ['delivered', 'cancelled'] },
      },
      select: { id: true },
    });
    assertVehicleHasNoConflict({
      hasActiveRepairJob: !!activeRepairJob,
      hasOverlappingAppointment: reservations.some(
        (a) =>
          a.vehicle_id === vehicleId &&
          a.start_at < endAt &&
          a.end_at > startAt,
      ),
    });
    return endAt;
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
    customer?: boolean;
    excludeAppointmentId?: string;
    customerUserId?: string;
  }) {
    const now = new Date();
    const { dayStart, dateKey } = getWorkshopDateKeyBounds(
      params.date?.trim() || getWorkshopTimeParts(now).dateKey,
    );
    const calendar = await calendarFrom(this.prisma);
    const day = calendar.shift(dayStart);
    const reservations = await loadReservations(
      this.prisma,
      calendar,
      now,
      params.excludeAppointmentId,
    );
    const existing = params.excludeAppointmentId
      ? await this.prisma.appointment.findFirst({
          where: {
            id: params.excludeAppointmentId,
            ...(params.customer
              ? { customer: { user_id: params.customerUserId ?? '' } }
              : {}),
          },
          select: { booked_minutes: true },
        })
      : null;
    if (params.excludeAppointmentId && !existing)
      throw new NotFoundException('Appointment not found');
    const duration = existing?.booked_minutes ?? params.durationMinutes ?? 60;
    if (
      !Number.isSafeInteger(duration) ||
      duration < 15 ||
      duration > 21 * 1440
    )
      throw new BadRequestException('Invalid service duration.');
    const slots: SlotAvailability[] = [];
    for (
      let ms = +day.start_at;
      !day.reason && ms < +day.end_at;
      ms += 30 * 60000
    ) {
      const start = new Date(ms);
      const parts = calendar.reserve(start, duration);
      const remaining = calendar.remaining(parts, reservations);
      const local = getWorkshopTimeParts(start).minutesOfDay;
      slots.push({
        time:
          String(Math.floor(local / 60)).padStart(2, '0') +
          ':' +
          String(local % 60).padStart(2, '0'),
        startAt: start.toISOString(),
        endAt: parts.at(-1)!.end_at.toISOString(),
        remaining,
        isFull: remaining === 0,
        isPast:
          ms <= +now || (!!params.customer && ms - +now < leadMinutes * 60000),
      });
    }
    return {
      date: dateKey,
      isClosed: !!day.reason,
      closedReason: day.reason,
      openTime: day.open,
      closeTime: day.close,
      capacity: day.capacity,
      leadMinutes: params.customer ? leadMinutes : 0,
      slots,
    };
  }

  async getBookableDates(days = 14) {
    const todayParts = getWorkshopTimeParts(new Date());
    const { dayStart } = getWorkshopDateKeyBounds(todayParts.dateKey);
    const [operatingHours, closedDays] = await Promise.all([
      this.prisma.operatingHour.findMany(),
      this.prisma.closedDay.findMany({
        where: { date: { gte: dayStart } },
      }),
    ]);
    return computeBookableDates({
      operatingHours,
      closedDays,
      days,
    });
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

    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: dto.vehicle_id },
    });
    if (!vehicle || vehicle.customer_id !== customerId) {
      throw new ForbiddenException('You do not have access to this vehicle');
    }

    const created = await this.runInTransaction(async (tx) => {
      const { selectedServices, primaryService, totalDuration } =
        await this.resolveSelectedServices(tx, dto.service_id, dto.service_ids);
      const endAt = await this.validateConfiguredSlot(
        startAt,
        totalDuration,
        undefined,
        vehicle.id,
        tx,
        true,
      );
      return tx.appointment.create({
        data: {
          customer_id: customerId,
          vehicle_id: vehicle.id,
          service_id: primaryService.id,
          booked_minutes: totalDuration,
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
    this.notifyRolesSafe(
      ['service_advisor', 'admin'],
      'appointment_requested',
      `New booking request from customer for ${created.vehicle?.plate_number || 'vehicle'} on ${workshopTime(startAt)}.`,
      'New Booking Request',
    );
    return created;
  }

  async listMine(userId: string) {
    const customerId = await this.getCustomerId(userId);
    const appointments = await this.prisma.appointment.findMany({
      where: { customer_id: customerId },
      include: {
        vehicle: true,
        service: true,
        services: {
          include: { service: true },
          orderBy: { sort_order: 'asc' },
        },
        repair_job: { select: { id: true, job_number: true, status: true } },
      },
      orderBy: { start_at: 'desc' },
    });
    return appointments.map((appointment) =>
      appointment.repair_job?.status === 'delivered' &&
      appointment.status !== 'completed'
        ? { ...appointment, status: 'completed' }
        : bookingState(appointment),
    );
  }

  async getMine(userId: string, appointmentId: string) {
    const customerId = await this.getCustomerId(userId);
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        vehicle: true,
        service: true,
        services: {
          include: { service: true },
          orderBy: { sort_order: 'asc' },
        },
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
    return bookingState(appointment);
  }

  async cancel(
    userId: string,
    appointmentId: string,
    reason?: string,
    expected?: string,
  ) {
    const appointment = await this.getMine(userId, appointmentId);
    assertCurrent(appointment, expected);
    if (appointment.repair_job) {
      throw new BadRequestException(
        'Checked-in or completed appointments cannot be cancelled',
      );
    }
    assertAppointmentTransition(
      appointment.status,
      'cancelled',
      'Only requested or confirmed appointments can be cancelled',
    );
    if (
      new Date(appointment.start_at).getTime() - Date.now() <
      CUSTOMER_CHANGE_CUTOFF_MS
    ) {
      throw new BadRequestException(
        'Appointments within ' +
          changeMinutes +
          ' minutes of start time must be cancelled through the workshop',
      );
    }
    const cancelled = await this.runInTransaction(async (tx) => {
      return tx.appointment.update({
        where: currentVersion(appointment),
        data: {
          status: 'cancelled',
          cancellation_reason: reason?.trim() || 'Cancelled by customer',
        },
        include: { vehicle: true, service: true },
      });
    });
    this.realtime?.emit(
      'appointments',
      'appointment_cancelled',
      appointment.id,
    );
    this.notifyRolesSafe(
      ['service_advisor', 'admin'],
      'appointment_cancelled',
      `Customer cancelled appointment for ${cancelled.vehicle?.plate_number || 'vehicle'}.`,
      'Appointment Cancelled',
    );
    return cancelled;
  }

  async rescheduleMine(
    userId: string,
    appointmentId: string,
    dto: RescheduleAppointmentDto,
    expected?: string,
  ) {
    const appointment = await this.getMine(userId, appointmentId);
    assertCurrent(appointment, expected);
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
        'Appointments within ' +
          changeMinutes +
          ' minutes of start time must be rescheduled through the workshop',
      );
    }

    const startAt = new Date(dto.start_at);
    if (Number.isNaN(startAt.getTime()) || startAt <= new Date()) {
      throw new BadRequestException(
        'Appointment must be scheduled in the future',
      );
    }
    const totalDuration = durationOf(appointment);
    const updated = await this.runInTransaction(async (tx) => {
      const endAt = await this.validateConfiguredSlot(
        startAt,
        totalDuration,
        appointment.id,
        appointment.vehicle_id,
        tx,
        true,
      );
      await tx.auditLog.create({
        data: {
          actor_id: userId,
          entity_id: appointment.id,
          entity_type: 'appointment',
          action: 'appointment_rescheduled',
          details: JSON.stringify({
            before: appointment.start_at,
            after: startAt,
          }),
        },
      });
      return tx.appointment.update({
        where: currentVersion(appointment),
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
    this.realtime?.emit(
      'appointments',
      'appointment_rescheduled',
      appointment.id,
    );
    this.notifyRolesSafe(
      ['service_advisor', 'admin'],
      'appointment_rescheduled',
      `Customer rescheduled appointment for ${updated.vehicle?.plate_number || 'vehicle'} to ${workshopTime(startAt)}.`,
      'Appointment Rescheduled',
    );
    return updated;
  }

  // Compute counts from the booking index. Only hydrate customer, capacity
  // and audit details for the visible page.
  async staffQueue(query: Record<string, string>) {
    const pageSize = 8;
    const value = (key: string) =>
      typeof query[key] === 'string' ? query[key].trim() : '';
    const search = value('search').slice(0, 160);
    const match = { contains: search, mode: 'insensitive' as const };
    const [index, hits] = await Promise.all([
      this.prisma.appointment.findMany({
        select: {
          id: true,
          status: true,
          start_at: true,
          repair_job: { select: { status: true } },
        },
        orderBy: [{ start_at: 'asc' }, { id: 'asc' }],
      }),
      search
        ? this.prisma.appointment.findMany({
            select: { id: true },
            where: {
              OR: [
                { id: match },
                { notes: match },
                { customer: { user: { name: match } } },
                { customer: { user: { email: match } } },
                { vehicle: { plate_number: match } },
                { vehicle: { make: match } },
                { vehicle: { model: match } },
                { service: { name: match } },
                { services: { some: { service: { name: match } } } },
              ],
            },
          })
        : null,
    ]);
    const ids = hits ? new Set(hits.map((a) => a.id)) : null;
    const now = Date.now();
    const format = new Intl.DateTimeFormat('sv-SE', {
      timeZone: DEFAULT_WORKSHOP_TIMEZONE,
    });
    const today = format.format(now);
    const queue = value('queue') || 'active';
    const date = value('date');
    const counts: Record<string, number> = {
      active: 0,
      requested: 0,
      confirmed: 0,
      completed: 0,
      cancelled: 0,
      expired: 0,
      no_show: 0,
      today: 0,
      upcoming: 0,
    };
    const selected: string[] = [],
      requests: string[] = [];
    for (const a of index) {
      const status =
        a.repair_job?.status === 'delivered'
          ? 'completed'
          : bookingState(a, now).status;
      const day = format.format(a.start_at);
      const buckets = [status, 'all'];
      if (!ids || ids.has(a.id)) counts[day] = (counts[day] ?? 0) + 1;
      if (status === 'confirmed' || status === 'requested')
        buckets.push('active');
      if (status === 'confirmed' && !a.repair_job && day >= today)
        buckets.push(day === today ? 'today' : 'upcoming');
      for (const bucket of buckets) counts[bucket] = (counts[bucket] ?? 0) + 1;
      if (
        (queue !== 'all' && !buckets.includes(queue)) ||
        (date && date !== day) ||
        (ids && !ids.has(a.id))
      )
        continue;
      (status === 'requested' ? requests : selected).push(a.id);
    }
    const filtered = requests.concat(selected);
    const page = Math.min(
      Math.max(1, Math.ceil(filtered.length / pageSize)),
      Math.max(1, Math.trunc(Number(value('page'))) || 1),
    );
    const slice = filtered.slice((page - 1) * pageSize, page * pageSize);
    const rows = slice.length ? await this.listForStaff(slice) : [];
    return {
      counts,
      page,
      pageSize,
      total: filtered.length,
      rows: rows.sort((a, b) => slice.indexOf(a.id) - slice.indexOf(b.id)),
    };
  }

  async listForStaff(ids?: string[]) {
    const appointments = await this.prisma.appointment.findMany({
      where: ids ? { id: { in: ids } } : undefined,
      include: {
        customer: {
          include: { user: { select: { name: true, email: true } } },
        },
        vehicle: true,
        service: true,
        services: { include: { service: true } },
        repair_job: {
          select: {
            id: true,
            job_number: true,
            status: true,
            checked_in_at: true,
          },
        },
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
      'appointment_no_show',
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
            entity_id: {
              in: appointments.map((appointment) => appointment.id),
            },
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
    const now = new Date();
    const calendar = await calendarFrom(this.prisma);
    const reservations = await loadReservations(this.prisma, calendar, now);
    return appointments.map((appointment) => {
      const state = bookingState(appointment, +now);
      const eligible =
        ['requested', 'confirmed'].includes(state.status) &&
        !appointment.repair_job &&
        appointment.end_at > now;
      let is_overloaded = false;
      let slots_remaining: number | null = null;
      if (eligible) {
        try {
          const parts = calendar.reserve(
            appointment.start_at,
            durationOf(appointment),
          );
          const available = calendar.remaining(
            parts,
            reservations.filter((a) => a.id !== appointment.id),
          );
          is_overloaded = available === 0;
          slots_remaining = Math.max(0, available - 1);
        } catch (error) {
          if (!(error instanceof BadRequestException)) throw error;
          is_overloaded = true;
        }
      }
      return {
        ...state,
        status:
          appointment.repair_job?.status === 'delivered'
            ? 'completed'
            : state.status,
        is_overloaded,
        slots_remaining,
        history: history.filter(
          (item) =>
            (item.entity_type === 'appointment' &&
              item.entity_id === appointment.id) ||
            (item.entity_type === 'repair_job' &&
              item.entity_id === appointment.repair_job?.id),
        ),
      };
    });
  }

  async createForStaff(actorId: string, dto: CreateStaffAppointmentDto) {
    const startAt = new Date(dto.start_at);
    if (Number.isNaN(startAt.getTime()) || startAt <= new Date())
      throw new BadRequestException(
        'Appointment must be scheduled in the future',
      );
    const [customer, vehicle] = await Promise.all([
      this.prisma.customer.findUnique({
        where: { id: dto.customer_id },
        include: { user: true },
      }),
      this.prisma.vehicle.findUnique({ where: { id: dto.vehicle_id } }),
    ]);
    if (!customer) throw new NotFoundException('Customer not found');
    if (!vehicle || vehicle.customer_id !== customer.id)
      throw new BadRequestException(
        'The selected vehicle does not belong to this customer',
      );
    const appointment = await this.runInTransaction(async (tx) => {
      const { selectedServices, primaryService, totalDuration } =
        await this.resolveSelectedServices(tx, dto.service_id, dto.service_ids);
      const endAt = await this.validateConfiguredSlot(
        startAt,
        totalDuration,
        undefined,
        vehicle.id,
        tx,
        false,
      );
      return tx.appointment.create({
        data: {
          customer_id: customer.id,
          vehicle_id: vehicle.id,
          service_id: primaryService.id,
          booked_minutes: totalDuration,
          start_at: startAt,
          end_at: endAt,
          status: 'confirmed',
          notes: dto.notes,
          services: {
            create: selectedServices.map((item, index) => ({
              service_id: item.id,
              sort_order: index,
            })),
          },
        },
        include: {
          customer: {
            include: { user: { select: { name: true, email: true } } },
          },
          vehicle: true,
          service: true,
          services: {
            include: { service: true },
            orderBy: { sort_order: 'asc' },
          },
        },
      });
    });
    await this.audit(actorId, 'appointment_created_by_staff', appointment.id);
    await this.notifyCustomer(
      customer.user_id,
      'appointment_confirmed',
      `Your ShopFlow appointment was booked for ${workshopTime(startAt)}.`,
      'ShopFlow Appointment Confirmed',
    );
    return appointment;
  }

  async confirmForStaff(
    appointmentId: string,
    actorId: string,
    expected?: string,
  ) {
    const updated = await this.runInTransaction(async (tx) => {
      const appointment = await tx.appointment.findUnique({
        where: { id: appointmentId },
        include: {
          customer: true,
          service: true,
          services: { include: { service: true } },
        },
      });
      if (!appointment) throw new NotFoundException('Appointment not found');
      assertCurrent(appointment, expected);
      if (appointment.status !== 'requested')
        throw new ConflictException(
          'Only a pending request can be confirmed. Refresh the queue.',
        );
      const endAt = await this.validateConfiguredSlot(
        appointment.start_at,
        durationOf(appointment),
        appointment.id,
        appointment.vehicle_id,
        tx,
      );
      return tx.appointment.update({
        where: currentVersion(appointment),
        data: { status: 'confirmed', end_at: endAt },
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

  async cancelForStaff(
    appointmentId: string,
    actorId: string,
    reason: string,
    expected?: string,
  ) {
    if (!reason?.trim()) {
      throw new BadRequestException('Cancellation reason is required');
    }
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { customer: true, repair_job: { select: { id: true } } },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    assertCurrent(appointment, expected);
    if (appointment.repair_job) {
      throw new BadRequestException(
        'Checked-in or completed appointments cannot be cancelled',
      );
    }
    assertAppointmentTransition(
      appointment.status,
      'cancelled',
      'Only requested or confirmed appointments can be cancelled',
    );
    const updated = await this.runInTransaction(async (tx) => {
      return tx.appointment.update({
        where: currentVersion(appointment),
        data: { status: 'cancelled', cancellation_reason: reason.trim() },
        include: {
          customer: {
            include: { user: { select: { name: true, email: true } } },
          },
          vehicle: true,
          service: true,
        },
      });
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
    expected?: string,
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
    assertCurrent(appointment, expected);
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
    const totalDuration = durationOf(appointment);
    const updated = await this.runInTransaction(async (tx) => {
      const endAt = await this.validateConfiguredSlot(
        startAt,
        totalDuration,
        appointment.id,
        appointment.vehicle_id,
        tx,
        false,
      );
      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          entity_id: appointmentId,
          entity_type: 'appointment',
          action: 'appointment_rescheduled',
          details: JSON.stringify({
            before: appointment.start_at,
            after: startAt,
          }),
        },
      });
      return tx.appointment.update({
        where: currentVersion(appointment),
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
    this.realtime?.emit(
      'appointments',
      'appointment_rescheduled',
      appointmentId,
    );
    if (customer)
      await this.notifyCustomer(
        customer.user_id,
        'appointment_rescheduled',
        `Your appointment was moved to ${workshopTime(startAt)}.`,
        'ShopFlow Appointment Rescheduled',
      );
    return updated;
  }

  async markNoShowForStaff(
    appointmentId: string,
    actorId: string,
    reason?: string,
    expected?: string,
  ) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { customer: true, repair_job: { select: { id: true } } },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    assertCurrent(appointment, expected);
    if (appointment.repair_job) {
      throw new BadRequestException(
        'Checked-in or completed appointments cannot be marked as no-show',
      );
    }
    assertAppointmentTransition(
      appointment.status,
      'no_show',
      'Only confirmed appointments can be marked as no-show',
    );
    if (+appointment.start_at + graceMinutes * 60000 > Date.now()) {
      throw new BadRequestException(
        'Wait until the ' + graceMinutes + ' minute grace period has elapsed.',
      );
    }
    const finalReason = reason?.trim() || 'Customer did not arrive (no-show)';
    const updated = await this.runInTransaction(async (tx) => {
      return tx.appointment.update({
        where: currentVersion(appointment),
        data: {
          status: 'no_show',
          cancellation_reason: finalReason,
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
    await this.audit(
      actorId,
      'appointment_no_show',
      appointmentId,
      finalReason,
    );
    await this.notifyCustomer(
      appointment.customer.user_id,
      'appointment_no_show',
      'Your ShopFlow appointment was marked as a no-show because the vehicle did not arrive on time.',
      'ShopFlow Appointment Marked No-Show',
    );
    return updated;
  }
}
