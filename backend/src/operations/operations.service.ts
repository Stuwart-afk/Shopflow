import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ClosedDayDto, OperatingHourDto } from './dto/settings.dto.js';

@Injectable()
export class OperationsService {
  constructor(private readonly prisma: PrismaService) {}

  async summary() {
    const [appointments, openJobs, awaitingApproval, inProgress, onHold, ready, completed] = await Promise.all([
      this.prisma.appointment.count(),
      this.prisma.repairJob.count({ where: { status: { notIn: ['delivered', 'cancelled'] } } }),
      this.prisma.repairJob.count({ where: { status: 'awaiting_approval' } }),
      this.prisma.repairJob.count({ where: { status: 'in_progress' } }),
      this.prisma.repairJob.count({ where: { status: 'on_hold' } }),
      this.prisma.repairJob.count({ where: { status: 'ready_for_pickup' } }),
      this.prisma.repairJob.count({ where: { status: 'delivered' } }),
    ]);
    return { appointments, openJobs, awaitingApproval, inProgress, onHold, readyForPickup: ready, completedJobs: completed };
  }

  async history(userId: string) {
    const customer = await this.prisma.customer.findUnique({ where: { user_id: userId } });
    if (!customer) throw new ForbiddenException('Customer profile not found');
    return this.prisma.repairJob.findMany({ where: { vehicle: { customer_id: customer.id }, status: { in: ['delivered', 'cancelled'] } }, include: { vehicle: true, appointment: { include: { service: true } }, estimate: true, notes: { where: { visibility: 'customer' }, orderBy: { created_at: 'asc' } }, status_history: { orderBy: { changed_at: 'asc' } } }, orderBy: { updated_at: 'desc' } });
  }

  auditLogs() {
    return this.prisma.auditLog.findMany({ include: { actor: { select: { id: true, name: true, email: true, role: true } } }, orderBy: { created_at: 'desc' }, take: 200 });
  }

  users() {
    return this.prisma.user.findMany({ select: { id: true, name: true, email: true, role: true, is_active: true, created_at: true }, orderBy: { created_at: 'desc' } });
  }

  operatingHours() { return this.prisma.operatingHour.findMany({ orderBy: { day_of_week: 'asc' } }); }
  saveOperatingHour(dto: OperatingHourDto) { return this.prisma.operatingHour.upsert({ where: { day_of_week: dto.day_of_week }, create: dto, update: dto }); }
  closedDays() { return this.prisma.closedDay.findMany({ orderBy: { date: 'asc' } }); }
  addClosedDay(dto: ClosedDayDto) { return this.prisma.closedDay.upsert({ where: { date: new Date(dto.date) }, create: { date: new Date(dto.date), reason: dto.reason }, update: { reason: dto.reason } }); }
  async removeClosedDay(id: string) { await this.prisma.closedDay.delete({ where: { id } }); return { message: 'Closed day removed' }; }

  updateUser(id: string, data: { role?: string; is_active?: boolean }) { return this.prisma.user.update({ where: { id }, data, select: { id: true, name: true, email: true, role: true, is_active: true } }); }
}
