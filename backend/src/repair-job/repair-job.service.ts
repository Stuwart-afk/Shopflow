import {
  report,
  review,
  evidence,
  lockJob,
  settle,
  unresolved,
  findingList,
  ReportFindingDto,
  ReviewFindingDto,
} from './findings.js';
import { randomUUID } from 'node:crypto';
import {
  adjustmentAction,
  proposals,
  calendarFrom,
  lockSchedule,
  withEstimates,
} from '../appointment/scheduling.js';

import {
  getWorkshopDayBounds,
  DEFAULT_WORKSHOP_TIMEZONE,
} from '../appointment/appointment.domain.js';
import { buildDeliveryReceiptEmail } from './delivery-receipt.js';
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
import {
  AddQualityInspectionCheckDto,
  AssignInspectorDto,
  AssignRepairJobDto,
  CreateJobNoteDto,
  CompleteDeliveryDto,
  CreateRepairJobDto,
  UpdateQualityInspectionDto,
  SaveInspectionReportDto,
  UpdateRepairDocumentationDto,
  UpdateRepairStatusDto,
} from './dto/repair-job.dto.js';
import {
  CreateEstimateDto,
  DecideEstimateItemDto,
  DecideEstimateDto,
  SubmitEstimateDecisionsDto,
  ESTIMATE_SOURCE_TYPES,
} from './dto/estimate.dto.js';
import {
  MECHANIC_PROPOSAL_PREFIX,
  REPAIR_JOB_TRANSITIONS,
  assertCanReturnFromQualityCheck,
  assertInspectionSubmittedForEstimate,
  summarizeAllEstimateStatements,
} from './repair-job.domain.js';

export const transitions: Record<string, string[]> = REPAIR_JOB_TRANSITIONS;
const fullJobInclude = {
  vehicle: true,
  appointment: {
    include: { service: true, services: { include: { service: true } } },
  },
  assigned_mechanic: { select: { id: true, name: true, email: true } },
  assigned_inspector: {
    select: { id: true, name: true, email: true, role: true },
  },
  estimate: {
    include: {
      items: true,
      revisions: {
        include: {
          items: {
            include: { decisions: { orderBy: { decided_at: 'asc' as const } } },
          },
        },
        orderBy: { revision_number: 'asc' as const },
      },
    },
  },
  parts_used: { orderBy: { created_at: 'asc' as const } },
  labor_entries: { orderBy: { created_at: 'asc' as const } },
  notes: {
    where: { visibility: 'customer' },
    include: { author: { select: { id: true, name: true, role: true } } },
    orderBy: { created_at: 'asc' as const },
  },
  status_history: { orderBy: { changed_at: 'asc' as const } },
  inspection_report: {
    include: { findings: { orderBy: { created_at: 'asc' as const } } },
  },
  delivery: { select: { delivered_at: true } },
};
const inspectionReportInclude = {
  findings: { orderBy: [{ created_at: 'asc' as const },{id:'asc' as const}],include:{photos:{select:{uri:true},orderBy:{position:'asc' as const}}} },
  submitter: { select: { id: true, name: true, email: true } },
};

const qualityInspectionInclude = {
  checklist_items: { orderBy: [{ created_at: 'asc' as const },{id:'asc' as const}],include:{_count:{select:{photos:true}}} },
  inspector: { select: { id: true, name: true, email: true } },
  submitter: { select: { id: true, name: true, email: true } },
};

const qcDetail = {
  ...qualityInspectionInclude,
  checklist_items:{orderBy:qualityInspectionInclude.checklist_items.orderBy,include:{photos:{select:{uri:true},orderBy:{position:'asc' as const}}}}
};
const mechanicJobInclude = {
  ...fullJobInclude,
  estimate: {
    include: {
      revisions: {
        orderBy: { revision_number: 'asc' as const },
        include: { items: true },
      },
    },
  },
  quality_inspections: {
    where: { status: 'submitted' },
    orderBy: { attempt_number: 'desc' as const },
    include: qualityInspectionInclude,
  },
};

@Injectable()
export class RepairJobService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly notifications?: NotificationService,
  ) {}

  private async audit(
    actorId: string,
    action: string,
    entityType: string,
    entityId: string,
    details?: string,
  ) {
    await this.prisma.auditLog.create({
      data: {
        actor_id: actorId,
        action,
        entity_type: entityType,
        entity_id: entityId,
        details,
      },
    });
    this.realtime?.emit('repair_jobs', action, entityId);
  }

  private async notify(userId: string, type: string, message: string) {
    if (this.notifications) {
      const emailSubject =
        type === 'estimate_sent' || message.toLowerCase().includes('estimate')
          ? 'ShopFlow Estimate Ready for Review'
          : message.toLowerCase().includes('ready for pickup')
            ? 'ShopFlow: Your Vehicle Is Ready for Pickup'
            : undefined;
      await this.notifications.notifyUser(userId, type, message, {
        emailSubject,
        pushTitle: emailSubject ?? 'ShopFlow Workshop Update',
      });
      return;
    }
    await this.prisma.notification.create({
      data: { user_id: userId, type, message },
    });
  }

  async create(actorId: string, dto: CreateRepairJobDto) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: dto.appointment_id },
      include: { repair_job: true },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    if (appointment.status !== 'confirmed')
      throw new BadRequestException(
        'Only confirmed appointments can become repair jobs',
      );
    if (appointment.repair_job)
      throw new BadRequestException(
        'A repair job already exists for this appointment',
      );
    if (dto.assigned_mechanic_id)
      throw new BadRequestException(
        'Assign the mechanic after customer approval.',
      );
    const job = await this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx);
      const fresh = await tx.appointment.findUnique({
        where: { id: appointment.id },
        include: {
          repair_job: true,
          vehicle: { select: { odometer: true, archived_at: true } },
          customer: { select: { archived_at: true } },
        },
      });
      if (
        !fresh ||
        fresh.status !== 'confirmed' ||
        fresh.repair_job ||
        +fresh.updated_at !== +appointment.updated_at
      )
        throw new ConflictException(
          'Appointment changed. Refresh before creating a repair job.',
        );
      if (fresh.vehicle?.archived_at || fresh.customer?.archived_at)
        throw new ConflictException(
          'Restore this record before creating work.',
        );
      if (dto.odometer_reading != null) {
        const previous = await tx.repairJob.findFirst({
          where: {
            vehicle_id: fresh.vehicle_id,
            odometer_reading: { not: null },
            status: { not: 'cancelled' },
          },
          orderBy: { created_at: 'desc' },
          select: { odometer_reading: true },
        });
        const baseline = previous?.odometer_reading ?? fresh.vehicle?.odometer;
        if (
          baseline != null &&
          dto.odometer_reading < baseline &&
          !dto.odometer_reason?.trim()
        )
          throw new BadRequestException(
            'Reading is below the previous ' +
              baseline +
              ' km. Check the value or document the reason.',
          );
      }
      if (
        await tx.repairJob.findFirst({
          where: {
            vehicle_id: fresh.vehicle_id,
            status: { notIn: ['delivered', 'cancelled'] },
          },
          select: { id: true },
        })
      )
        throw new ConflictException(
          'Finish the existing repair for this vehicle before opening another.',
        );
      const year = new Date().getFullYear();
      const last = await tx.repairJob.findFirst({
        where: { job_number: { startsWith: 'SF-' + year + '-' } },
        orderBy: { created_at: 'desc' },
        select: { job_number: true },
      });
      let count = Number(last?.job_number.split('-').at(-1)) || 0;
      while (
        await tx.repairJob.findUnique({
          where: {
            job_number: 'SF-' + year + '-' + String(count + 1).padStart(4, '0'),
          },
          select: { id: true },
        })
      )
        count++;
      const created = await tx.repairJob.create({
        data: {
          job_number: `SF-${year}-${String(count + 1).padStart(4, '0')}`,
          appointment_id: appointment.id,
          vehicle_id: appointment.vehicle_id,
          complaint: dto.complaint.trim(),
          odometer_reading: dto.odometer_reading,
          status_history: {
            create: { new_status: 'received', changed_by: actorId },
          },
        },
        include: fullJobInclude,
      });
      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          action: 'repair_job_created',
          entity_type: 'repair_job',
          entity_id: created.id,
          details: dto.odometer_reason?.trim()
            ? JSON.stringify({
                job: created.job_number,
                km: dto.odometer_reading,
                reason: dto.odometer_reason.trim(),
              })
            : created.job_number,
        },
      });
      return created;
    });
    this.realtime?.emit('repair_jobs', 'repair_job_created', job.id);
    this.realtime?.emit(
      'appointments',
      'repair_job_created',
      job.appointment_id,
    );
    return job;
  }

  async reviewTime(
    actorId: string,
    id: string,
    input:
      | { kind: 'propose'; at: string; note?: string }
      | {
          kind: 'review';
          proposalId: string;
          decision: string;
          feedback?: string;
        },
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx);
      await lockJob(tx, id);
      const job = await tx.repairJob.findUnique({
        where: { id },
        include: { appointment: { include: { customer: true } } },
      });
      if (
        !job ||
        !job.assigned_mechanic_id ||
        !['scheduled', 'in_progress', 'on_hold'].includes(job.status)
      )
        throw new BadRequestException(
          'Only assigned repairs awaiting work, active or on hold can have an estimate reviewed.',
        );
      const mechanicId = job.assigned_mechanic_id;
      const current = (await proposals(tx, [id])).get(id);
      const clean = (value?: string) => {
        if (value === undefined) return '';
        if (typeof value !== 'string' || value.trim().length > 500)
          throw new BadRequestException('Use a note of up to 500 characters.');
        return value.trim();
      };
      let state: 'pending' | 'confirmed' | 'clarification',
        at: string,
        note: string,
        feedback = '';
      if (input.kind === 'propose') {
        if (actorId !== mechanicId)
          throw new ForbiddenException(
            'Only the assigned mechanic can propose a completion time.',
          );
        state = 'pending';
        at = input.at;
        note = clean(input.note);
      } else {
        if (
          !current ||
          job.eta_review === 'required' ||
          current.id !== input.proposalId ||
          current.state !== 'pending' ||
          current.mechanicId !== mechanicId
        )
          throw new ConflictException(
            'This proposal changed. Refresh and review the latest time.',
          );
        if (!['confirm', 'clarify'].includes(input.decision))
          throw new BadRequestException('Confirm or request clarification.');
        state = input.decision === 'confirm' ? 'confirmed' : 'clarification';
        at = current.at;
        note = current.note;
        feedback = clean(input.feedback);
        if (state === 'clarification' && !feedback)
          throw new BadRequestException(
            'Tell the mechanic what needs clarification.',
          );
      }
      const date = new Date(at);
      if (state !== 'clarification') {
        if (
          typeof at !== 'string' ||
          !/(Z|[+-]\d\d:\d\d)$/.test(at) ||
          !Number.isFinite(+date) ||
          +date <= Date.now() ||
          date <= (job.work_started_at ?? job.appointment.start_at)
        )
          throw new BadRequestException(
            'Choose a future time after the repair start, including a time zone.',
          );
        const shift = (await calendarFrom(tx)).shift(
          getWorkshopDayBounds(date).dayStart,
        );
        if (shift.reason || date < shift.start_at || date > shift.end_at)
          throw new BadRequestException(
            'Choose a completion during workshop hours.',
          );
      }
      const action =
        state === 'pending'
          ? 'completion_proposed'
          : state === 'confirmed'
            ? 'completion_confirmed'
            : 'completion_clarification';
      const details = {
        at: date.toISOString(),
        mechanicId,
        note,
        state,
        feedback,
        previousId: current?.id,
      };
      const event = {
        actor_id: actorId,
        entity_id: id,
        entity_type: 'repair_job',
        created_at: new Date(),
      };
      const saved = await tx.auditLog.create({
        data: { ...event, action, details: JSON.stringify(details) },
      });
      const time = date.toLocaleString('en-PH', {
        timeZone: DEFAULT_WORKSHOP_TIMEZONE,
        timeZoneName: 'short',
      });
      const label = job.job_number;
      if (state === 'confirmed') {
        const last = await tx.auditLog.findFirst({
          where: {
            entity_type: 'repair_job',
            entity_id: id,
            action: adjustmentAction,
          },
          orderBy: { created_at: 'desc' },
        });
        await tx.repairJob.update({
          where: { id },
          data: {
            eta_review: 'none',
            eta_minutes: 0,
            previous_eta: last?.details ? new Date(last.details) : null,
          },
        });
      } else if (job.eta_review !== 'none') {
        await tx.repairJob.update({
          where: { id },
          data: { eta_review: state === 'pending' ? 'pending' : 'required' },
        });
      }
      if (state === 'confirmed') {
        await tx.auditLog.create({
          data: { ...event, action: adjustmentAction, details: details.at },
        });
        await tx.notification.create({
          data: {
            user_id: job.appointment.customer.user_id,
            type: action,
            message:
              label + ' estimated completion: ' + time + '. Timing may change.',
          },
        });
      }
      if (state === 'pending') {
        const advisors = await tx.user.findMany({
          where: {
            is_active: true,
            role: { in: ['admin', 'service_advisor'] },
          },
          select: { id: true },
        });
        await tx.notification.createMany({
          data: advisors.map((a) => ({
            user_id: a.id,
            type: action,
            message:
              label + ' needs your review. Proposed completion: ' + time + '.',
          })),
        });
      } else
        await tx.notification.create({
          data: {
            user_id: mechanicId,
            type: action,
            message:
              label +
              (state === 'confirmed'
                ? ' completion confirmed for ' + time
                : ' needs a revised time. ' + feedback),
          },
        });
      return { id: saved.id, ...details, action };
    });
    this.realtime?.emit('repair_jobs', result.action, id);
    if (result.state === 'confirmed')
      this.realtime?.emit('appointments', adjustmentAction, id);
    return result;
  }

  async reportFinding(
    actor: string,
    id: string,
    dto: ReportFindingDto,
    files: Buffer[],
  ) {
    const photos = [] as Uint8Array<ArrayBuffer>[];
    for (const file of files)
      photos.push((await evidence(file, dto.severity))!);
    const finding = await this.prisma.$transaction((tx) =>
      report(tx, id, actor, dto, photos),
    );
    this.realtime?.emit('repair_jobs', 'repair_job_updated', id);
    return finding;
  }

  async reviewFinding(
    actor: string,
    id: string,
    fid: string,
    dto: ReviewFindingDto,
    role: string,
  ) {
    const result = await this.prisma.$transaction((tx) =>
      review(tx, id, fid, actor, dto, role),
    );
    this.realtime?.emit('repair_jobs', 'repair_job_updated', id);
    return result;
  }

  async findingPhoto(
    actor: string,
    role: string,
    id: string,
    fid: string,
    index: number,
  ) {
    const row = await this.prisma.additionalFinding.findFirst({
      where: {
        id: fid,
        repair_job_id: id,
        ...(role === 'customer'
          ? {
              revision_id: { not: null },
              job: { vehicle: { customer: { user_id: actor } } },
            }
          : role === 'mechanic'
            ? { job: { assigned_mechanic_id: actor } }
            : role === 'vehicle_inspector'
              ? { job: { assigned_inspector_id: actor } }
              : {}),
      },
      select: {
        photo: index === 0,
        photo2: index === 1,
        photo3: index === 2,
        id: true,
      },
    });
    const image = row?.photo ?? row?.photo2 ?? row?.photo3;
    if (!image) throw new NotFoundException('Photo unavailable');
    return {
      uri: 'data:image/jpeg;base64,' + Buffer.from(image).toString('base64'),
    };
  }

  async listForCustomer(userId: string, jobId?: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { user_id: userId },
    });
    if (!customer) throw new ForbiddenException('Customer profile not found');
    const jobs = await this.prisma.repairJob.findMany({
      where: {
        ...(jobId ? { id: jobId } : {}),
        vehicle: { customer_id: customer.id },
      },
      include: {
        ...fullJobInclude,
        additional_findings: {
          where: { revision_id: { not: null } },
          select: {
            id: true,
            revision_id: true,
            title: true,
            description: true,
            recommendation: true,
            severity: true,
            has_photo: true,
            number: true,
            photo_count: true,
            minutes: true,
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });
    return withEstimates(this.prisma, jobs, true);
  }

  async getForCustomer(userId: string, id: string) {
    const jobs = await this.listForCustomer(userId, id);
    const job = jobs.find((item) => item.id === id);
    if (!job) throw new NotFoundException('Repair job not found');
    return job;
  }

  async listAssigned(mechanicId: string) {
    const jobs = await this.prisma.repairJob.findMany({
      where: { assigned_mechanic_id: mechanicId },
      include: {
        ...mechanicJobInclude,
        additional_findings: findingList,
        notes: {
          include: { author: { select: { id: true, name: true, role: true } } },
          orderBy: { created_at: 'asc' },
        },
      },
      orderBy: { created_at: 'desc' },
    });
    return (await withEstimates(this.prisma, jobs)).map((job) => {
      const revisions = job.estimate?.revisions ?? [];
      const allItems = revisions.flatMap((rev) => rev.items ?? []);
      return {
        ...job,
        estimate: job.estimate
          ? {
              ...job.estimate,
              items: allItems,
              revisions,
            }
          : null,
        inspection_report:
          job.inspection_report?.status === 'submitted'
            ? job.inspection_report
            : null,
      };
    });
  }

  async listInspectorAssigned(inspectorId: string) {
    return this.prisma.repairJob.findMany({
      where: { assigned_inspector_id: inspectorId },
      include: {
        additional_findings: findingList,
        ...fullJobInclude,
        notes: {
          include: { author: { select: { id: true, name: true, role: true } } },
          orderBy: { created_at: 'asc' as const },
        },
        quality_inspections: {
          orderBy: { attempt_number: 'desc' },
          include: qualityInspectionInclude,
        },
      },
      orderBy: { created_at: 'desc' },
    });
  }

  async getVehicleHistoryForStaff(params: { vehicleId?: string; q?: string }) {
    const vehicleId = params.vehicleId?.trim();
    const q = params.q?.trim();
    if (!vehicleId && !q) {
      return { vehicles: [] };
    }

    const vehicles = await this.prisma.vehicle.findMany({
      where: vehicleId
        ? { id: vehicleId }
        : {
            OR: [
              { plate_number: { contains: q, mode: 'insensitive' } },
              { make: { contains: q, mode: 'insensitive' } },
              { model: { contains: q, mode: 'insensitive' } },
              {
                repair_jobs: {
                  some: { job_number: { contains: q, mode: 'insensitive' } },
                },
              },
            ],
          },
      take: 10,
      include: {
        customer: {
          include: { user: { select: { name: true, email: true } } },
        },
        repair_jobs: {
          orderBy: { created_at: 'desc' },
          take: 25,
          include: {
            assigned_mechanic: { select: { id: true, name: true } },
            inspection_report: {
              include: { findings: { orderBy: { created_at: 'asc' } } },
            },
            parts_used: { orderBy: { created_at: 'asc' } },
            labor_entries: { orderBy: { created_at: 'asc' } },
            quality_inspections: {
              orderBy: { attempt_number: 'desc' },
              include: qualityInspectionInclude,
            },
          },
        },
      },
    });

    return {
      vehicles: vehicles.map((v) => ({
        id: v.id,
        make: v.make,
        model: v.model,
        year: v.year,
        plate_number: v.plate_number,
        customer_name: v.customer?.user?.name || 'Customer',
        jobs: v.repair_jobs.map((job) =>
          job.inspection_report?.status === 'draft'
            ? { ...job, inspection_report: null }
            : job,
        ),
      })),
    };
  }

  async listForStaff(actor?: string, customer?: string, reviewJob?: string) {
    const jobs = await this.prisma.repairJob.findMany({
      where: { ...(customer ? {appointment:{customer_id:customer}} : {}), ...(reviewJob ? {id:reviewJob} : {}) },
      include: {
        delivery: reviewJob ? {include:{advisor:{select:{id:true,name:true,email:true}}}} : false,
        additional_findings: findingList,
        inspection_report: { include: { findings: true } },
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
        assigned_inspector: {
          select: { id: true, name: true, email: true, role: true },
        },
        estimate: {
          include: {
            items: true,
            revisions: {
              include: { items: true },
              orderBy: { revision_number: 'asc' },
            },
          },
        },
        parts_used: { orderBy: { created_at: 'asc' } },
        labor_entries: { orderBy: { created_at: 'asc' } },
        notes: {
          include: { author: { select: { id: true, name: true, role: true } } },
          orderBy: { created_at: 'asc' },
        },
        status_history: { orderBy: { changed_at: 'asc' } },
        quality_inspections: {
          orderBy: { attempt_number: 'desc' },
          include: qualityInspectionInclude,
        },
      },
      orderBy: { created_at: 'desc' },
    });
    const reviews =
      reviewJob && jobs.some((j) => j.id === reviewJob)
        ? await this.prisma.auditLog.findMany({
            where: {
              entity_type: 'repair_job',
              entity_id: reviewJob,
              action: {
                in: [
                  'completion_confirmed',
                  'completion_clarification',
                  'finding_review',
                  'finding_takeover',
                  'finding_clear',
                  'finding_dismiss',
                  'finding_verify',
                  'finding_return',
                ],
              },
            },
            select: {
              id: true,
              action: true,
              created_at: true,
              details: true,
              actor: { select: { name: true } },
            },
            orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
          })
        : [];
    return withEstimates(
      this.prisma,
      jobs.map((job) => ({
        ...job,
        inspection_report:
          job.inspection_report?.status === 'draft'
            ? { ...job.inspection_report, findings: [], no_issue_note: null }
            : job.inspection_report,
        ...(job.id === reviewJob
          ? {
              review_history: reviews.map(({ details, ...event }) => {
                let info: Record<string, string> = {};
                try {
                  info = JSON.parse(details || '{}') ?? {};
                } catch {
                  /* Legacy audit text */
                }
                return {
                  ...event,
                  at: info.at,
                  finding_id: info.fid,
                  status: info.status,
                  note:
                    event.action === 'completion_clarification'
                      ? info.feedback
                      : info.note,
                };
              }),
            }
          : {}),
        additional_findings: job.additional_findings.map((f) => ({
          ...f,
          mine: f.reviewer_id === actor,
        })),
      })),
    );
  }

  async listMechanics() {
    return this.prisma.user.findMany({
      where: { role: 'mechanic', is_active: true },
      select: { id: true, name: true, email: true },
      orderBy: { name: 'asc' },
    });
  }

  async listInspectors() {
    const inspectors = await this.prisma.user.findMany({
      where: { role: 'vehicle_inspector', is_active: true },
      select: { id: true, name: true, email: true },
      orderBy: { name: 'asc' },
    });
    const counts = await this.prisma.repairJob.groupBy({
      by: ['assigned_inspector_id'],
      where: {
        assigned_inspector_id: { not: null },
        status: { notIn: ['delivered', 'cancelled'] },
      },
      _count: { _all: true },
    });
    return inspectors.map((inspector) => ({
      ...inspector,
      active_jobs:
        counts.find((item) => item.assigned_inspector_id === inspector.id)
          ?._count._all ?? 0,
    }));
  }

  private async getEstimateStatements(tx: any, repairJobId: string) {
    const revisions: any[] =
      typeof tx.estimateRevision?.findMany === 'function'
        ? await tx.estimateRevision.findMany({
            where: { estimate: { repair_job_id: repairJobId } },
            orderBy: { revision_number: 'asc' },
            include: { items: true },
          })
        : [];
    if (
      !revisions.length &&
      typeof tx.estimateRevision?.findFirst === 'function'
    ) {
      const single = await tx.estimateRevision.findFirst({
        where: { estimate: { repair_job_id: repairJobId } },
        orderBy: { revision_number: 'desc' },
        include: { items: true },
      });
      if (single) revisions.push(single);
    }
    const latestRevision = revisions[revisions.length - 1] ?? null;
    const allItems = revisions.flatMap((rev) => rev.items ?? []);
    const approvedItems = allItems.filter(
      (item) => item.decision === 'approved',
    );
    const hasPendingItems = allItems.some(
      (item) => !item.decision || item.decision === 'pending',
    );
    return {
      revisions,
      latestRevision,
      allItems,
      approvedItems,
      hasPendingItems,
    };
  }

  async assign(actorId: string, id: string, dto: AssignRepairJobDto) {
    const result = await this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx);
      const job = await tx.repairJob.findUnique({
        where: { id },
        include: {
          assigned_mechanic: { select: { id: true, name: true } },
        },
      });
      if (!job) throw new NotFoundException('Repair job not found');
      if (
        !['awaiting_approval', 'scheduled', 'in_progress', 'on_hold'].includes(
          job.status,
        )
      )
        throw new BadRequestException(
          'This repair cannot be assigned at its current stage',
        );

      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('shopflow:accounts'))`;
      const mechanic = await tx.user.findUnique({
        where: { id: dto.mechanic_id },
      });
      if (!mechanic || mechanic.role !== 'mechanic' || !mechanic.is_active)
        throw new BadRequestException(
          'Assigned user must be an active mechanic',
        );
      if (job.assigned_inspector_id === mechanic.id)
        throw new BadRequestException(
          'The assigned mechanic and vehicle inspector must be different people',
        );

      const { approvedItems: assignedApprovedItems, hasPendingItems } =
        await this.getEstimateStatements(tx, id);
      if (!assignedApprovedItems.length)
        throw new BadRequestException(
          'A current estimate revision with customer-approved repair items is required before assignment',
        );

      if (hasPendingItems)
        throw new BadRequestException(
          'Resolve pending customer decisions before assignment.',
        );
      const schedule = job.status === 'awaiting_approval';
      if (!job.checked_in_at)
        throw new BadRequestException(
          'Check in the vehicle before assignment.',
        );
      if (!schedule && job.assigned_mechanic_id === mechanic.id) {
        return {
          updated: await tx.repairJob.findUnique({
            where: { id },
            include: fullJobInclude,
          }),
          changed: false,
        };
      }

      const updated = await tx.repairJob.update({
        where: { id, status: job.status },
        data: {
          assigned_mechanic_id: mechanic.id,
          ...(job.assigned_mechanic_id !== mechanic.id
            ? {
                chat_epoch: randomUUID(),
                ...(job.eta_review === 'pending'
                  ? { eta_review: 'required' }
                  : {}),
              }
            : {}),
          ...(schedule ? { status: 'scheduled' } : {}),
        },
        include: fullJobInclude,
      });
      if (schedule) {
        await tx.jobStatusHistory.create({
          data: {
            repair_job_id: id,
            old_status: job.status,
            new_status: 'scheduled',
            changed_by: actorId,
          },
        });
        await tx.notification.create({
          data: {
            user_id: (
              await tx.customer.findUniqueOrThrow({
                where: { id: updated.appointment.customer_id },
              })
            ).user_id,
            type: 'repair_status',
            message:
              updated.job_number +
              ' has a mechanic assigned and is awaiting repair.',
          },
        });
      }
      const reassigned = Boolean(job.assigned_mechanic_id);
      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          action: reassigned ? 'mechanic_reassigned' : 'mechanic_assigned',
          created_at: new Date(),
          entity_type: 'repair_job',
          entity_id: id,
          details: JSON.stringify({
            previous_mechanic_id: job.assigned_mechanic_id,
            previous_mechanic_name: job.assigned_mechanic?.name ?? null,
            new_mechanic_id: mechanic.id,
            new_mechanic_name: mechanic.name,
          }),
        },
      });
      await tx.notification.create({
        data: {
          user_id: mechanic.id,
          type: 'job_assigned',
          message: `Repair job ${updated.job_number} was assigned to you.`,
        },
      });
      return { updated, changed: true };
    });
    if (result.changed)
      this.realtime?.emit('repair_jobs', 'mechanic_assigned', id);
    return result.updated;
  }

  async assignInspector(actorId: string, id: string, dto: AssignInspectorDto) {
    const [job, inspector] = await Promise.all([
      this.prisma.repairJob.findUnique({ where: { id } }),
      this.prisma.user.findUnique({ where: { id: dto.inspector_id } }),
    ]);
    if (!job) throw new NotFoundException('Repair job not found');
    if (!job.checked_in_at)
      throw new BadRequestException(
        'The vehicle must be checked in before assigning an inspector',
      );
    if (['delivered', 'cancelled'].includes(job.status))
      throw new BadRequestException('A closed repair job cannot be assigned');
    if (
      !inspector ||
      inspector.role !== 'vehicle_inspector' ||
      !inspector.is_active
    )
      throw new BadRequestException(
        'Assigned user must be an active vehicle inspector',
      );
    if (job.assigned_mechanic_id === inspector.id)
      throw new BadRequestException(
        'The assigned mechanic and vehicle inspector must be different people',
      );
    const previousInspectorId = job.assigned_inspector_id;
    const updated=await this.prisma.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('shopflow:accounts'))`;
      if(!await tx.user.findFirst({where:{id:inspector.id,role:'vehicle_inspector',is_active:true}}))throw new BadRequestException('Inspector is no longer available');
      const saved=await tx.repairJob.update({where:{id,updated_at:job.updated_at},data:{assigned_inspector_id:inspector.id},include:fullJobInclude});
      await tx.auditLog.create({data:{actor_id:actorId,action:previousInspectorId?'inspector_reassigned':'inspector_assigned',entity_type:'repair_job',entity_id:id,details:JSON.stringify({previous_inspector_id:previousInspectorId,inspector_id:inspector.id})}});
      return saved;
    });
    await this.notify(
      inspector.id,
      'inspection_job_assigned',
      `Inspection responsibility was assigned for repair job ${updated.job_number}.`,
    );
    this.realtime?.emit('repair_jobs', 'inspector_assigned', id);
    return updated;
  }

  private async assertAssignedInspector(inspectorId: string, jobId: string) {
    const job = await this.prisma.repairJob.findUnique({
      where: { id: jobId },
      include: { inspection_report: { include: inspectionReportInclude } },
    });
    if (!job) throw new NotFoundException('Repair job not found');
    if (job.assigned_inspector_id !== inspectorId)
      throw new ForbiddenException(
        'Only the assigned inspector can manage this report',
      );
    if (!job.checked_in_at)
      throw new BadRequestException(
        'The vehicle must be checked in before creating an inspection report',
      );
    return job;
  }

  async getInspectionReport(actorId: string, role: string, jobId: string) {
    const job = await this.prisma.repairJob.findUnique({
      where: { id: jobId },
      include: {
        vehicle: {
          select: { year: true, make: true, model: true, plate_number: true },
        },
        inspection_report: { include: inspectionReportInclude },
      },
    });
    if (!job) throw new NotFoundException('Repair job not found');
    if (role === 'vehicle_inspector' && job.assigned_inspector_id !== actorId)
      throw new ForbiddenException(
        'You can only view your assigned inspection report',
      );
    if (
      role !== 'vehicle_inspector' &&
      job.inspection_report?.status !== 'submitted'
    )
      throw new ForbiddenException(
        'Only submitted inspection reports can be reviewed by advisors',
      );
    if (!job.inspection_report) return null;
    return {
      ...job.inspection_report,
      job_number: job.job_number,
      vehicle: job.vehicle,
      odometer_reading: job.odometer_reading,
    };
  }

  private async prepareInspection(dto: SaveInspectionReportDto) {
    if (dto.no_issue_note?.trim() && dto.findings.length)
      throw new BadRequestException(
        'A no-issue report cannot contain findings.',
      );
    const rows = [];
    for (const { photos, id, ...item } of dto.findings) {
      if (
        !item.component.trim() ||
        !item.description.trim() ||
        !item.recommendation.trim()
      )
        throw new BadRequestException(
          'Enter the component, observation and recommendation.',
        );
      const images = [];
      for (const uri of photos ?? []) {
        if (!uri.startsWith('data:image/jpeg;base64,'))
          throw new BadRequestException('Use a JPEG photo.');
        const bytes = await evidence(
          Buffer.from(uri.slice(23), 'base64'),
          'minor',
        );
        if (!bytes) throw new BadRequestException('Invalid photo.');
        images.push({
          position: images.length,
          uri:
            'data:image/jpeg;base64,' + Buffer.from(bytes).toString('base64'),
        });
      }
      rows.push({
        id,
        data: { ...item, result: item.result ?? '' },
        images: photos ? images : undefined,
      });
    }
    return rows;
  }

  async createInspectionReport(
    actorId: string,
    jobId: string,
    dto: SaveInspectionReportDto,
  ) {
    const job = await this.assertAssignedInspector(actorId, jobId);
    if (job.inspection_report)
      throw new BadRequestException(
        'An initial inspection report already exists for this repair job',
      );
    const rows = await this.prepareInspection(dto);
    const report = await this.prisma.$transaction(async (tx) => {
      await lockJob(tx, jobId);
      if (
        !(await tx.repairJob.findFirst({
          where: { id: jobId, assigned_inspector_id: actorId },
        }))
      )
        throw new ForbiddenException('Inspector changed.');
      const created = await tx.inspectionReport.create({
        data: {
          no_issue_note: dto.no_issue_note?.trim() || null,
          repair_job_id: jobId,
          findings: {
            create: rows.map(({ data, images }) => ({
              ...data,
              photos: { create: images ?? [] },
            })),
          },
        },
        include: inspectionReportInclude,
      });
      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          action: 'inspection_report_draft_created',
          entity_type: 'inspection_report',
          entity_id: created.id,
          details: job.job_number,
        },
      });
      return created;
    });
    return report;
  }

  async updateInspectionReport(
    actorId: string,
    jobId: string,
    dto: SaveInspectionReportDto,
  ) {
    const job = await this.assertAssignedInspector(actorId, jobId);
    if (!job.inspection_report)
      throw new NotFoundException('Inspection report draft not found');
    if (job.inspection_report.status !== 'draft')
      throw new BadRequestException(
        'Submitted inspection reports are immutable',
      );
    const reportId = job.inspection_report.id;
    const rows = await this.prepareInspection(dto);
    const keptIds = dto.findings
      .map((finding) => finding.id)
      .filter((id): id is string => Boolean(id));
    const report = await this.prisma.$transaction(async (tx) => {
      const guard = await tx.inspectionReport.updateMany({
        where: {
          id: reportId,
          status: 'draft',
          updated_at: job.inspection_report!.updated_at,
          repair_job: { assigned_inspector_id: actorId },
        },
        data: {
          updated_at: new Date(),
          no_issue_note: dto.no_issue_note?.trim() || null,
        },
      });
      if (
        !guard.count ||
        (dto.updated_at &&
          dto.updated_at !== job.inspection_report!.updated_at.toISOString())
      )
        throw new ConflictException(
          'Draft changed. Reload the inspection before saving.',
        );
      for (const finding of dto.findings) {
        if (finding.id) {
          const existing = await tx.inspectionFinding.findFirst({
            where: { id: finding.id, inspection_report_id: reportId },
          });
          if (!existing)
            throw new BadRequestException(
              'A finding does not belong to this inspection report',
            );
        }
      }
      await tx.inspectionFinding.deleteMany({
        where: {
          inspection_report_id: reportId,
          ...(keptIds.length > 0 ? { id: { notIn: keptIds } } : {}),
        },
      });
      for (const { id, data, images } of rows) {
        if (id) {
          await tx.inspectionFinding.update({
            where: { id },
            data: {
              ...data,
              ...(images ? { photos: { deleteMany: {}, create: images } } : {}),
            },
          });
        } else {
          await tx.inspectionFinding.create({
            data: {
              ...data,
              inspection_report_id: reportId,
              ...(images ? { photos: { create: images } } : {}),
            },
          });
        }
      }
      const updated = await tx.inspectionReport.update({
        where: { id: reportId },
        data: { updated_at: new Date() },
        include: inspectionReportInclude,
      });
      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          action: 'inspection_report_draft_updated',
          entity_type: 'inspection_report',
          entity_id: updated.id,
          details: job.job_number,
        },
      });
      return updated;
    });
    return report;
  }

  async submitInspectionReport(
    actorId: string,
    jobId: string,
    version?: string,
  ) {
    const job = await this.assertAssignedInspector(actorId, jobId);
    if (!job.inspection_report)
      throw new NotFoundException('Inspection report draft not found');
    if (job.inspection_report.status !== 'draft')
      throw new BadRequestException(
        'Inspection report has already been submitted',
      );
    if (version && version !== job.inspection_report.updated_at.toISOString())
      throw new ConflictException('Draft changed. Reload before submitting.');
    if (
      !job.inspection_report.findings?.length &&
      !job.inspection_report.no_issue_note?.trim()
    )
      throw new BadRequestException(
        'Add a finding or document why no issue was found before submission',
      );
    const submitted = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.inspectionReport.updateMany({
        where: {
          id: job.inspection_report!.id,
          status: 'draft',
          updated_at: job.inspection_report!.updated_at,
          repair_job: { assigned_inspector_id: actorId },
        },
        data: {
          status: 'submitted',
          submitted_at: new Date(),
          submitted_by: actorId,
        },
      });
      if (changed.count !== 1)
        throw new BadRequestException(
          'Inspection report has already been submitted',
        );
      const report = await tx.inspectionReport.findUniqueOrThrow({
        where: { id: job.inspection_report!.id },
        include: inspectionReportInclude,
      });
      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          action: 'inspection_report_submitted',
          entity_type: 'inspection_report',
          entity_id: report.id,
          details: job.job_number,
        },
      });
      return report;
    });
    const advisors = await this.prisma.user.findMany({
      where: { role: 'service_advisor', is_active: true },
      select: { id: true },
    });
    await Promise.all(
      advisors.map((advisor) =>
        this.notify(
          advisor.id,
          'inspection_report_submitted',
          `Inspection report submitted for repair job ${job.job_number}.`,
        ),
      ),
    );
    this.realtime?.emit('repair_jobs', 'inspection_report_submitted', jobId);
    return submitted;
  }

  private async assertAssignedQualityInspector(
    client: any,
    inspectorId: string,
    jobId: string,
  ) {
    const [job, inspector] = await Promise.all([
      client.repairJob.findUnique({ where: { id: jobId } }),
      client.user.findUnique({ where: { id: inspectorId } }),
    ]);
    if (!job) throw new NotFoundException('Repair job not found');
    if (
      !inspector ||
      inspector.role !== 'vehicle_inspector' ||
      !inspector.is_active
    )
      throw new ForbiddenException('An active vehicle inspector is required');
    if (job.assigned_inspector_id !== inspectorId)
      throw new ForbiddenException(
        'Only the assigned inspector can manage final quality inspection',
      );
    if (job.assigned_mechanic_id === inspectorId)
      throw new ForbiddenException(
        'The assigned mechanic cannot approve their own repair quality',
      );
    if (!job.checked_in_at)
      throw new BadRequestException(
        'The vehicle must be checked in before final inspection',
      );
    return job;
  }

  async getQcEvidence(actor:string,role:string,jobId:string,id:string){
    const check=await this.prisma.qualityInspectionCheck.findFirst({
      where:{id,result:'fail',attempt:{repair_job_id:jobId,status:'submitted',...(role==='mechanic'?{repair_job:{assigned_mechanic_id:actor}}:{})}},
      select:{photos:{select:{uri:true},orderBy:{position:'asc'}}}
    });
    if(!check)throw new NotFoundException('QC evidence unavailable');
    return check.photos;
  }

  async getQualityInspectionContext(inspectorId: string, jobId: string) {
    await this.assertAssignedQualityInspector(this.prisma, inspectorId, jobId);
    const job = await this.prisma.repairJob.findUnique({
      where: { id: jobId },
      include: {
        ...fullJobInclude,
        notes: {
          include: { author: { select: { id: true, name: true, role: true } } },
          orderBy: { created_at: 'asc' as const },
        },
        quality_inspections: {
          orderBy: { attempt_number: 'desc' },
          include: qcDetail,
        },
      },
    });
    if (!job) throw new NotFoundException('Repair job not found');
    return job;
  }

  async startQualityInspection(inspectorId: string, jobId: string) {
    const attempt = await this.prisma.$transaction(async (tx) => {
      const job = await this.assertAssignedQualityInspector(
        tx,
        inspectorId,
        jobId,
      );
      const latest = await tx.qualityInspectionAttempt.findFirst({
        where: { repair_job_id: jobId },
        orderBy: { attempt_number: 'desc' },
        include: qcDetail,
      });
      let baseAttemptNumber = latest?.attempt_number ?? 0;
      if (latest?.status === 'draft') {
        if (job.status === 'quality_check') return latest;
        await tx.qualityInspectionAttempt.delete({ where: { id: latest.id } });
        baseAttemptNumber = Math.max(0, latest.attempt_number - 1);
      }
      if (
        !['completed_for_quality_check', 'quality_check'].includes(job.status)
      )
        throw new BadRequestException(
          'This repair is not ready for final quality inspection',
        );
      if (job.status === 'quality_check' && latest)
        throw new BadRequestException(
          'A new quality inspection can start after the mechanic resubmits corrected work',
        );

      const { latestRevision: revision, approvedItems } =
        await this.getEstimateStatements(tx, jobId);
      if (!revision || !approvedItems.length)
        throw new BadRequestException(
          'A current estimate revision with approved repair items is required for final inspection',
        );

      const now = new Date();
      const attempt = await tx.qualityInspectionAttempt.create({
        data: {
          repair_job_id: jobId,
          estimate_revision_id: revision.id,
          inspector_id: inspectorId,
          attempt_number: baseAttemptNumber + 1,
          status: 'draft',
          started_at: now,
          checklist_items: {
            create: approvedItems.map((item) => ({
              estimate_revision_item_id: item.id,
              label: item.description,
              is_required: true,
            })),
          },
        },
        include: qcDetail,
      });

      if (job.status === 'completed_for_quality_check') {
        const changed = await tx.repairJob.updateMany({
          where: {
            id: jobId,
            status: 'completed_for_quality_check',
            assigned_inspector_id: inspectorId,
          },
          data: { status: 'quality_check', updated_at: now },
        });
        if (changed.count !== 1)
          throw new BadRequestException(
            'The repair changed while starting inspection. Refresh and try again.',
          );
        await tx.jobStatusHistory.create({
          data: {
            repair_job_id: jobId,
            old_status: job.status,
            new_status: 'quality_check',
            changed_by: inspectorId,
            changed_at: now,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actor_id: inspectorId,
          action: 'quality_inspection_started',
          entity_type: 'quality_inspection_attempt',
          entity_id: attempt.id,
          details: JSON.stringify({
            repair_job_id: jobId,
            job_number: job.job_number,
            attempt_number: attempt.attempt_number,
            estimate_revision_id: revision.id,
            legacy_quality_check: job.status === 'quality_check',
          }),
          created_at: now,
        },
      });
      const advisors = await tx.user.findMany({
        where: { role: 'service_advisor', is_active: true },
        select: { id: true },
      });
      if (advisors.length)
        await tx.notification.createMany({
          data: advisors.map((advisor) => ({
            user_id: advisor.id,
            type: 'quality_inspection_started',
            message: `Final quality inspection started for repair job ${job.job_number}.`,
          })),
        });
      return attempt;
    });
    this.realtime?.emit('repair_jobs', 'quality_inspection_started', jobId);
    return attempt;
  }

  async updateQualityInspection(
    inspectorId: string,
    jobId: string,
    attemptId: string,
    dto: UpdateQualityInspectionDto,
  ) {
    const uploads=new Map<string,{position:number;uri:string}[]>();
    for(const item of dto.checklist_items??[]){
      if(!item.photos?.length) continue;
      if(item.result!=='fail')throw new BadRequestException('Only failed checks accept photos.');
      const photos=[];
      for(const uri of item.photos){
        if(!uri.startsWith('data:image/jpeg;base64,'))throw new BadRequestException('Use a JPEG photo.');
        const bytes=await evidence(Buffer.from(uri.slice(23),'base64'),'minor');
        if(!bytes)throw new BadRequestException('Invalid photo.');
        photos.push({position:photos.length,uri:'data:image/jpeg;base64,'+Buffer.from(bytes).toString('base64')});
      }
      uploads.set(item.id,photos);
    }
    return this.prisma.$transaction(async (tx) => {
      const job = await this.assertAssignedQualityInspector(
        tx,
        inspectorId,
        jobId,
      );
      if (job.status !== 'quality_check')
        throw new BadRequestException(
          'The repair is not currently in final quality inspection',
        );
      const attempt = await tx.qualityInspectionAttempt.findUnique({
        where: { id: attemptId },
        include: qcDetail,
      });
      if (!attempt || attempt.repair_job_id !== jobId)
        throw new NotFoundException('Quality-inspection attempt not found');
      if (attempt.status !== 'draft')
        throw new BadRequestException(
          'Submitted quality-inspection attempts are immutable; create a new attempt for corrections',
        );

      const now = new Date();
      const changed = await tx.qualityInspectionAttempt.updateMany({
        where: {
          id: attemptId,
          status: 'draft',
          updated_at: attempt.updated_at,
        },
        data: {
          notes: dto.notes === undefined ? attempt.notes : dto.notes.trim(),
          updated_at: now,
        },
      });
      if (changed.count !== 1)
        throw new BadRequestException(
          'This draft changed while saving. Refresh and try again.',
        );

      if(dto.updated_at && dto.updated_at!==attempt.updated_at.toISOString())throw new ConflictException('QC draft changed. Reload before saving.');
      const entries = dto.checklist_items ?? [];
      const uniqueIds = new Set(entries.map((entry) => entry.id));
      if (uniqueIds.size !== entries.length)
        throw new BadRequestException(
          'A checklist item was included more than once',
        );
      if (entries.length) {
        const existing = await tx.qualityInspectionCheck.findMany({
          where: { attempt_id: attemptId, id: { in: [...uniqueIds] } },
        });
        if (existing.length !== entries.length)
          throw new BadRequestException(
            'Every checklist update must reference an item in this draft',
          );
        for (const entry of entries) {
          const data: any = {};
          if (entry.result !== undefined) data.result = entry.result;
          if (entry.notes !== undefined) data.notes = entry.notes.trim();
          if (entry.failure_reason !== undefined)
            data.failure_reason = entry.failure_reason?.trim() || null;
          else if (entry.result === 'pass') data.failure_reason = null;
          if(entry.result==='pass')data.failure_reason=null;
          if(entry.result==='pass'||entry.photos) data.photos={deleteMany:{},create:uploads.get(entry.id)??[]};
          data.updated_at = now;
          await tx.qualityInspectionCheck.update({
            where: { id: entry.id },
            data,
          });
        }
      }
      await tx.auditLog.create({
        data: {
          actor_id: inspectorId,
          action: 'quality_inspection_draft_updated',
          entity_type: 'quality_inspection_attempt',
          entity_id: attemptId,
          details: JSON.stringify({
            repair_job_id: jobId,
            checklist_item_ids: entries.map((entry) => entry.id),
            notes_updated: dto.notes !== undefined,
          }),
          created_at: now,
        },
      });
      return tx.qualityInspectionAttempt.findUniqueOrThrow({
        where: { id: attemptId },
        include: qcDetail,
      });
    });
  }

  async addQualityInspectionCheck(
    inspectorId: string,
    jobId: string,
    attemptId: string,
    dto: AddQualityInspectionCheckDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const job = await this.assertAssignedQualityInspector(
        tx,
        inspectorId,
        jobId,
      );
      if (job.status !== 'quality_check')
        throw new BadRequestException(
          'The repair is not currently in final quality inspection',
        );
      const attempt = await tx.qualityInspectionAttempt.findUnique({
        where: { id: attemptId },
      });
      if (!attempt || attempt.repair_job_id !== jobId)
        throw new NotFoundException('Quality-inspection attempt not found');
      if (attempt.status !== 'draft')
        throw new BadRequestException(
          'Submitted quality-inspection attempts are immutable; create a new attempt for corrections',
        );
      const now = new Date();
      const changed = await tx.qualityInspectionAttempt.updateMany({
        where: {
          id: attemptId,
          status: 'draft',
          updated_at: attempt.updated_at,
        },
        data: { updated_at: now },
      });
      if (changed.count !== 1)
        throw new BadRequestException(
          'This draft changed while saving. Refresh and try again.',
        );
      const check = await tx.qualityInspectionCheck.create({
        data: {
          attempt_id: attemptId,
          label: dto.label.trim(),
          is_required: dto.is_required ?? true,
          created_at: now,
          updated_at: now,
        },
      });
      await tx.auditLog.create({
        data: {
          actor_id: inspectorId,
          action: 'quality_inspection_check_added',
          entity_type: 'quality_inspection_attempt',
          entity_id: attemptId,
          details: JSON.stringify({
            repair_job_id: jobId,
            check_id: check.id,
            label: check.label,
          }),
          created_at: now,
        },
      });
      return tx.qualityInspectionAttempt.findUniqueOrThrow({
        where: { id: attemptId },
        include: qcDetail,
      });
    });
  }

  private isMeaningfulQualityFailureReason(reason?: string | null) {
    const normalized = (reason ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
    const generic = new Set([
      'failed',
      'fail',
      'not passed',
      'did not pass',
      'not ok',
      'not okay',
      'bad',
      'issue found',
      'repair failed',
    ]);
    return normalized.length >= 15 && !generic.has(normalized);
  }

  async submitQualityInspection(
    inspectorId: string,
    jobId: string,
    attemptId: string,
    version?:string,
  ) {
    const submitted = await this.prisma.$transaction(async (tx) => {
      const job = await this.assertAssignedQualityInspector(
        tx,
        inspectorId,
        jobId,
      );
      if (job.status !== 'quality_check')
        throw new BadRequestException(
          'The repair is not currently in final quality inspection',
        );
      const attempt = await tx.qualityInspectionAttempt.findUnique({
        where: { id: attemptId },
        include: qualityInspectionInclude,
      });
      if (!attempt || attempt.repair_job_id !== jobId)
        throw new NotFoundException('Quality-inspection attempt not found');
      if (attempt.status !== 'draft')
        throw new BadRequestException(
          'Submitted quality-inspection attempts are immutable',
        );
      if(version && version!==attempt.updated_at.toISOString())throw new ConflictException('QC draft changed. Review the latest checks first.');
      const latest = await tx.qualityInspectionAttempt.findFirst({
        where: { repair_job_id: jobId },
        orderBy: { attempt_number: 'desc' },
        select: { id: true },
      });
      if (latest?.id !== attemptId)
        throw new BadRequestException(
          'Only the latest inspection attempt can be submitted',
        );

      const { latestRevision: revision, approvedItems } =
        await this.getEstimateStatements(tx, jobId);
      if (!revision || revision.id !== attempt.estimate_revision_id)
        throw new BadRequestException(
          'The estimate revision changed; start a new quality-inspection attempt for the current approved scope',
        );
      if (!approvedItems.length)
        throw new BadRequestException(
          'A current approved repair scope is required to pass quality inspection',
        );
      const approvedIds = new Set(approvedItems.map((item) => item.id));
      const linkedChecks = attempt.checklist_items.filter(
        (check) => check.estimate_revision_item_id !== null,
      );
      if (
        linkedChecks.some(
          (check) => !approvedIds.has(check.estimate_revision_item_id!),
        )
      )
        throw new BadRequestException(
          'The checklist contains an item outside the current approved repair scope',
        );
      for (const item of approvedItems) {
        const matches = linkedChecks.filter(
          (check) => check.estimate_revision_item_id === item.id,
        );
        if (matches.length !== 1)
          throw new BadRequestException(
            'Every current approved repair item must have exactly one required checklist result',
          );
      }
      if (
        attempt.checklist_items.some(
          (check) =>
            check.is_required && !['pass', 'fail'].includes(check.result ?? ''),
        )
      )
        throw new BadRequestException(
          'Every required checklist item must be marked pass or fail before submission',
        );
      const failedChecks = attempt.checklist_items.filter(
        (check) => check.result === 'fail',
      );
      if (
        failedChecks.some(
          (check) =>
            !this.isMeaningfulQualityFailureReason(check.failure_reason),
        )
      )
        throw new BadRequestException(
          'Each failed checklist item needs a meaningful failure reason of at least 15 characters',
        );

      const outcome = failedChecks.length ? 'failed' : 'passed';
      const nextStatus =
        outcome === 'passed' ? 'ready_for_pickup' : 'in_progress';
      const now = new Date();
      const attemptUpdate = await tx.qualityInspectionAttempt.updateMany({
        where: {
          id: attemptId,
          status: 'draft',
          updated_at: attempt.updated_at,
        },
        data: {
          status: 'submitted',
          outcome,
          submitted_by: inspectorId,
          submitted_at: now,
          updated_at: now,
        },
      });
      if (attemptUpdate.count !== 1)
        throw new BadRequestException(
          'This attempt changed while submitting. Refresh and try again.',
        );
      const jobUpdate = await tx.repairJob.updateMany({
        where: {
          id: jobId,
          status: 'quality_check',
          assigned_inspector_id: inspectorId,
          assigned_mechanic_id: { not: inspectorId },
        },
        data: {
          status: nextStatus,
          updated_at: now,
          ...(outcome === 'passed' ? { completed_at: now } : {}),
        },
      });
      if (jobUpdate.count !== 1)
        throw new BadRequestException(
          'The repair changed while submitting inspection. Refresh and try again.',
        );
      const history = await tx.jobStatusHistory.create({
        data: {
          repair_job_id: jobId,
          old_status: 'quality_check',
          new_status: nextStatus,
          changed_by: inspectorId,
          changed_at: now,
        },
      });
      await tx.auditLog.create({
        data: {
          actor_id: inspectorId,
          action:
            outcome === 'passed'
              ? 'quality_inspection_passed'
              : 'quality_inspection_failed',
          entity_type: 'quality_inspection_attempt',
          entity_id: attemptId,
          details: JSON.stringify({
            repair_job_id: jobId,
            job_number: job.job_number,
            attempt_number: attempt.attempt_number,
            outcome,
            new_status: nextStatus,
            status_history_id: history.id,
            failed_checks: failedChecks.map((check) => ({
              id: check.id,
              label: check.label,
              failure_reason: check.failure_reason,
            })),
          }),
          created_at: now,
        },
      });

      const notices: { user_id: string; type: string; message: string }[] = [];
      const customer = await tx.customer.findFirst({
        where: { vehicles: { some: { id: job.vehicle_id } } },
        select: { user_id: true },
      });
      if (customer)
        notices.push({
          user_id: customer.user_id,
          type: 'repair_status',
          message:
            outcome === 'passed'
              ? `Repair job ${job.job_number} passed final quality inspection and is ready for pickup.`
              : `Repair job ${job.job_number} requires additional work before pickup.`,
        });
      if (outcome === 'failed' && job.assigned_mechanic_id) {
        const failureSummary = failedChecks
          .map((check) => `${check.label}: ${check.failure_reason}`)
          .join('; ');
        notices.push({
          user_id: job.assigned_mechanic_id,
          type: 'quality_inspection_failed',
          message: `Repair job ${job.job_number} was returned for corrections. Review the failed checklist items: ${failureSummary}`,
        });
      }
      if (outcome === 'passed' && job.assigned_mechanic_id)
        notices.push({
          user_id: job.assigned_mechanic_id,
          type: 'quality_inspection_passed',
          message: `Repair job ${job.job_number} passed final quality inspection.`,
        });
      const advisors = await tx.user.findMany({
        where: { role: 'service_advisor', is_active: true },
        select: { id: true },
      });
      notices.push(
        ...advisors.map((advisor) => ({
          user_id: advisor.id,
          type:
            outcome === 'passed'
              ? 'quality_inspection_passed'
              : 'quality_inspection_failed',
          message:
            outcome === 'passed'
              ? `Repair job ${job.job_number} passed final quality inspection.`
              : `Repair job ${job.job_number} failed final quality inspection and was returned for corrections.`,
        })),
      );
      if (notices.length) await tx.notification.createMany({ data: notices });

      return tx.qualityInspectionAttempt.findUniqueOrThrow({
        where: { id: attemptId },
        include: qualityInspectionInclude,
      });
    });
    this.realtime?.emit(
      'repair_jobs',
      submitted.outcome === 'passed'
        ? 'quality_inspection_passed'
        : 'quality_inspection_failed',
      jobId,
    );
    return submitted;
  }

  async checkIn(actorId: string, id: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const job = await tx.repairJob.findUnique({ where: { id } });
      if (!job) throw new NotFoundException('Repair job not found');
      if (job.status !== 'received')
        throw new BadRequestException(
          'Only received repair jobs can be checked in',
        );
      if (job.checked_in_at)
        throw new BadRequestException(
          'This vehicle has already been checked in',
        );

      const now = new Date();
      const changed = await tx.repairJob.updateMany({
        where: { id, status: 'received', checked_in_at: null },
        data: {
          checked_in_at: now,
          checked_in_by: actorId,
          status: 'inspection',
          updated_at: now,
        },
      });
      if (changed.count !== 1)
        throw new BadRequestException(
          'The repair job changed while checking in the vehicle. Refresh and try again.',
        );
      const checkedIn = await tx.repairJob.findUnique({
        where: { id },
        include: fullJobInclude,
      });
      if (!checkedIn) throw new NotFoundException('Repair job not found');
      await tx.jobStatusHistory.create({
        data: {
          repair_job_id: id,
          old_status: 'received',
          new_status: 'inspection',
          changed_by: actorId,
          changed_at: now,
        },
      });
      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          action: 'vehicle_checked_in',
          entity_type: 'repair_job',
          entity_id: id,
          details: JSON.stringify({
            job_number: checkedIn.job_number,
            old_status: 'received',
            new_status: 'inspection',
          }),
          created_at: now,
        },
      });
      return checkedIn;
    });
    if (updated.assigned_mechanic_id)
      await this.notify(
        updated.assigned_mechanic_id,
        'vehicle_checked_in',
        `Vehicle for repair job ${updated.job_number} has been checked in.`,
      );
    this.realtime?.emit('repair_jobs', 'vehicle_checked_in', id);
    return updated;
  }

  async completeDelivery(
    actorId: string,
    id: string,
    dto: CompleteDeliveryDto,
  ) {
    const recipientType = dto.recipient_type?.trim();
    const recipientName = dto.recipient_name?.trim();
    const relationship = dto.recipient_relationship?.trim() || null;
    const verificationMethod = dto.identity_verification_method?.trim();
    if (
      !['registered_customer', 'authorized_representative'].includes(
        recipientType ?? '',
      )
    )
      throw new BadRequestException(
        'Select whether the pickup recipient is the registered customer or an authorized representative',
      );
    if (!recipientName)
      throw new BadRequestException(
        'Record the name of the person receiving the vehicle',
      );
    if (recipientType === 'authorized_representative' && !relationship)
      throw new BadRequestException(
        'Record the representative’s relationship to the customer',
      );
    if (
      ![
        'government_id_sighted',
        'customer_account_match',
        'pickup_authorization',
        'other',
      ].includes(verificationMethod ?? '')
    )
      throw new BadRequestException('Select an identity-verification method');
    if (dto.advisor_confirmed_identity !== true)
      throw new BadRequestException(
        'The responsible advisor must confirm identity verification before delivery',
      );

    return this.prisma
      .$transaction(async (tx) => {
        const [actor, job] = await Promise.all([
          tx.user.findUnique({ where: { id: actorId } }),
          tx.repairJob.findUnique({ where: { id } }),
        ]);
        if (
          !actor ||
          !actor.is_active ||
          !['admin', 'service_advisor'].includes(actor.role)
        )
          throw new ForbiddenException(
            'Only an active administrator or service advisor can record vehicle delivery',
          );
        if (!job) throw new NotFoundException('Repair job not found');
        if (job.status !== 'ready_for_pickup')
          throw new BadRequestException(
            'Only jobs ready for pickup can be delivered',
          );

        const [existingDelivery, latestQualityInspection] = await Promise.all([
          tx.vehicleDelivery.findUnique({ where: { repair_job_id: id } }),
          tx.qualityInspectionAttempt.findFirst({
            where: { repair_job_id: id },
            orderBy: { attempt_number: 'desc' },
            select: { status: true, outcome: true },
          }),
        ]);
        if (existingDelivery || job.delivered_at)
          throw new ConflictException(
            'A delivery record already exists for this repair job',
          );
        if (
          latestQualityInspection?.status !== 'submitted' ||
          latestQualityInspection.outcome !== 'passed'
        )
          throw new BadRequestException(
            'The latest final inspection attempt must be submitted and passed before delivery',
          );

        const customer = await tx.customer.findFirst({
          where: { vehicles: { some: { id: job.vehicle_id } } },
          select: { user_id: true, user: { select: { name: true } } },
        });
        if (!customer)
          throw new BadRequestException(
            'The vehicle’s customer account could not be found',
          );

        const now = new Date();
        const jobUpdate = await tx.repairJob.updateMany({
          where: { id, status: 'ready_for_pickup', delivered_at: null },
          data: { status: 'delivered', delivered_at: now, updated_at: now },
        });
        if (jobUpdate.count !== 1)
          throw new ConflictException(
            'The repair job was changed or delivered by another advisor. Refresh and review it.',
          );

        await tx.appointment.update({
          where: { id: job.appointment_id },
          data: { status: 'completed', updated_at: now },
        });

        const delivery = await tx.vehicleDelivery.create({
          data: {
            repair_job_id: id,
            recipient_type: recipientType!,
            recipient_name: recipientName,
            recipient_relationship:
              recipientType === 'authorized_representative'
                ? relationship
                : null,
            identity_verification_method: verificationMethod!,
            identity_verified: true,
            delivered_by_id: actorId,
            delivered_at: now,
          },
        });
        const history = await tx.jobStatusHistory.create({
          data: {
            repair_job_id: id,
            old_status: 'ready_for_pickup',
            new_status: 'delivered',
            changed_by: actorId,
            changed_at: now,
          },
        });
        await tx.auditLog.create({
          data: {
            actor_id: actorId,
            action: 'vehicle_delivered',
            entity_type: 'vehicle_delivery',
            entity_id: delivery.id,
            details: JSON.stringify({
              repair_job_id: id,
              job_number: job.job_number,
              recipient_type: recipientType,
              identity_verification_method: verificationMethod,
              identity_verified: true,
              status_history_id: history.id,
            }),
            created_at: now,
          },
        });
        await tx.notification.create({
          data: {
            user_id: customer.user_id,
            type: 'vehicle_delivered',
            message: `Repair job ${job.job_number} has been delivered and added to your service history.`,
            created_at: now,
          },
        });

        const delivered = await tx.repairJob.findUniqueOrThrow({
          where: { id },
          include: {
            ...fullJobInclude,
            delivery: {
              include: {
                advisor: { select: { id: true, name: true, email: true } },
              },
            },
          },
        });
        return {
          delivered,
          customerUserId: customer.user_id,
          customerName:
            (customer as { user?: { name?: string | null } }).user?.name || '',
          recipientName,
          jobNumber: job.job_number,
        };
      })
      .then(
        async ({
          delivered,
          customerUserId,
          customerName,
          recipientName,
          jobNumber,
        }) => {
          this.realtime?.emit('repair_jobs', 'vehicle_delivered', id);
          this.realtime?.emit('appointments', 'vehicle_delivered', id);
          if (this.notifications) {
            const receipt = buildDeliveryReceiptEmail(
              delivered,
              recipientName,
              customerName,
            );
            await this.notifications
              .notifyUser(
                customerUserId,
                'vehicle_delivered',
                `Repair job ${jobNumber} has been delivered to ${recipientName} and added to your service history.`,
                {
                  emailSubject: `ShopFlow Delivery Receipt — ${jobNumber}`,
                  emailText: receipt.text,
                  emailHtml: receipt.html,
                  pushTitle: `Vehicle Delivered (${jobNumber})`,
                },
              )
              .catch(() => undefined);
          }
          return delivered;
        },
      );
  }

  private async validateEstimateSources(
    jobId: string,
    serviceId: string,
    items: CreateEstimateDto['items'],
  ) {
    for (const item of items ?? []) {
      if (!ESTIMATE_SOURCE_TYPES.includes(item.source_type))
        throw new BadRequestException(
          'Every estimate item must have a valid source',
        );
      if (!item.source_label?.trim())
        throw new BadRequestException(
          'Every estimate item must describe its source',
        );
      if (item.source_type === 'requested_service') {
        if (item.source_id !== serviceId)
          throw new BadRequestException(
            'Requested-service estimate items must reference the service requested for this repair job',
          );
      } else if (item.source_type === 'inspection_finding') {
        if (!item.source_id)
          throw new BadRequestException(
            'Inspection-finding estimate items require a finding reference',
          );
        const finding = await this.prisma.inspectionFinding.findFirst({
          where: {
            id: item.source_id,
            inspection_report: {
              is: { repair_job_id: jobId, status: 'submitted' },
            },
          },
        });
        if (!finding)
          throw new BadRequestException(
            'Inspection-finding sources must belong to a submitted report for this repair job',
          );
      } else if (item.source_id) {
        throw new BadRequestException(
          'Documented-requirement estimate items cannot reference an unrelated record',
        );
      }
    }
  }

  private async resolveCatalogEstimateItems(items: any[]) {
    return Promise.all(
      items.map(async (item) => {
        if (item.catalog_service_id && item.catalog_part_id)
          throw new BadRequestException(
            'An estimate item cannot reference both a catalog service and a catalog part',
          );
        if (item.catalog_service_id) {
          const service = await this.prisma.service.findUnique({
            where: { id: item.catalog_service_id },
            include: { category: true },
          });
          if (!service || !service.is_active || !service.category.is_active)
            throw new BadRequestException(
              'The selected catalog service is inactive or unavailable',
            );
          return {
            ...item,
            description: service.name,
            item_type: 'labor',
            unit_price: Number(String(service.labor_price)),
            catalog_part_id: undefined,
          };
        }
        if (item.catalog_part_id) {
          const part = await this.prisma.part.findUnique({
            where: { id: item.catalog_part_id },
          });
          if (!part || !part.is_active)
            throw new BadRequestException(
              'The selected catalog part is inactive or unavailable',
            );
          return {
            ...item,
            description: part.name,
            item_type: 'part',
            unit_price: Number(String(part.unit_price)),
            catalog_service_id: undefined,
          };
        }
        return item;
      }),
    );
  }

  async createEstimate(actorId: string, id: string, dto: CreateEstimateDto) {
    const job = await this.prisma.repairJob.findUnique({
      where: { id },
      include: { appointment: { include: { service: true } } },
    });
    if (!job) throw new NotFoundException('Repair job not found');
    const items = await this.resolveCatalogEstimateItems(dto.items ?? []);
    const ids = [
      ...new Set(dto.finding_ids ?? (dto.finding_id ? [dto.finding_id] : [])),
    ];
    if (ids.length) {
      for (const line of items) {
        if (ids.length === 1) line.source_id = ids[0];
        if (
          !line.source_id ||
          !ids.includes(line.source_id) ||
          line.source_type !== 'documented_requirement'
        )
          throw new BadRequestException(
            'Link each additional item to a reviewed finding.',
          );
      }
      if (ids.some((fid) => !items.some((line) => line.source_id === fid)))
        throw new BadRequestException('Add work for each selected finding.');
    } else
      await this.validateEstimateSources(id, job.appointment.service_id, items);
    const labor = items.length
      ? items
          .filter((item) => item.item_type === 'labor')
          .reduce((sum, item) => sum + item.quantity * item.unit_price, 0)
      : dto.labor_amount;
    const parts = items.length
      ? items
          .filter((item) => item.item_type === 'part')
          .reduce((sum, item) => sum + item.quantity * item.unit_price, 0)
      : dto.parts_amount;
    const total = labor + parts;
    const result = await this.prisma.$transaction(async (tx) => {
      await lockJob(tx, id);
      const currentJob = await tx.repairJob.findUnique({
        where: { id },
        include: {
          appointment: { include: { service: true } },
          inspection_report: { select: { status: true } },
          estimate: {
            select: {
              revisions: {
                orderBy: { revision_number: 'desc' },
                take: 1,
                select: { created_at: true, status: true },
              },
            },
          },
        },
      });
      if (!currentJob) throw new NotFoundException('Repair job not found');
      const extra = ids.length > 0;
      if (extra) {
        const rows = await tx.additionalFinding.findMany({
          where: {
            id: { in: ids },
            repair_job_id: id,
            status: 'under_review',
            reviewer_id: actorId,
          },
          select: { id: true, title: true, number: true },
        });
        if (
          rows.length !== ids.length ||
          !['on_hold', 'in_progress'].includes(currentJob.status)
        )
          throw new BadRequestException(
            'Start or take over review of each finding before quoting it.',
          );
        for (const line of items) {
          const f = rows.find((row) => row.id === line.source_id)!;
          line.source_label = 'Finding #' + f.number + ' - ' + f.title;
        }
      }
      if (currentJob.estimate?.revisions[0]?.status === 'sent')
        throw new BadRequestException(
          'Resolve the previous statement before sending another.',
        );
      let hasMechanicRevisionProposal = false;
      const latestRevisionMeta = currentJob.estimate?.revisions?.[0];
      if (
        !extra &&
        currentJob.status === 'on_hold' &&
        typeof tx.jobNote?.findFirst === 'function'
      ) {
        const lastRevisionAt = latestRevisionMeta?.created_at;
        const proposalNote = await tx.jobNote.findFirst({
          where: {
            repair_job_id: id,
            note: { startsWith: MECHANIC_PROPOSAL_PREFIX },
            ...(lastRevisionAt ? { created_at: { gt: lastRevisionAt } } : {}),
          },
          select: { id: true },
        });
        hasMechanicRevisionProposal = Boolean(proposalNote);
        if (
          proposalNote &&
          (await tx.additionalFinding.findFirst({
            where: { repair_job_id: id, status: { in: unresolved } },
            select: { id: true },
          }))
        )
          throw new BadRequestException(
            'Review the active finding before preparing an additional quotation.',
          );
      }
      assertInspectionSubmittedForEstimate({
        ...currentJob,
        status: extra ? 'on_hold' : currentJob.status,
        hasMechanicRevisionProposal: !!extra || hasMechanicRevisionProposal,
      });

      const now = new Date();
      const existingStatements = currentJob.estimate
        ? await this.getEstimateStatements(tx, id)
        : null;
      const priorSummary = existingStatements?.revisions.length
        ? summarizeAllEstimateStatements(existingStatements.revisions)
        : null;
      const rolledLabor = (priorSummary?.approvedLabor ?? 0) + labor;
      const rolledParts = (priorSummary?.approvedParts ?? 0) + parts;
      const rolledTotal = rolledLabor + rolledParts;

      const saved = await tx.repairEstimate.upsert({
        where: { repair_job_id: id },
        create: {
          repair_job_id: id,
          description: dto.description,
          labor_amount: labor,
          parts_amount: parts,
          total_amount: total,
          status: 'sent',
          items: { create: items },
        },
        update: {
          description: dto.description,
          labor_amount: rolledLabor,
          parts_amount: rolledParts,
          total_amount: rolledTotal,
          status: 'sent',
          customer_decision_at: null,
        },
      });
      const previousRevisions = await tx.estimateRevision.count({
        where: { estimate_id: saved.id },
      });
      if (previousRevisions === 0) {
        await tx.estimateItem.deleteMany({ where: { estimate_id: saved.id } });
      }
      if (items.length)
        await tx.estimateItem.createMany({
          data: items.map((item) => ({ ...item, estimate_id: saved.id })),
        });
      const revision = await tx.estimateRevision.create({
        data: {
          estimate_id: saved.id,
          revision_number: previousRevisions + 1,
          description: dto.description,
          labor_amount: labor,
          parts_amount: parts,
          total_amount: total,
          status: 'sent',
          created_by: actorId,
          items: { create: items },
        },
        include: { items: true },
      });
      if (extra)
        await tx.additionalFinding.updateMany({
          where: { id: { in: ids } },
          data: {
            revision_id: revision.id,
            status: 'awaiting_customer',
            reviewer_id: actorId,
          },
        });
      const nextStatus = extra ? currentJob.status : 'awaiting_approval';
      const changed = await tx.repairJob.updateMany({
        where: { id, status: currentJob.status },
        data: { status: nextStatus, updated_at: now },
      });
      if (changed.count !== 1)
        throw new BadRequestException(
          'The repair job changed while sending the estimate. Refresh and try again.',
        );
      if (currentJob.status !== nextStatus) {
        await tx.jobStatusHistory.create({
          data: {
            repair_job_id: id,
            old_status: currentJob.status,
            new_status: 'awaiting_approval',
            changed_by: actorId,
            changed_at: now,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          action: 'estimate_sent',
          entity_type: 'repair_job',
          entity_id: id,
          details: JSON.stringify({
            total,
            old_status: currentJob.status,
            new_status: nextStatus,
            revision_id: revision.id,
          }),
          created_at: now,
        },
      });
      return {
        estimate: { ...saved, items, revisions: [revision] },
        jobNumber: currentJob.job_number,
        vehicleId: currentJob.vehicle_id,
      };
    });
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: result.vehicleId },
      select: { customer: { select: { user_id: true } } },
    });
    if (vehicle)
      await this.notify(
        vehicle.customer.user_id,
        'estimate_requested',
        `A repair estimate is ready for job ${result.jobNumber}.`,
      );
    this.realtime?.emit('estimates', 'estimate_sent', id);
    this.realtime?.emit('repair_jobs', 'estimate_sent', id);
    return result.estimate;
  }

  async decideEstimate(userId: string, id: string, dto: DecideEstimateDto) {
    const customer = await this.prisma.customer.findUnique({
      where: { user_id: userId },
    });
    const job = await this.prisma.repairJob.findUnique({
      where: { id },
      include: {
        estimate: true,
        vehicle: true,
        additional_findings: {
          where: { status: 'awaiting_customer' },
          select: { revision_id: true },
        },
      },
    });
    if (!customer || !job || job.vehicle.customer_id !== customer.id)
      throw new ForbiddenException('You do not have access to this repair job');
    if (
      !job.estimate ||
      !['sent', 'approved', 'rejected', 'deferred'].includes(
        job.estimate.status,
      )
    )
      throw new BadRequestException(
        'There is no pending estimate for this job',
      );
    if (
      job.status !== 'awaiting_approval' &&
      !(
        ['in_progress', 'on_hold'].includes(job.status) &&
        job.additional_findings?.length
      )
    )
      throw new BadRequestException(
        'Estimate decisions are only accepted while the repair is awaiting your approval',
      );
    const estimate = await this.prisma.$transaction(async (tx) => {
      await lockJob(tx, id);
      const { revisions } = await this.getEstimateStatements(tx, id);
      const latestRevision = revisions[revisions.length - 1];
      if (!latestRevision || latestRevision.status !== 'sent')
        throw new BadRequestException(
          'This quotation has already been resolved or is unavailable.',
        );
      const itemDecision =
        dto.decision === 'approved' ? 'approved' : 'rejected';
      const pendingItems = latestRevision.items.filter(
        (item: any) => !item.decision || item.decision === 'pending',
      );
      const targetItems =
        pendingItems.length > 0 ? pendingItems : latestRevision.items;
      const decidedAt = new Date();
      for (const item of targetItems) {
        if (item.decision === 'approved' && dto.decision === 'rejected') {
          continue;
        }
        await tx.estimateRevisionItem.update({
          where: { id: item.id },
          data: { decision: itemDecision, decision_at: decidedAt },
        });
        await tx.estimateItemDecision.create({
          data: {
            revision_item_id: item.id,
            decision: itemDecision,
            decided_by: userId,
          },
        });
      }
      const decidedIds = new Set(
        targetItems
          .filter(
            (i: any) =>
              !(i.decision === 'approved' && dto.decision === 'rejected'),
          )
          .map((i: any) => i.id),
      );
      const effectiveLatestItems = latestRevision.items.map((item: any) => ({
        ...item,
        decision: decidedIds.has(item.id) ? itemDecision : item.decision,
      }));
      const revSummary = this.summarizeRevisionDecisions(effectiveLatestItems);
      const effectiveRevisions = revisions.map((rev: any) =>
        rev.id === latestRevision.id
          ? { ...rev, items: effectiveLatestItems }
          : rev,
      );
      const allSummary = summarizeAllEstimateStatements(effectiveRevisions);
      const updated = await tx.repairEstimate.update({
        where: { repair_job_id: id },
        data: {
          status: revisions.some((r: any) => r.items?.length)
            ? allSummary.status
            : dto.decision,
          customer_decision_at: decidedAt,
          ...(revisions.some((r: any) => r.items?.length)
            ? {
                labor_amount: allSummary.approvedLabor,
                parts_amount: allSummary.approvedParts,
                total_amount: allSummary.approvedTotal,
              }
            : dto.decision === 'rejected'
              ? { labor_amount: 0, parts_amount: 0, total_amount: 0 }
              : {}),
        },
      });
      await tx.estimateRevision.update({
        where: { id: latestRevision.id },
        data: {
          status: latestRevision.items.length
            ? revSummary.status
            : dto.decision,
          customer_decision_at: decidedAt,
        },
      });
      await settle(tx, latestRevision.id, effectiveLatestItems);
      return updated;
    });
    this.realtime?.emit('repair_jobs', 'estimate_decided', id);
    await this.audit(userId, `estimate_${dto.decision}`, 'repair_job', id);
    await this.notifyActiveAdvisors(
      `Customer submitted a ${dto.decision} decision for repair job ${job.job_number}.`,
    );
    return estimate;
  }

  private summarizeRevisionDecisions(
    decisions: Array<{
      decision: string | null;
      item_type: string;
      quantity: unknown;
      unit_price: unknown;
    }>,
  ) {
    const hasPending = decisions.some(
      (entry) => !entry.decision || entry.decision === 'pending',
    );
    const approvedItems = decisions.filter(
      (entry) => entry.decision === 'approved',
    );
    const status = hasPending
      ? 'sent'
      : approvedItems.length > 0
        ? 'approved'
        : 'rejected';
    const approvedLabor = approvedItems
      .filter((entry) => entry.item_type === 'labor')
      .reduce(
        (sum, entry) => sum + Number(entry.quantity) * Number(entry.unit_price),
        0,
      );
    const approvedParts = approvedItems
      .filter((entry) => entry.item_type === 'part')
      .reduce(
        (sum, entry) => sum + Number(entry.quantity) * Number(entry.unit_price),
        0,
      );
    return {
      hasPending,
      status,
      approvedLabor,
      approvedParts,
      approvedTotal: approvedLabor + approvedParts,
    };
  }

  async decideEstimateItem(
    userId: string,
    id: string,
    dto: DecideEstimateItemDto,
  ) {
    const customer = await this.prisma.customer.findUnique({
      where: { user_id: userId },
    });
    const job = await this.prisma.repairJob.findUnique({
      where: { id },
      include: {
        estimate: true,
        vehicle: true,
        additional_findings: {
          where: { status: 'awaiting_customer' },
          select: { revision_id: true },
        },
      },
    });
    if (!customer || !job || job.vehicle.customer_id !== customer.id)
      throw new ForbiddenException('You do not have access to this repair job');
    if (!job.estimate)
      throw new BadRequestException('There is no estimate for this job');
    if (
      job.status !== 'awaiting_approval' &&
      !(
        ['in_progress', 'on_hold'].includes(job.status) &&
        job.additional_findings?.length
      )
    )
      throw new BadRequestException(
        'Estimate decisions are only accepted while the repair is awaiting your approval',
      );
    const result = await this.prisma.$transaction(async (tx) => {
      await lockJob(tx, id);
      const revision = await tx.estimateRevision.findFirst({
        where: { estimate_id: job.estimate!.id },
        orderBy: { revision_number: 'desc' },
        include: { items: true },
      });
      const item = revision?.items.find(
        (candidate) => candidate.id === dto.revision_item_id,
      );
      if (!revision || !item)
        throw new BadRequestException(
          'Decisions must reference an item in the current estimate revision',
        );
      if (revision.status !== 'sent')
        throw new BadRequestException(
          'The current estimate revision is not awaiting customer decisions',
        );
      if (
        job.additional_findings?.length &&
        item.decision &&
        item.decision !== 'pending'
      )
        throw new BadRequestException('This item already has a decision.');
      const decidedAt = new Date();
      await tx.estimateRevisionItem.update({
        where: { id: item.id },
        data: { decision: dto.decision, decision_at: decidedAt },
      });
      const history = await tx.estimateItemDecision.create({
        data: {
          revision_item_id: item.id,
          decision: dto.decision,
          decided_by: userId,
        },
      });
      const decisions = await tx.estimateRevisionItem.findMany({
        where: { revision_id: revision.id },
        select: {
          decision: true,
          source_id: true,
          item_type: true,
          quantity: true,
          unit_price: true,
        },
      });
      await settle(tx, revision.id, decisions);
      const revSummary = this.summarizeRevisionDecisions(decisions);
      await tx.estimateRevision.update({
        where: { id: revision.id },
        data: {
          status: revSummary.status,
          customer_decision_at: revSummary.hasPending ? null : decidedAt,
        },
      });
      const { revisions: rawRevisions } = await this.getEstimateStatements(
        tx,
        id,
      );
      const allRevisions = rawRevisions.map((rev: any) =>
        rev.id === revision.id ? { ...rev, items: decisions } : rev,
      );
      const allSummary = allRevisions.length
        ? summarizeAllEstimateStatements(allRevisions)
        : revSummary;
      await tx.repairEstimate.update({
        where: { id: job.estimate!.id },
        data: {
          status: allSummary.status,
          customer_decision_at: allSummary.hasPending ? null : decidedAt,
          ...(allSummary.hasPending
            ? {}
            : {
                labor_amount: allSummary.approvedLabor,
                parts_amount: allSummary.approvedParts,
                total_amount: allSummary.approvedTotal,
              }),
        },
      });
      return {
        history,
        hasPending: allSummary.hasPending,
        status: allSummary.status,
      };
    });
    this.realtime?.emit('repair_jobs', 'estimate_decided', id);
    await this.audit(
      userId,
      'estimate_item_decision_submitted',
      'repair_job',
      id,
      `${dto.revision_item_id}:${dto.decision}`,
    );
    if (!result.hasPending) {
      await this.notifyActiveAdvisors(
        `Customer finalized estimate response (${result.status}) for repair job ${job.job_number}.`,
      );
    }
    return result.history;
  }

  async submitEstimateDecisions(
    userId: string,
    id: string,
    dto: SubmitEstimateDecisionsDto,
  ) {
    const customer = await this.prisma.customer.findUnique({
      where: { user_id: userId },
    });
    const job = await this.prisma.repairJob.findUnique({
      where: { id },
      include: {
        estimate: true,
        vehicle: true,
        additional_findings: {
          where: { status: 'awaiting_customer' },
          select: { revision_id: true },
        },
      },
    });
    if (!customer || !job || job.vehicle.customer_id !== customer.id)
      throw new ForbiddenException('You do not have access to this repair job');
    if (!job.estimate)
      throw new BadRequestException('There is no estimate for this job');
    if (
      job.status !== 'awaiting_approval' &&
      !(
        ['in_progress', 'on_hold'].includes(job.status) &&
        job.additional_findings?.length
      )
    )
      throw new BadRequestException(
        'Estimate decisions are only accepted while the repair is awaiting your approval',
      );
    const result = await this.prisma.$transaction(async (tx) => {
      await lockJob(tx, id);
      const revision = await tx.estimateRevision.findFirst({
        where: { estimate_id: job.estimate!.id },
        orderBy: { revision_number: 'desc' },
        include: { items: true },
      });
      if (!revision)
        throw new BadRequestException('The estimate has no current revision');
      if (revision.status !== 'sent')
        throw new BadRequestException(
          'The current estimate revision is not awaiting customer decisions',
        );
      const itemMap = new Map(revision.items.map((item) => [item.id, item]));
      const decidedAt = new Date();
      for (const entry of dto.decisions) {
        const target = itemMap.get(entry.revision_item_id);
        if (!target) {
          throw new BadRequestException(
            'Decisions must reference items in the current estimate revision',
          );
        }
        if (
          job.additional_findings?.length &&
          target.decision &&
          target.decision !== 'pending'
        )
          throw new BadRequestException('This item already has a decision.');
        const lockedEarlierApproval =
          target.decision === 'approved' &&
          revision.revision_number > 1 &&
          target.decision_at &&
          new Date(target.decision_at).getTime() <
            new Date(revision.created_at).getTime();
        if (lockedEarlierApproval) continue;
        await tx.estimateRevisionItem.update({
          where: { id: target.id },
          data: { decision: entry.decision, decision_at: decidedAt },
        });
        await tx.estimateItemDecision.create({
          data: {
            revision_item_id: target.id,
            decision: entry.decision,
            decided_by: userId,
          },
        });
      }
      const decisions = await tx.estimateRevisionItem.findMany({
        where: { revision_id: revision.id },
        select: {
          decision: true,
          source_id: true,
          item_type: true,
          quantity: true,
          unit_price: true,
        },
      });
      await settle(tx, revision.id, decisions);
      const revSummary = this.summarizeRevisionDecisions(decisions);
      await tx.estimateRevision.update({
        where: { id: revision.id },
        data: {
          status: revSummary.status,
          customer_decision_at: revSummary.hasPending ? null : decidedAt,
        },
      });
      const { revisions: rawRevisions } = await this.getEstimateStatements(
        tx,
        id,
      );
      const allRevisions = rawRevisions.map((rev: any) =>
        rev.id === revision.id ? { ...rev, items: decisions } : rev,
      );
      const allSummary = allRevisions.length
        ? summarizeAllEstimateStatements(allRevisions)
        : revSummary;
      const estimate = await tx.repairEstimate.update({
        where: { id: job.estimate!.id },
        data: {
          status: allSummary.status,
          customer_decision_at: allSummary.hasPending ? null : decidedAt,
          ...(allSummary.hasPending
            ? {}
            : {
                labor_amount: allSummary.approvedLabor,
                parts_amount: allSummary.approvedParts,
                total_amount: allSummary.approvedTotal,
              }),
        },
      });
      return { estimate, summary: allSummary };
    });
    await this.audit(
      userId,
      'estimate_decisions_submitted',
      'repair_job',
      id,
      `${dto.decisions.length} items -> ${result.summary.status}`,
    );
    if (!result.summary.hasPending) {
      await this.notifyActiveAdvisors(
        `Customer submitted estimate response (${result.summary.status}) for repair job ${job.job_number}.`,
      );
    }
    this.realtime?.emit('repair_jobs', 'estimate_decided', id);
    return result.estimate;
  }

  private async notifyActiveAdvisors(message: string) {
    const advisors = await this.prisma.user.findMany({
      where: { role: 'service_advisor', is_active: true },
      select: { id: true },
    });
    if (advisors.length)
      await this.prisma.notification.createMany({
        data: advisors.map((advisor) => ({
          user_id: advisor.id,
          type: 'estimate_item_decision',
          message,
        })),
      });
  }

  async updateStatus(
    actorId: string,
    role: string,
    id: string,
    dto: UpdateRepairStatusDto,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      if (dto.status === 'in_progress' && role === 'mechanic')
        await lockSchedule(tx);
      await lockJob(tx, id);
      const job = await tx.repairJob.findUnique({ where: { id } });
      if (!job) throw new NotFoundException('Repair job not found');
      if (role === 'mechanic' && job.assigned_mechanic_id !== actorId)
        throw new ForbiddenException(
          'You can only update jobs assigned to you',
        );
      if (
        ['quality_check', 'ready_for_pickup', 'delivered'].includes(dto.status)
      )
        throw new ForbiddenException(
          'Quality inspection and pickup readiness require the dedicated final-inspection workflow; delivery must use the dedicated delivery action',
        );

      const returningToWork =
        ['completed_for_quality_check', 'quality_check'].includes(job.status) &&
        dto.status === 'in_progress';
      if (returningToWork) {
        assertCanReturnFromQualityCheck(role);
      }
      if (role === 'mechanic') {
        const allowedForMechanic =
          (job.status === 'scheduled' && dto.status === 'in_progress') ||
          (job.status === 'in_progress' &&
            ['completed_for_quality_check', 'on_hold'].includes(dto.status)) ||
          (job.status === 'on_hold' && dto.status === 'in_progress');
        if (!allowedForMechanic)
          throw new ForbiddenException(
            'Mechanics may only start, hold, resume, or submit their assigned repair for quality inspection',
          );
        if (dto.quality_check_notes !== undefined)
          throw new ForbiddenException(
            'Mechanics cannot enter independent quality-inspection results',
          );
      }

      if (['inspection', 'awaiting_approval', 'scheduled'].includes(dto.status))
        throw new BadRequestException(
          'Use check-in, send a quotation or assign a mechanic for this stage.',
        );
      const resuming = job.status === 'on_hold' && dto.status === 'in_progress';
      if (resuming || dto.status === 'completed_for_quality_check') {
        if (job.eta_review === 'pending') {
          const proposed = (await proposals(tx, [id])).get(id);
          if (!resuming)
            throw new BadRequestException(
              'The advisor must confirm the revised finish time before quality check.',
            );
          if (
            !proposed ||
            proposed.mechanicId !== job.assigned_mechanic_id ||
            proposed.state !== 'pending' ||
            Date.parse(proposed.at) <= Date.now()
          )
            throw new BadRequestException(
              'Submit a current revised time before resuming.',
            );
        }
        if (job.eta_review === 'required')
          throw new BadRequestException(
            'Reassess the completion time for approved additional work first.',
          );
        const open = await tx.additionalFinding.findFirst({
          where: {
            repair_job_id: id,
            status: { in: unresolved },
            ...(resuming ? { blocking: true } : {}),
          },
          select: { id: true },
        });
        if (open)
          throw new BadRequestException(
            'Resolve outstanding findings before proceeding.',
          );
      }
      if (dto.status === 'in_progress' && !returningToWork) {
        if (role !== 'mechanic')
          throw new ForbiddenException(
            'Only the assigned mechanic can start or resume work.',
          );
        if (
          !job.checked_in_at ||
          (!job.work_started_at && job.status === 'on_hold')
        )
          throw new BadRequestException(
            'Check in and assign approved work first.',
          );
        const scope = await this.getEstimateStatements(tx, id);
        const pendingExtra =
          resuming &&
          scope.hasPendingItems &&
          (await tx.additionalFinding.findFirst({
            where: {
              repair_job_id: id,
              revision_id: scope.latestRevision?.id,
              blocking: false,
              status: 'awaiting_customer',
            },
            select: { id: true },
          }));
        if (
          !scope.approvedItems.length ||
          (scope.hasPendingItems && !pendingExtra)
        )
          throw new BadRequestException(
            'Resolve the quotation before starting work.',
          );
        if (job.status === 'scheduled') {
          const review = (await proposals(tx, [id])).get(id);
          if (
            !review ||
            review.mechanicId !== actorId ||
            review.state === 'clarification' ||
            Date.parse(review.at) <= Date.now()
          )
            throw new BadRequestException(
              'Submit a current estimated completion time before starting repair.',
            );
        }
      }
      if (!transitions[job.status]?.includes(dto.status))
        throw new BadRequestException(
          `Cannot move a job from ${job.status} to ${dto.status}`,
        );

      const now = new Date();
      const data: any = { status: dto.status, updated_at: now };
      if (dto.inspection_findings !== undefined)
        data.inspection_findings = dto.inspection_findings.trim();
      if (dto.work_performed !== undefined)
        data.work_performed = dto.work_performed.trim();
      if (dto.quality_check_notes !== undefined)
        data.quality_check_notes = dto.quality_check_notes.trim();
      if (dto.status === 'in_progress' && !job.work_started_at)
        data.work_started_at = now;
      if (
        dto.status === 'completed_for_quality_check' ||
        dto.status === 'quality_check' ||
        dto.status === 'ready_for_pickup'
      )
        data.completed_at = now;
      if (dto.status === 'delivered') data.delivered_at = now;

      if (dto.status === 'completed_for_quality_check') {
        const summary = (dto.work_performed ?? job.work_performed ?? '').trim();
        if (summary.length < 10)
          throw new BadRequestException(
            'Add a meaningful work summary before submitting this repair for quality inspection',
          );
        const { approvedItems: approvedScope } =
          await this.getEstimateStatements(tx, id);
        const approvedItems = new Map<string, string>(
          approvedScope.map((item): [string, string] => [
            item.id,
            item.item_type,
          ]),
        );
        if (!approvedItems.size)
          throw new BadRequestException(
            'A current customer-approved estimate item is required before quality inspection',
          );
        const [parts, labor] = await Promise.all([
          tx.repairPartUsed.findMany({
            where: { repair_job_id: id },
            select: { estimate_revision_item_id: true },
          }),
          tx.repairLaborEntry.findMany({
            where: { repair_job_id: id },
            select: { estimate_revision_item_id: true },
          }),
        ]);
        const partsAreInCurrentScope = parts.every(
          (entry) =>
            approvedItems.get(entry.estimate_revision_item_id ?? '') === 'part',
        );
        const laborIsInCurrentScope = labor.every(
          (entry) =>
            approvedItems.get(entry.estimate_revision_item_id ?? '') ===
            'labor',
        );
        if (!partsAreInCurrentScope || !laborIsInCurrentScope)
          throw new BadRequestException(
            'Every documented part and labor entry must reference an approved item in the current estimate revision',
          );
        const findings = await tx.additionalFinding.findMany({
          where: {
            repair_job_id: id,
            status: { in: ['approved', 'partial', 'cleared', 'verified'] },
          },
          select: {
            id: true,
            revision: {
              select: {
                items: {
                  where: { decision: 'approved' },
                  select: { id: true, source_id: true },
                },
              },
            },
          },
        });
        const logged = new Set(
          [...parts, ...labor].map((row) => row.estimate_revision_item_id),
        );
        const approvedFindings = findings.filter((f) =>
          f.revision?.items.some((i) => !i.source_id || i.source_id === f.id),
        );
        if (
          approvedFindings.some((f) =>
            f.revision?.items.some((i) => !logged.has(i.id)),
          )
        )
          throw new BadRequestException(
            'Record each approved additional part and labor item before quality check.',
          );
        if (approvedFindings.length)
          await tx.additionalFinding.updateMany({
            where: { id: { in: approvedFindings.map((f) => f.id) } },
            data: { status: 'completed' },
          });
        const hasCurrentScopeRecord = parts.length > 0 || labor.length > 0;
        if (!hasCurrentScopeRecord && summary.length < 25)
          throw new BadRequestException(
            'If no parts or labor were required, provide a justified completion summary of at least 25 characters',
          );
      }

      const updateResult = await tx.repairJob.updateMany({
        where: {
          id,
          status: job.status,
          ...(role === 'mechanic' ? { assigned_mechanic_id: actorId } : {}),
        },
        data,
      });
      if (updateResult.count !== 1)
        throw new BadRequestException(
          'The repair job changed while processing this update. Refresh and try again.',
        );
      const history = await tx.jobStatusHistory.create({
        data: {
          repair_job_id: id,
          old_status: job.status,
          new_status: dto.status,
          changed_by: actorId,
          changed_at: now,
        },
      });
      const returnReason = dto.reason?.trim();
      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          action: returningToWork
            ? 'repair_returned_to_work'
            : 'repair_status_changed',
          entity_type: 'repair_job',
          entity_id: id,
          details: JSON.stringify({
            old_status: job.status,
            new_status: dto.status,
            status_history_id: history.id,
            ...(returnReason ? { reason: returnReason } : {}),
          }),
          created_at: now,
        },
      });
      if (returningToWork) {
        await tx.qualityInspectionAttempt.deleteMany({
          where: { repair_job_id: id, status: 'draft' },
        });
        await tx.jobNote.create({
          data: {
            repair_job_id: id,
            author_id: actorId,
            note: returnReason
              ? `Returned to mechanic by advisor: ${returnReason}`
              : 'Returned to mechanic by advisor: Additional work or verification requested before final inspection.',
            visibility: 'internal',
            created_at: now,
          },
        });
      }
      if (dto.status === 'cancelled') {
        await tx.appointment.updateMany({
          where: {
            id: job.appointment_id,
            status: { in: ['requested', 'confirmed'] },
          },
          data: { status: 'cancelled', updated_at: now },
        });
      }
      const updated = await tx.repairJob.findUnique({
        where: { id },
        include: fullJobInclude,
      });
      if (!updated) throw new NotFoundException('Repair job not found');
      return { job, updated, returningToWork, returnReason };
    });
    this.realtime?.emit(
      'repair_jobs',
      result.returningToWork
        ? 'repair_returned_to_work'
        : 'repair_status_changed',
      id,
    );
    const customer = await this.prisma.customer.findFirst({
      where: { vehicles: { some: { id: result.job.vehicle_id } } },
      select: { user_id: true },
    });
    if (customer)
      await this.notify(
        customer.user_id,
        'repair_status',
        `Repair job ${result.job.job_number} is now ${dto.status.replaceAll('_', ' ')}.`,
      );
    if (role === 'mechanic' && dto.status !== 'completed_for_quality_check') {
      await this.notifications?.notifyRoles(
        ['service_advisor', 'admin'],
        'repair_status',
        result.job.job_number +
          ' is now ' +
          dto.status.replaceAll('_', ' ') +
          '.',
      );
    }
    if (result.returningToWork && result.job.assigned_mechanic_id)
      await this.notify(
        result.job.assigned_mechanic_id,
        'repair_returned_to_work',
        result.returnReason
          ? `Repair job ${result.job.job_number} was returned to you: ${result.returnReason}`
          : `Repair job ${result.job.job_number} was returned to you for additional work.`,
      );
    if (dto.status === 'completed_for_quality_check') {
      const assignedInspectorName =
        result.updated.assigned_inspector?.name || 'Unassigned';
      if (this.notifications) {
        await this.notifications
          .notifyRoles(
            ['service_advisor', 'admin'],
            'quality_check_ready',
            `Repair job ${result.job.job_number} completed by mechanic and queued for Final QC (Inspector: ${assignedInspectorName}).`,
            `Final QC Ready — ${result.job.job_number}`,
          )
          .catch(() => undefined);
      }
      if (result.job.assigned_inspector_id) {
        await this.notify(
          result.job.assigned_inspector_id,
          'quality_check_ready',
          `Repair job ${result.job.job_number} is ready for your Final QC inspection.`,
        );
      }
    }
    return result.updated;
  }

  async updateDocumentation(
    actorId: string,
    role: string,
    id: string,
    dto: UpdateRepairDocumentationDto,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const job = await tx.repairJob.findUnique({ where: { id } });
      if (!job) throw new NotFoundException('Repair job not found');
      if (role === 'mechanic' && job.assigned_mechanic_id !== actorId)
        throw new ForbiddenException(
          'You can only document jobs assigned to you',
        );
      if (role === 'mechanic' && job.status !== 'in_progress')
        throw new ForbiddenException(
          'Mechanics can edit work documentation only while the repair is in progress; an authorized return-to-work is required after submission',
        );
      if (role === 'mechanic' && dto.quality_check_notes !== undefined)
        throw new ForbiddenException(
          'Only quality-inspection staff may record quality-check results',
        );

      const scope =
        dto.parts_used?.length || dto.labor_entries?.length
          ? await this.getEstimateStatements(tx, id)
          : null;
      if (
        (dto.parts_used?.length || dto.labor_entries?.length) &&
        !scope?.latestRevision
      )
        throw new BadRequestException(
          'An estimate revision is required before documenting work',
        );
      const approved = new Map(
        (scope?.approvedItems ?? []).map((item) => [item.id, item.item_type]),
      );
      for (const part of dto.parts_used ?? []) {
        if (approved.get(part.estimate_revision_item_id) !== 'part')
          throw new ForbiddenException(
            'Parts can only be documented against approved part items in the current estimate revision',
          );
      }
      for (const labor of dto.labor_entries ?? []) {
        const description = labor.description.trim();
        if (
          description.length < 8 ||
          ['labor', 'workshop labor', 'general labor'].includes(
            description.toLowerCase(),
          )
        )
          throw new BadRequestException(
            'Provide a meaningful description of the labor performed',
          );
        if (approved.get(labor.estimate_revision_item_id) !== 'labor')
          throw new ForbiddenException(
            'Labor can only be documented against approved labor items in the current estimate revision',
          );
      }

      const now = new Date();
      const data: any = { updated_at: now };
      if (dto.inspection_findings !== undefined)
        data.inspection_findings = dto.inspection_findings.trim();
      if (dto.work_performed !== undefined)
        data.work_performed = dto.work_performed.trim();
      if (dto.quality_check_notes !== undefined)
        data.quality_check_notes = dto.quality_check_notes.trim();
      const updateResult = await tx.repairJob.updateMany({
        where: {
          id,
          ...(role === 'mechanic'
            ? { status: 'in_progress', assigned_mechanic_id: actorId }
            : {}),
        },
        data,
      });
      if (updateResult.count !== 1)
        throw new ForbiddenException(
          'The job is no longer available for this documentation update',
        );

      if (dto.parts_used?.length)
        await tx.repairPartUsed.createMany({
          data: dto.parts_used.map((part) => ({
            estimate_revision_item_id: part.estimate_revision_item_id,
            part_name: part.part_name,
            part_number: part.part_number,
            quantity: part.quantity,
            notes: part.notes,
            repair_job_id: id,
            created_by: actorId,
            created_at: now,
          })),
        });
      if (dto.labor_entries?.length)
        await tx.repairLaborEntry.createMany({
          data: dto.labor_entries.map((entry) => ({
            estimate_revision_item_id: entry.estimate_revision_item_id,
            description: entry.description,
            minutes_worked: entry.minutes_worked,
            notes: entry.notes,
            repair_job_id: id,
            created_by: actorId,
            created_at: now,
          })),
        });
      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          action: 'repair_documentation_updated',
          entity_type: 'repair_job',
          entity_id: id,
          details: JSON.stringify({
            changed_fields: Object.keys(data).filter(
              (field) => field !== 'updated_at',
            ),
            previous_work_performed:
              dto.work_performed !== undefined ? job.work_performed : undefined,
            work_performed:
              dto.work_performed !== undefined
                ? dto.work_performed.trim()
                : undefined,
            parts_added: dto.parts_used?.length ?? 0,
            labor_added: dto.labor_entries?.length ?? 0,
            estimate_item_ids: [
              ...(dto.parts_used ?? []).map(
                (entry) => entry.estimate_revision_item_id,
              ),
              ...(dto.labor_entries ?? []).map(
                (entry) => entry.estimate_revision_item_id,
              ),
            ],
          }),
          created_at: now,
        },
      });
      return tx.repairJob.findUnique({
        where: { id },
        include: fullJobInclude,
      });
    });
    this.realtime?.emit('repair_jobs', 'repair_documentation_updated', id);
    return updated;
  }

  async addNote(
    actorId: string,
    role: string,
    id: string,
    dto: CreateJobNoteDto,
  ) {
    const noteText = dto.note.trim();
    if (
      noteText.startsWith(MECHANIC_PROPOSAL_PREFIX) &&
      (role !== 'mechanic' || dto.visibility !== 'internal')
    )
      throw new BadRequestException(
        'Additional work must be submitted privately by the assigned mechanic.',
      );
    if (!noteText) throw new BadRequestException('A note cannot be empty');
    const created = await this.prisma.$transaction(async (tx) => {
      const job = await tx.repairJob.findUnique({ where: { id } });
      if (!job) throw new NotFoundException('Repair job not found');
      if (role === 'mechanic' && job.assigned_mechanic_id !== actorId)
        throw new ForbiddenException(
          'You can only add notes to jobs assigned to you',
        );
      const now = new Date();
      const visibility = dto.visibility ?? 'customer';
      const noteRow = await tx.jobNote.create({
        data: {
          repair_job_id: id,
          author_id: actorId,
          note: noteText,
          visibility,
          created_at: now,
        },
        include: { author: { select: { id: true, name: true, role: true } } },
      });
      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          action: 'repair_note_added',
          entity_type: 'repair_job',
          entity_id: id,
          details: JSON.stringify({ note_id: noteRow.id, visibility }),
          created_at: now,
        },
      });
      return { noteRow, job, visibility };
    });
    this.realtime?.emit('repair_jobs', 'repair_note_added', id);
    if (noteText.startsWith(MECHANIC_PROPOSAL_PREFIX)) {
      const summary = noteText.replace(MECHANIC_PROPOSAL_PREFIX, '').trim();
      await this.notifyActiveAdvisors(
        `Mechanic proposed additional work / delay on ${created.job.job_number}: ${summary.slice(0, 120)}`,
      );
      if (created.job.assigned_inspector_id) {
        await this.notify(
          created.job.assigned_inspector_id,
          'repair_message',
          `Mechanic proposed additional work on ${created.job.job_number}: ${summary.slice(0, 120)}`,
        );
      }
    }
    if (created.visibility === 'customer') {
      const customer = await this.prisma.customer.findFirst({
        where: { vehicles: { some: { id: created.job.vehicle_id } } },
        select: { user_id: true },
      });
      if (customer) {
        await this.notify(
          customer.user_id,
          'repair_message',
          `New workshop update on ${created.job.job_number}: ${noteText.slice(0, 120)}`,
        );
      }
    }
    return created.noteRow;
  }
}
