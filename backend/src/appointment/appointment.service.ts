import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import { RescheduleAppointmentDto } from './dto/reschedule-appointment.dto.js';

const BOOKABLE_STATUSES = ['requested', 'confirmed'];

@Injectable()
export class AppointmentService {
  constructor(private readonly prisma: PrismaService) {}

  private async audit(actorId: string, action: string, appointmentId: string) {
    await this.prisma.auditLog.create({ data: { actor_id: actorId, action, entity_type: 'appointment', entity_id: appointmentId } });
  }

  private async notifyCustomer(userId: string, type: string, message: string) {
    await this.prisma.notification.create({ data: { user_id: userId, type, message } });
  }

  private async getCustomerId(userId: string) {
    const customer = await this.prisma.customer.findUnique({ where: { user_id: userId } });
    if (!customer) throw new ForbiddenException('Customer profile not found');
    return customer.id;
  }

  async create(userId: string, dto: CreateAppointmentDto) {
    const customerId = await this.getCustomerId(userId);
    const startAt = new Date(dto.start_at);
    if (Number.isNaN(startAt.getTime())) throw new BadRequestException('Invalid appointment date');
    if (startAt <= new Date()) throw new BadRequestException('Appointment must be scheduled in the future');

    const [vehicle, service] = await Promise.all([
      this.prisma.vehicle.findUnique({ where: { id: dto.vehicle_id } }),
      this.prisma.service.findUnique({ where: { id: dto.service_id } }),
    ]);
    if (!vehicle || vehicle.customer_id !== customerId) {
      throw new ForbiddenException('You do not have access to this vehicle');
    }
    if (!service || !service.is_active) throw new BadRequestException('Selected service is unavailable');

    const endAt = new Date(startAt.getTime() + service.estimated_duration_minutes * 60_000);
    if (startAt.getHours() < 8 || endAt.getHours() > 17 || endAt.getDate() !== startAt.getDate()) {
      throw new BadRequestException('Appointments must be between 8:00 AM and 5:00 PM');
    }

    const conflict = await this.prisma.appointment.findFirst({
      where: {
        vehicle_id: vehicle.id,
        status: { in: BOOKABLE_STATUSES },
        start_at: { lt: endAt },
        end_at: { gt: startAt },
      },
    });
    if (conflict) throw new ConflictException('This vehicle already has an appointment during that time');

    return this.prisma.appointment.create({
      data: {
        customer_id: customerId,
        vehicle_id: vehicle.id,
        service_id: service.id,
        start_at: startAt,
        end_at: endAt,
        notes: dto.notes,
      },
      include: { vehicle: true, service: true },
    });
  }

  async listMine(userId: string) {
    const customerId = await this.getCustomerId(userId);
    return this.prisma.appointment.findMany({
      where: { customer_id: customerId },
      include: { vehicle: true, service: true },
      orderBy: { start_at: 'desc' },
    });
  }

  async getMine(userId: string, appointmentId: string) {
    const customerId = await this.getCustomerId(userId);
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { vehicle: true, service: true },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    if (appointment.customer_id !== customerId) throw new ForbiddenException('You do not have access to this appointment');
    return appointment;
  }

  async cancel(userId: string, appointmentId: string) {
    const appointment = await this.getMine(userId, appointmentId);
    if (!BOOKABLE_STATUSES.includes(appointment.status)) {
      throw new BadRequestException('Only requested or confirmed appointments can be cancelled');
    }
    return this.prisma.appointment.update({
      where: { id: appointment.id },
      data: { status: 'cancelled' },
      include: { vehicle: true, service: true },
    });
  }

  async listForStaff() {
    return this.prisma.appointment.findMany({
      include: { customer: { include: { user: { select: { name: true, email: true } } } }, vehicle: true, service: true },
      orderBy: { start_at: 'asc' },
    });
  }

  async confirmForStaff(appointmentId: string, actorId: string) {
    const appointment = await this.prisma.appointment.findUnique({ where: { id: appointmentId }, include: { customer: true } });
    if (!appointment) throw new NotFoundException('Appointment not found');
    if (appointment.status !== 'requested') {
      throw new BadRequestException('Only requested appointments can be confirmed');
    }
    const updated = await this.prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: 'confirmed' },
      include: { customer: { include: { user: { select: { name: true, email: true } } } }, vehicle: true, service: true },
    });
    await this.audit(actorId, 'appointment_confirmed', appointmentId);
    await this.notifyCustomer(appointment.customer.user_id, 'appointment_confirmed', 'Your ShopFlow appointment was confirmed.');
    return updated;
  }

  async cancelForStaff(appointmentId: string, actorId: string) {
    const appointment = await this.prisma.appointment.findUnique({ where: { id: appointmentId }, include: { customer: true } });
    if (!appointment) throw new NotFoundException('Appointment not found');
    if (!BOOKABLE_STATUSES.includes(appointment.status)) {
      throw new BadRequestException('Only requested or confirmed appointments can be cancelled');
    }
    const updated = await this.prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: 'cancelled' },
      include: { customer: { include: { user: { select: { name: true, email: true } } } }, vehicle: true, service: true },
    });
    await this.audit(actorId, 'appointment_cancelled', appointmentId);
    await this.notifyCustomer(appointment.customer.user_id, 'appointment_cancelled', 'Your ShopFlow appointment was cancelled by the workshop.');
    return updated;
  }

  async rescheduleForStaff(appointmentId: string, dto: RescheduleAppointmentDto, actorId: string) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { service: true },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    if (!BOOKABLE_STATUSES.includes(appointment.status)) {
      throw new BadRequestException('Only requested or confirmed appointments can be rescheduled');
    }
    const startAt = new Date(dto.start_at);
    if (Number.isNaN(startAt.getTime()) || startAt <= new Date()) {
      throw new BadRequestException('Appointment must be scheduled in the future');
    }
    const endAt = new Date(startAt.getTime() + appointment.service.estimated_duration_minutes * 60_000);
    if (startAt.getHours() < 8 || endAt.getHours() > 17 || endAt.getDate() !== startAt.getDate()) {
      throw new BadRequestException('Appointments must be between 8:00 AM and 5:00 PM');
    }
    const conflict = await this.prisma.appointment.findFirst({
      where: {
        id: { not: appointmentId },
        vehicle_id: appointment.vehicle_id,
        status: { in: BOOKABLE_STATUSES },
        start_at: { lt: endAt },
        end_at: { gt: startAt },
      },
    });
    if (conflict) throw new ConflictException('This vehicle already has an appointment during that time');
    const updated = await this.prisma.appointment.update({
      where: { id: appointmentId },
      data: { start_at: startAt, end_at: endAt },
      include: { customer: { include: { user: { select: { name: true, email: true } } } }, vehicle: true, service: true },
    });
    const customer = await this.prisma.customer.findUnique({ where: { id: appointment.customer_id } });
    await this.audit(actorId, 'appointment_rescheduled', appointmentId);
    if (customer) await this.notifyCustomer(customer.user_id, 'appointment_rescheduled', `Your appointment was moved to ${startAt.toLocaleString()}.`);
    return updated;
  }
}
