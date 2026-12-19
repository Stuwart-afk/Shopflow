import { lockSchedule } from '../appointment/scheduling.js';
import { parseTimeMinutes } from '../appointment/appointment.domain.js';
import { bookingState } from '../appointment/workshop-calendar.js';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { ClosedDayDto, OperatingHourDto } from './dto/settings.dto.js';
import { CreateStaffAccountDto, UpdateUserDto } from './dto/admin.dto.js';
import * as bcrypt from 'bcrypt';

@Injectable()
export class OperationsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async summary() {
    const [
      appointments,
      openJobs,
      awaitingApproval,
      inProgress,
      onHold,
      ready,
      completed,
      openHoursCount,
      activeServiceCount,
      submittedEstimates,
      qcAttempts,
    ] = await Promise.all([
      this.prisma.appointment.count(),
      this.prisma.repairJob.count({
        where: { status: { notIn: ['delivered', 'cancelled'] } },
      }),
      this.prisma.repairJob.count({ where: { status: 'awaiting_approval' } }),
      this.prisma.repairJob.count({ where: { status: 'in_progress' } }),
      this.prisma.repairJob.count({ where: { status: 'on_hold' } }),
      this.prisma.repairJob.count({ where: { status: 'ready_for_pickup' } }),
      this.prisma.repairJob.count({ where: { status: 'delivered' } }),
      this.prisma.operatingHour.count({ where: { is_closed: false } }),
      this.prisma.service.count({ where: { is_active: true } }),
      this.prisma.repairEstimate.findMany({
        select: { status: true, total_amount: true },
      }),
      this.prisma.qualityInspectionAttempt.findMany({
        where: { attempt_number: 1, status: 'submitted' },
        select: { outcome: true },
      }),
    ]);

    const approvedEstimates = submittedEstimates.filter(
      (e) => e.status === 'approved',
    );
    const approvalConversionRate = submittedEstimates.length
      ? Math.round((approvedEstimates.length / submittedEstimates.length) * 100)
      : 0;
    const passedFirstQc = qcAttempts.filter((q) => q.outcome === 'passed');
    const qcFirstPassRate = qcAttempts.length
      ? Math.round((passedFirstQc.length / qcAttempts.length) * 100)
      : 0;

    return {
      appointments,
      openJobs,
      awaitingApproval,
      inProgress,
      onHold,
      readyForPickup: ready,
      completedJobs: completed,
      hasOperatingHours: openHoursCount > 0,
      activeServiceCount,
      approvalConversionRate,
      qcFirstPassRate,
    };
  }

  async staffWorkspace() {
    const [appointments, jobs, mechanics, customers] = await Promise.all([
      this.prisma.appointment.findMany({
        include: {
          repair_job: { select: { id: true, status: true, job_number: true } },
          customer: {
            include: { user: { select: { name: true, email: true } } },
          },
          vehicle: true,
          service: true,
          services: { include: { service: true } },
        },
        orderBy: { start_at: 'asc' },
      }),
      this.prisma.repairJob.findMany({
        include: {
          vehicle: true,
          appointment: {
            include: {
              customer: {
                include: { user: { select: { name: true, email: true } } },
              },
              service: true,
              services: { include: { service: true } },
            },
          },
          assigned_mechanic: { select: { id: true, name: true, email: true } },
          parts_used: { orderBy: { created_at: 'asc' } },
          labor_entries: { orderBy: { created_at: 'asc' } },
          notes: {
            select: {
              id: true,
              note: true,
              created_at: true,
              visibility: true,
            },
            orderBy: { created_at: 'asc' },
          },
          delivery: {
            include: {
              advisor: { select: { id: true, name: true, email: true } },
            },
          },
          inspection_report: {
            select: {
              no_issue_note:true,
              id: true,
              status: true,
              submitted_at: true,
              submitter: { select: { name: true } },
              findings: {
                select: {
                  id: true,
                  component: true,
                  description: true,
                  severity: true,
                  result: true,
                  recommendation: true,
                  source: true,
                },
                orderBy: { created_at: 'asc' },
              },
            },
          },
          estimate: {
            include: {
              items: true,
              revisions: {
                include: {
                  items: {
                    include: { decisions: { orderBy: { decided_at: 'asc' } } },
                  },
                },
                orderBy: { revision_number: 'asc' },
              },
            },
          },
          quality_inspections: {
            orderBy: { attempt_number: 'desc' },
            include: {
              checklist_items: { orderBy: { created_at: 'asc' } },
              inspector: { select: { id: true, name: true } },
              submitter: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.user.findMany({
        where: { role: 'mechanic', is_active: true },
        select: { id: true, name: true, email: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.customer.findMany({
        where:{archived_at:null},
        include: {
          user: { select: { id: true, name: true, email: true } },
          vehicles: {where:{archived_at:null}},
        },
        orderBy: { created_at: 'desc' },
      }),
    ]);
    return {
      appointments: appointments.map((a) => bookingState(a)),
      jobs:jobs.map(job=>job.inspection_report?.status==='draft'
        ? {...job,inspection_report:{...job.inspection_report,findings:[],no_issue_note:null}} : job),
      mechanics,
      customers,
    };
  }

  async history(userId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { user_id: userId },
    });
    if (!customer) throw new ForbiddenException('Customer profile not found');
    const [vehicles, appointments, jobs] = await Promise.all([
      this.prisma.vehicle.findMany({
        where: { customer_id: customer.id },
        select: {
          id: true,
          make: true,
          model: true,
          year: true,
          plate_number: true,
        },
        orderBy: { created_at: 'asc' },
      }),
      this.prisma.appointment.findMany({
        where: { customer_id: customer.id },
        select: {
          id: true,
          vehicle_id: true,
          start_at: true,
          end_at: true,
          status: true,
          notes: true,
          cancellation_reason: true,
          vehicle: {
            select: {
              id: true,
              make: true,
              model: true,
              year: true,
              plate_number: true,
            },
          },
          service: { select: { id: true, name: true, description: true } },
        },
        orderBy: { start_at: 'desc' },
      }),
      this.prisma.repairJob.findMany({
        where: { vehicle: { customer_id: customer.id } },
        select: {
          id: true,
          job_number: true,
          vehicle_id: true,
          status: true,
          work_performed: true,
          completed_at: true,
          updated_at: true,
          vehicle: {
            select: {
              id: true,
              make: true,
              model: true,
              year: true,
              plate_number: true,
            },
          },
          appointment: {
            select: {
              id: true,
              start_at: true,
              end_at: true,
              status: true,
              service: { select: { id: true, name: true, description: true } },
            },
          },
          assigned_mechanic: { select: { id: true, name: true, role: true } },
          inspection_report: {
            select: {
              id: true,
              status: true,
              submitted_at: true,
              findings: {
                select: {
                  id: true,
                  component: true,
                  description: true,
                  result: true,
                  severity: true,
                  recommendation: true,
                  source: true,
                },
                orderBy: { created_at: 'asc' },
              },
            },
          },
          estimate: {
            select: {
              revisions: {
                select: {
                  id: true,
                  revision_number: true,
                  status: true,
                  customer_decision_at: true,
                  items: {
                    select: {
                      id: true,
                      description: true,
                      quantity: true,
                      unit_price: true,
                      item_type: true,
                      source_type: true,
                      source_label: true,
                      decision: true,
                      decisions: {
                        select: { decision: true, decided_at: true },
                        orderBy: { decided_at: 'asc' },
                      },
                    },
                  },
                },
                orderBy: { revision_number: 'asc' },
              },
            },
          },
          parts_used: {
            select: {
              id: true,
              part_name: true,
              part_number: true,
              quantity: true,
              estimate_revision_item_id: true,
              created_at: true,
            },
            orderBy: { created_at: 'asc' },
          },
          labor_entries: {
            select: {
              id: true,
              description: true,
              minutes_worked: true,
              estimate_revision_item_id: true,
              created_at: true,
            },
            orderBy: { created_at: 'asc' },
          },
          quality_inspections: {
            select: {
              id: true,
              attempt_number: true,
              status: true,
              outcome: true,
              submitted_at: true,
              estimate_revision_id: true,
              checklist_items: {
                select: { id: true, label: true, result: true },
                orderBy: { created_at: 'asc' },
              },
            },
            orderBy: { attempt_number: 'asc' },
          },
          delivery: {
            select: {
              delivered_at: true,
              recipient_type: true,
              recipient_name: true,
              recipient_relationship: true,
              advisor: { select: { id: true, name: true } },
            },
          },
          notes: {
            where: { visibility: 'customer' },
            select: { id: true, note: true, created_at: true },
            orderBy: { created_at: 'asc' },
          },
        },
        orderBy: { updated_at: 'desc' },
      }),
    ]);

    return {
      vehicles,
      appointments: appointments.map((a) => bookingState(a)),
      repairs: jobs.map((job) => {
        const passedAttempts = job.quality_inspections.filter(
          (attempt) =>
            attempt.status === 'submitted' && attempt.outcome === 'passed',
        );
        const revisions = job.estimate?.revisions ?? [];
        const authorizedRevisionId =
          passedAttempts.at(-1)?.estimate_revision_id ??
          revisions.find((revision) => revision.status === 'approved')?.id ??
          null;
        const authorizedRevision =
          revisions.find((revision) => revision.id === authorizedRevisionId) ??
          revisions.at(-1) ??
          null;
        const items = revisions.flatMap((rev) =>
          (rev.items ?? []).map((item) => ({
            ...item,
            statement_number: rev.revision_number,
          })),
        );
        const recommendations = items.map((item) => ({
          id: item.id,
          statement_number: item.statement_number,
          description: item.description,
          quantity: item.quantity,
          unit_price: item.unit_price,
          item_type: item.item_type,
          source_type: item.source_type,
          source_label: item.source_label,
          decision: item.decisions.at(-1)?.decision ?? item.decision,
        }));
        return {
          id: job.id,
          job_number: job.job_number,
          vehicle_id: job.vehicle_id,
          vehicle: job.vehicle,
          status: job.status,
          assigned_mechanic: job.assigned_mechanic,
          completed_at: job.completed_at,
          updated_at: job.updated_at,
          appointment: job.appointment,
          mechanic: job.assigned_mechanic,
          initial_inspection:
            job.inspection_report?.status === 'submitted'
              ? job.inspection_report
              : null,
          estimate: authorizedRevision
            ? {
                revision_number: authorizedRevision.revision_number,
                revision_id: authorizedRevision.id,
              }
            : null,
          recommendations: {
            approved: recommendations.filter(
              (item) => item.decision === 'approved',
            ),
            rejected: recommendations.filter(
              (item) => item.decision === 'rejected',
            ),
            deferred: recommendations.filter(
              (item) => item.decision === 'deferred',
            ),
          },
          completed_work:
            job.status === 'delivered' ? job.work_performed : null,
          parts_used: job.status === 'delivered' ? job.parts_used : [],
          labor_performed: job.status === 'delivered' ? job.labor_entries : [],
          quality_inspections: job.quality_inspections,
          final_quality_result:
            passedAttempts.at(-1)?.outcome ??
            job.quality_inspections.at(-1)?.outcome ??
            null,
          service_notes: job.notes,
          delivery: job.status === 'delivered' ? job.delivery : null,
        };
      }),
    };
  }

  auditLogs() {
    return this.prisma.auditLog.findMany({
      include: {
        actor: { select: { id: true, name: true, email: true, role: true } },
      },
      orderBy: { created_at: 'desc' },
      take: 200,
    });
  }

  users() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        is_active: true,
        created_at: true,
      },
      orderBy: { created_at: 'desc' },
    });
  }

  operatingHours() {
    return this.prisma.operatingHour.findMany({
      orderBy: { day_of_week: 'asc' },
    });
  }
  async bookingSettings() {
    const [operating_hours, closed_days] = await Promise.all([
      this.operatingHours(),
      this.closedDays(),
    ]);
    return { operating_hours, closed_days };
  }
  async saveOperatingHour(dto: OperatingHourDto) {
    const open = parseTimeMinutes(dto.open_time);
    const close = parseTimeMinutes(dto.close_time);
    if (open === null || close === null || (!dto.is_closed && open >= close))
      throw new BadRequestException(
        'Choose valid workshop hours with closing after opening.',
      );
    const saved = await this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx);
      return tx.operatingHour.upsert({
        where: { day_of_week: dto.day_of_week },
        create: dto,
        update: dto,
      });
    });
    this.realtime?.emit('appointments', 'booking_settings_updated', saved.id);
    return saved;
  }
  closedDays() {
    return this.prisma.closedDay.findMany({ orderBy: { date: 'asc' } });
  }
  async addClosedDay(dto: ClosedDayDto) {
    const saved = await this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx);
      return tx.closedDay.upsert({
        where: { date: new Date(dto.date) },
        create: { date: new Date(dto.date), reason: dto.reason },
        update: { reason: dto.reason },
      });
    });
    this.realtime?.emit('appointments', 'booking_settings_updated', saved.id);
    return saved;
  }
  async removeClosedDay(id: string) {
    await this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx);
      await tx.closedDay.delete({ where: { id } });
    });
    this.realtime?.emit('appointments', 'booking_settings_updated', id);
    return { message: 'Closed day removed' };
  }

  async createStaffAccount(dto: CreateStaffAccountDto, actorId: string) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing) throw new ConflictException('Email already registered');
    const password_hash = await bcrypt.hash(dto.password, 10);
    const created = await this.prisma.user.create({
      data: { name: dto.name, email: dto.email, password_hash, role: dto.role },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        is_active: true,
        created_at: true,
      },
    });
    await this.prisma.auditLog.create({
      data: {
        actor_id: actorId,
        action: 'user_created',
        entity_type: 'user',
        entity_id: created.id,
        details: `${created.email} (${created.role})`,
      },
    });
    this.realtime?.emit('users', 'user_created', created.id);
    return created;
  }

  async updateUser(id: string, actorId: string, data: UpdateUserDto) {
    if (id === actorId && data.is_active === false)
      throw new BadRequestException(
        'You cannot deactivate your own administrator account',
      );

    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, is_active: true },
    });
    if (!target) throw new BadRequestException('User not found');

    const removesActiveAdmin =
      target.role === 'admin' &&
      target.is_active &&
      (data.is_active === false ||
        (data.role !== undefined && data.role !== 'admin'));

    if (removesActiveAdmin) {
      const activeAdminCount = await this.prisma.user.count({
        where: { role: 'admin', is_active: true },
      });
      if (activeAdminCount <= 1) {
        throw new BadRequestException(
          'At least one active administrator must remain',
        );
      }
    }

    if (
      target.is_active &&
      data.is_active === false &&
      (target.role === 'mechanic' || target.role === 'vehicle_inspector')
    ) {
      const activeAssignedCount = await this.prisma.repairJob.count({
        where: {
          ...(target.role === 'mechanic'
            ? { assigned_mechanic_id: id }
            : { assigned_inspector_id: id }),
          status: { notIn: ['delivered', 'cancelled'] },
        },
      });
      if (activeAssignedCount > 0) {
        const label =
          target.role === 'mechanic' ? 'mechanic' : 'vehicle inspector';
        throw new BadRequestException(
          `This ${label} still has ${activeAssignedCount} active repair job(s). Reassign them before deactivating.`,
        );
      }
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        is_active: true,
      },
    });
    await this.prisma.auditLog.create({
      data: {
        actor_id: actorId,
        action: 'user_access_updated',
        entity_type: 'user',
        entity_id: id,
        details: JSON.stringify(data),
      },
    });
    this.realtime?.emit('users', 'user_access_updated', id);
    return updated;
  }
}