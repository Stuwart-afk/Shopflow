import { analytics, archiveCounts, range } from './analytics.js';
import { changeCalendar, currentCalendar } from './calendar.js';

import type { Prisma } from '@prisma/client';
import { proposals, overrides } from '../appointment/scheduling.js';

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
import { UpdateUserDto } from './dto/admin.dto.js';
import { authorize, details, checkEmail } from './staff.service.js';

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

  async staffWorkspace(view?: string, jobNumber?: string) {
    if (view === 'lookup') {
      const jobs =
        typeof jobNumber === 'string' && jobNumber.length
          ? await this.prisma.repairJob.findMany({
              where: { job_number: jobNumber },
              select: { id: true, job_number: true, status: true },
              take: 1,
            })
          : [];
      return { jobs, appointments: [], mechanics: [], customers: [] };
    }
    // Keep the original response for clients without a view.
    const scoped = [
      'dashboard',
      'jobs',
      'quality',
      'estimates',
      'mechanics',
      'inspectors',
      'roster',
    ].includes(view ?? '');
    const overview = view === 'dashboard';
    const summary = overview || view === 'jobs' || view === 'estimates';
    const roster = view === 'roster';
    const quality = view === 'quality';
    if (roster) {
      const [jobs, mechanics] = await Promise.all([
        this.prisma.repairJob.findMany({
          where: { status: { in: ['scheduled', 'in_progress', 'on_hold'] } },
          select: {
            id: true,
            appointment_id: true,
            status: true,
            assigned_mechanic_id: true,
          },
        }),
        this.prisma.user.findMany({
          where: { role: 'mechanic', is_active: true },
          select: { id: true, name: true, email: true },
          orderBy: { name: 'asc' },
        }),
      ]);
      return { jobs, mechanics, customers: [], appointments: [] };
    }
    const [appointments, jobs, mechanics, customers] = await Promise.all([
      scoped && !overview
        ? []
        : this.prisma.appointment.findMany({
            where: overview
              ? { status: { in: ['requested', 'confirmed'] } }
              : undefined,
            include: {
              repair_job: {
                select: { id: true, status: true, job_number: true },
              },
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
        where: overview
          ? { status: { notIn: ['delivered', 'cancelled'] } }
          : quality
            ? {
                OR: [
                  {
                    status: {
                      in: [
                        'completed_for_quality_check',
                        'quality_check',
                        'ready_for_pickup',
                        'delivered',
                      ],
                    },
                  },
                  {
                    status: 'in_progress',
                    quality_inspections: { some: { outcome: 'failed' } },
                  },
                ],
              }
            : undefined,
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
          additional_findings: summary
            ? {
                select: {
                  id: true,
                  created_at: true,
                  status: true,
                  blocking: true,
                  revision_id: true,
                },
              }
            : false,
          assigned_inspector: scoped
            ? { select: { id: true, name: true } }
            : false,
          assigned_mechanic: { select: { id: true, name: true, email: true } },
          parts_used: scoped ? false : { orderBy: { created_at: 'asc' } },
          labor_entries: scoped ? false : { orderBy: { created_at: 'asc' } },
          notes:
            scoped && !quality && view !== 'jobs'
              ? false
              : {
                  select: {
                    id: true,
                    note: true,
                    created_at: true,
                    visibility: true,
                  },
                  orderBy: { created_at: 'asc' },
                },
          delivery:
            scoped && !quality && view !== 'jobs'
              ? false
              : {
                  include: {
                    advisor: { select: { id: true, name: true, email: true } },
                  },
                },
          inspection_report: {
            select: {
              no_issue_note: true,
              id: true,
              status: true,
              submitted_at: true,
              submitter: { select: { name: true } },
              findings:
                overview || view === 'mechanics'
                  ? false
                  : {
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
          estimate:
            view === 'inspectors'
              ? false
              : overview
                ? {
                    select: {
                      status: true,
                      revisions: {
                        select: { items: { select: { decision: true } } },
                      },
                    },
                  }
                : {
                    include: {
                      items: true,
                      revisions: {
                        include: {
                          items: scoped
                            ? true
                            : {
                                include: {
                                  decisions: { orderBy: { decided_at: 'asc' } },
                                },
                              },
                        },
                        orderBy: { revision_number: 'asc' },
                      },
                    },
                  },
          quality_inspections: {
            take: scoped ? 1 : undefined,
            orderBy: { attempt_number: 'desc' },
            include: {
              checklist_items:
                scoped && !quality ? false : { orderBy: { created_at: 'asc' } },
              inspector: { select: { id: true, name: true } },
              submitter: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { created_at: 'desc' },
      }),
      scoped && !['mechanics', 'jobs'].includes(view ?? '')
        ? []
        : this.prisma.user.findMany({
            where: { role: 'mechanic', is_active: true },
            select: { id: true, name: true, email: true },
            orderBy: { name: 'asc' },
          }),
      scoped
        ? []
        : this.prisma.customer.findMany({
            where: { archived_at: null },
            include: {
              user: { select: { id: true, name: true, email: true } },
              vehicles: { where: { archived_at: null } },
            },
            orderBy: { created_at: 'desc' },
          }),
    ]);
    const ids = summary
      ? jobs
          .filter((j) =>
            ['scheduled', 'in_progress', 'on_hold'].includes(j.status),
          )
          .map((j) => j.id)
      : [];
    const [requests, published] = await Promise.all([
      proposals(this.prisma, ids),
      overrides(this.prisma, ids),
    ]);
    return {
      appointments: appointments.map((a) => bookingState(a)),
      jobs: jobs
        .map((job) => ({
          ...job,
          ...(summary
            ? {
                completion_proposal:
                  job.eta_review === 'required' &&
                  requests.get(job.id)?.state !== 'clarification'
                    ? null
                    : (requests.get(job.id) ?? null),
                estimated_completion_at: published.get(job.id)?.at ?? null,
              }
            : {}),
        }))
        .map((job) =>
          job.inspection_report?.status === 'draft'
            ? {
                ...job,
                inspection_report: {
                  ...job.inspection_report,
                  findings: [],
                  no_issue_note: null,
                },
              }
            : job,
        ),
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

  analytics(q: Record<string, string>) {
    return analytics(this.prisma, q);
  }
  requests() {
    return archiveCounts(this.prisma);
  }
  async auditLogs(q: Record<string, string>) {
    const like = (v: string) => ({ contains: v, mode: 'insensitive' as const });
    const where: Prisma.AuditLogWhereInput = {
      created_at: range(q),
      action: q.action ? like(q.action) : undefined,
      entity_type: q.entity ? like(q.entity) : undefined,
      actor: q.actor
        ? {
            OR: [
              { name: like(q.actor) },
              { email: like(q.actor) },
              { id: q.actor },
            ],
          }
        : undefined,
      OR: q.search
        ? ['entity_id', 'details', 'action', 'entity_type'].map((k) => ({
            [k]: like(q.search),
          }))
        : undefined,
    };
    const page = Math.max(
        1,
        Math.min(1000000, Math.floor(Number(q.page) || 1)),
      ),
      size = 25;
    const [total, rows] = await this.prisma.$transaction(
      [
        this.prisma.auditLog.count({ where }),
        this.prisma.auditLog.findMany({
          where,
          include: {
            actor: {
              select: { id: true, name: true, email: true, role: true },
            },
          },
          orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
          ...(q.export === 'csv'
            ? {}
            : { skip: (page - 1) * size, take: size }),
        }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return { page, size, total, rows };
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
  closedDays() {
    return this.prisma.closedDay.findMany({ orderBy: { date: 'asc' } });
  }
  calendar() {
    return this.prisma.$transaction((tx) => currentCalendar(tx), {
      isolationLevel: 'RepeatableRead',
    });
  }
  async publish(actor: string, input: Parameters<typeof changeCalendar>[2]) {
    const result = await this.prisma.$transaction(
      (tx) => changeCalendar(tx, actor, input),
      { timeout: 20000 },
    );
    if (!('preview' in input && input.preview))
      this.realtime?.emit(
        'appointments',
        'booking_settings_updated',
        'workshop',
      );
    return result;
  }
  async updateUser(id: string, actorId: string, data: UpdateUserDto) {
    if (id === actorId && data.is_active === false)
      throw new BadRequestException(
        'You cannot deactivate your own administrator account',
      );

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('shopflow:accounts'))`;
      const target = await tx.user.findUnique({
        where: { id },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          is_active: true,
          staff_profile: { select: { invitation: true } },
        },
      });
      if (!target) throw new BadRequestException('User not found');

      if (
        data.role &&
        (target.role === 'customer') !== (data.role === 'customer')
      )
        throw new BadRequestException(
          'Customer and staff accounts must remain separate.',
        );
      if (id === actorId && data.role && data.role !== 'admin')
        throw new BadRequestException(
          'Another administrator must change your role.',
        );
      const staff = target.staff_profile;
      const pending = staff && staff.invitation !== 'accepted';
      if (data.profile && !staff)
        throw new BadRequestException(
          'Use the customer directory to edit customer information.',
        );
      if (pending && data.is_active !== undefined)
        throw new ConflictException(
          'Account activation requires an invitation.',
        );
      const emailChanged = data.profile && target.email !== data.profile.email;
      const grant =
        (data.role === 'admin' && target.role !== 'admin') ||
        (target.role === 'admin' &&
          ((!target.is_active && data.is_active) || emailChanged));
      await authorize(tx, actorId, Boolean(grant || emailChanged), data);
      if (emailChanged) await checkEmail(tx, data.profile!.email, id);
      const invalidate =
        pending && (emailChanged || (data.role && data.role !== target.role));
      const removesActiveAdmin =
        target.role === 'admin' &&
        target.is_active &&
        (data.is_active === false ||
          (data.role !== undefined && data.role !== 'admin'));

      if (removesActiveAdmin) {
        const activeAdminCount = await tx.user.count({
          where: { role: 'admin', is_active: true },
        });
        if (activeAdminCount <= 1) {
          throw new BadRequestException(
            'At least one active administrator must remain',
          );
        }
      }

      if (
        (data.is_active === false ||
          (data.role && data.role !== target.role)) &&
        (target.role === 'mechanic' || target.role === 'vehicle_inspector')
      ) {
        const activeAssignedCount = await tx.repairJob.count({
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
            `This ${label} still has ${activeAssignedCount} active repair job(s). Reassign them before changing access.`,
          );
        }
      }

      if (
        target.role === 'service_advisor' &&
        (data.is_active === false ||
          (data.role && data.role !== target.role)) &&
        (await tx.chatClaim.count({
          where: {
            advisor_id: id,
            expires_at: { gt: new Date() },
            job: { status: { notIn: ['delivered', 'cancelled'] } },
          },
        }))
      )
        throw new BadRequestException(
          'Release active chat conversations before changing this advisor’s access.',
        );
      const info = data.profile ? await details(data.profile) : null;
      if (emailChanged)
        await tx.passwordResetToken.deleteMany({ where: { user_id: id } });
      if (info || invalidate)
        await tx.staffProfile.update({
          where: { user_id: id },
          data: {
            ...info?.fields,
            ...(invalidate
              ? { code_hash: null, expires_at: null, invitation: 'cancelled' }
              : {}),
          },
        });
      const updated = await tx.user.update({
        where: { id },
        data: {
          role: data.role ?? undefined,
          is_active: data.is_active ?? undefined,
          name: info?.name,
          email: info?.email,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          is_active: true,
        },
      });
      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          action: 'user_access_updated',
          entity_type: 'user',
          entity_id: id,
          details: JSON.stringify({
            before: target,
            after: {
              name: updated.name,
              email: updated.email,
              role: updated.role,
              is_active: updated.is_active,
            },
            invitation_cancelled: Boolean(invalidate),
          }),
        },
      });
      return updated;
    });
    this.realtime?.emit('users', 'user_access_updated', id);
    return result;
  }
}
