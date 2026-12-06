import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  AssignInspectorDto,
  AssignRepairJobDto,
  CreateJobNoteDto,
  CreateRepairJobDto,
  SaveInspectionReportDto,
  UpdateRepairDocumentationDto,
  UpdateRepairStatusDto,
} from './dto/repair-job.dto.js';
import {
  CreateEstimateDto,
  DecideEstimateDto,
  ESTIMATE_SOURCE_TYPES,
} from './dto/estimate.dto.js';

export const transitions: Record<string, string[]> = {
  received: ['inspection', 'cancelled'],
  inspection: ['awaiting_approval', 'on_hold'],
  awaiting_approval: ['scheduled', 'on_hold'],
  scheduled: ['in_progress', 'on_hold'],
  in_progress: ['quality_check', 'on_hold'],
  quality_check: ['ready_for_pickup', 'in_progress'],
  ready_for_pickup: ['delivered'],
  on_hold: ['inspection', 'awaiting_approval', 'in_progress', 'cancelled'],
  delivered: [],
  cancelled: [],
};
const fullJobInclude = {
  vehicle: true,
  appointment: { include: { service: true } },
  assigned_mechanic: { select: { id: true, name: true, email: true } },
  assigned_inspector: {
    select: { id: true, name: true, email: true, role: true },
  },
  estimate: {
    include: {
      items: true,
      revisions: {
        include: { items: true },
        orderBy: { revision_number: 'asc' as const },
      },
    },
  },
  parts_used: { orderBy: { created_at: 'asc' as const } },
  labor_entries: { orderBy: { created_at: 'asc' as const } },
  notes: {
    where: { visibility: 'customer' },
    orderBy: { created_at: 'asc' as const },
  },
  status_history: { orderBy: { changed_at: 'asc' as const } },
};
const inspectionReportInclude = {
  findings: { orderBy: { created_at: 'asc' as const } },
  submitter: { select: { id: true, name: true, email: true } },
};

@Injectable()
export class RepairJobService {
  constructor(private readonly prisma: PrismaService) {}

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
  }

  private async notify(userId: string, type: string, message: string) {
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
    if (dto.assigned_mechanic_id) {
      const mechanic = await this.prisma.user.findUnique({
        where: { id: dto.assigned_mechanic_id },
      });
      if (!mechanic || mechanic.role !== 'mechanic' || !mechanic.is_active)
        throw new BadRequestException(
          'Assigned user must be an active mechanic',
        );
    }
    const year = new Date().getFullYear();
    const count = await this.prisma.repairJob.count({
      where: { created_at: { gte: new Date(`${year}-01-01T00:00:00.000Z`) } },
    });
    const job = await this.prisma.$transaction(async (tx) => {
      const created = await tx.repairJob.create({
        data: {
          job_number: `SF-${year}-${String(count + 1).padStart(4, '0')}`,
          appointment_id: appointment.id,
          vehicle_id: appointment.vehicle_id,
          assigned_mechanic_id: dto.assigned_mechanic_id,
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
          details: created.job_number,
        },
      });
      return created;
    });
    return job;
  }

  async listForCustomer(userId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { user_id: userId },
    });
    if (!customer) throw new ForbiddenException('Customer profile not found');
    return this.prisma.repairJob.findMany({
      where: { vehicle: { customer_id: customer.id } },
      include: fullJobInclude,
      orderBy: { created_at: 'desc' },
    });
  }

  async getForCustomer(userId: string, id: string) {
    const jobs = await this.listForCustomer(userId);
    const job = jobs.find((item) => item.id === id);
    if (!job) throw new NotFoundException('Repair job not found');
    return job;
  }

  async listAssigned(mechanicId: string) {
    return this.prisma.repairJob.findMany({
      where: { assigned_mechanic_id: mechanicId },
      include: { ...fullJobInclude, notes: true },
      orderBy: { created_at: 'desc' },
    });
  }

  async listInspectorAssigned(inspectorId: string) {
    return this.prisma.repairJob.findMany({
      where: { assigned_inspector_id: inspectorId },
      include: { ...fullJobInclude, notes: true },
      orderBy: { created_at: 'desc' },
    });
  }

  async listForStaff() {
    return this.prisma.repairJob.findMany({
      include: {
        vehicle: true,
        appointment: {
          include: {
            customer: {
              include: { user: { select: { name: true, email: true } } },
            },
            service: true,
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
        notes: true,
        status_history: { orderBy: { changed_at: 'asc' } },
      },
      orderBy: { created_at: 'desc' },
    });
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

  async assign(actorId: string, id: string, dto: AssignRepairJobDto) {
    const [job, mechanic] = await Promise.all([
      this.prisma.repairJob.findUnique({ where: { id } }),
      this.prisma.user.findUnique({ where: { id: dto.mechanic_id } }),
    ]);
    if (!job) throw new NotFoundException('Repair job not found');
    if (!mechanic || mechanic.role !== 'mechanic' || !mechanic.is_active)
      throw new BadRequestException('Assigned user must be an active mechanic');
    const updated = await this.prisma.repairJob.update({
      where: { id },
      data: { assigned_mechanic_id: mechanic.id },
      include: fullJobInclude,
    });
    await this.audit(
      actorId,
      'mechanic_assigned',
      'repair_job',
      id,
      mechanic.name,
    );
    await this.notify(
      mechanic.id,
      'job_assigned',
      `Repair job ${updated.job_number} was assigned to you.`,
    );
    return updated;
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
    const previousInspectorId = job.assigned_inspector_id;
    const updated = await this.prisma.repairJob.update({
      where: { id },
      data: { assigned_inspector_id: inspector.id },
      include: fullJobInclude,
    });
    await this.audit(
      actorId,
      previousInspectorId ? 'inspector_reassigned' : 'inspector_assigned',
      'repair_job',
      id,
      JSON.stringify({
        previous_inspector_id: previousInspectorId,
        inspector_id: inspector.id,
      }),
    );
    await this.notify(
      inspector.id,
      'inspection_job_assigned',
      `Inspection responsibility was assigned for repair job ${updated.job_number}.`,
    );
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
      include: { inspection_report: { include: inspectionReportInclude } },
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
    return job.inspection_report;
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
    const report = await this.prisma.$transaction(async (tx) => {
      const created = await tx.inspectionReport.create({
        data: {
          repair_job_id: jobId,
          findings: {
            create: dto.findings.map(({ id: _id, ...finding }) => finding),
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
    const report = await this.prisma.$transaction(async (tx) => {
      for (const finding of dto.findings) {
        const { id, ...data } = finding;
        if (id) {
          const existing = await tx.inspectionFinding.findFirst({
            where: { id, inspection_report_id: reportId },
          });
          if (!existing)
            throw new BadRequestException(
              'A finding does not belong to this inspection report',
            );
          await tx.inspectionFinding.update({ where: { id }, data });
        } else {
          await tx.inspectionFinding.create({
            data: { ...data, inspection_report_id: reportId },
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

  async submitInspectionReport(actorId: string, jobId: string) {
    const job = await this.assertAssignedInspector(actorId, jobId);
    if (!job.inspection_report)
      throw new NotFoundException('Inspection report draft not found');
    if (job.inspection_report.status !== 'draft')
      throw new BadRequestException(
        'Inspection report has already been submitted',
      );
    if (!job.inspection_report.findings?.length)
      throw new BadRequestException(
        'At least one inspection finding is required before submission',
      );
    const submitted = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.inspectionReport.updateMany({
        where: { id: job.inspection_report!.id, status: 'draft' },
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
    return submitted;
  }

  async checkIn(actorId: string, id: string) {
    const job = await this.prisma.repairJob.findUnique({ where: { id } });
    if (!job) throw new NotFoundException('Repair job not found');
    if (job.status !== 'received')
      throw new BadRequestException(
        'Only received repair jobs can be checked in',
      );
    if (job.checked_in_at)
      throw new BadRequestException('This vehicle has already been checked in');
    const updated = await this.prisma.$transaction(async (tx) => {
      const checkedIn = await tx.repairJob.update({
        where: { id },
        data: { checked_in_at: new Date(), checked_in_by: actorId },
        include: fullJobInclude,
      });
      await tx.auditLog.create({
        data: {
          actor_id: actorId,
          action: 'vehicle_checked_in',
          entity_type: 'repair_job',
          entity_id: id,
          details: checkedIn.job_number,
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
    return updated;
  }

  async completeDelivery(actorId: string, id: string) {
    const job = await this.prisma.repairJob.findUnique({ where: { id } });
    if (!job) throw new NotFoundException('Repair job not found');
    if (job.status !== 'ready_for_pickup')
      throw new BadRequestException(
        'Only jobs ready for pickup can be delivered',
      );
    const updated = await this.prisma.repairJob.update({
      where: { id },
      data: {
        status: 'delivered',
        delivered_at: new Date(),
        status_history: {
          create: {
            old_status: job.status,
            new_status: 'delivered',
            changed_by: actorId,
          },
        },
      },
      include: fullJobInclude,
    });
    await this.audit(
      actorId,
      'vehicle_delivered',
      'repair_job',
      id,
      updated.job_number,
    );
    const customer = await this.prisma.customer.findFirst({
      where: { vehicles: { some: { id: job.vehicle_id } } },
      select: { user_id: true },
    });
    if (customer)
      await this.notify(
        customer.user_id,
        'repair_status',
        `Repair job ${job.job_number} has been delivered and added to your service history.`,
      );
    return updated;
  }

  private async validateEstimateSources(
    jobId: string,
    serviceId: string,
    items: CreateEstimateDto['items'],
  ) {
    for (const item of items ?? []) {
      if (!ESTIMATE_SOURCE_TYPES.includes(item.source_type))
        throw new BadRequestException('Every estimate item must have a valid source');
      if (!item.source_label?.trim())
        throw new BadRequestException('Every estimate item must describe its source');
      if (item.source_type === 'requested_service') {
        if (item.source_id !== serviceId)
          throw new BadRequestException(
            'Requested-service estimate items must reference the service requested for this repair job',
          );
      } else if (item.source_type === 'inspection_finding') {
        if (!item.source_id)
          throw new BadRequestException('Inspection-finding estimate items require a finding reference');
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

  async createEstimate(actorId: string, id: string, dto: CreateEstimateDto) {
    const job = await this.prisma.repairJob.findUnique({
      where: { id },
      include: { appointment: { include: { service: true } } },
    });
    if (!job) throw new NotFoundException('Repair job not found');
    if (['delivered', 'cancelled'].includes(job.status))
      throw new BadRequestException(
        'A closed repair job cannot receive an estimate',
      );
    const items = dto.items ?? [];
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
    const estimate = await this.prisma.$transaction(async (tx) => {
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
          labor_amount: labor,
          parts_amount: parts,
          total_amount: total,
          status: 'sent',
          customer_decision_at: null,
        },
      });
      await tx.estimateItem.deleteMany({ where: { estimate_id: saved.id } });
      if (items.length)
        await tx.estimateItem.createMany({
          data: items.map((item) => ({ ...item, estimate_id: saved.id })),
        });
      const previousRevisions = await tx.estimateRevision.count({
        where: { estimate_id: saved.id },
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
      return { ...saved, items, revisions: [revision] };
    });
    await this.audit(actorId, 'estimate_sent', 'repair_job', id, String(total));
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: job.vehicle_id },
      select: { customer: { select: { user_id: true } } },
    });
    if (vehicle)
      await this.notify(
        vehicle.customer.user_id,
        'estimate_requested',
        `A repair estimate is ready for job ${job.job_number}.`,
      );
    return estimate;
  }

  async decideEstimate(userId: string, id: string, dto: DecideEstimateDto) {
    const customer = await this.prisma.customer.findUnique({
      where: { user_id: userId },
    });
    const job = await this.prisma.repairJob.findUnique({
      where: { id },
      include: { estimate: true, vehicle: true },
    });
    if (!customer || !job || job.vehicle.customer_id !== customer.id)
      throw new ForbiddenException('You do not have access to this repair job');
    if (!job.estimate || job.estimate.status !== 'sent')
      throw new BadRequestException(
        'There is no pending estimate for this job',
      );
    const estimate = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.repairEstimate.update({
        where: { repair_job_id: id },
        data: { status: dto.decision, customer_decision_at: new Date() },
      });
      const latestRevision = await tx.estimateRevision.findFirst({
        where: { estimate_id: updated.id },
        orderBy: { revision_number: 'desc' },
      });
      if (latestRevision)
        await tx.estimateRevision.update({
          where: { id: latestRevision.id },
          data: { status: dto.decision, customer_decision_at: updated.customer_decision_at },
        });
      return updated;
    });
    await this.audit(userId, `estimate_${dto.decision}`, 'repair_job', id);
    return estimate;
  }

  async updateStatus(
    actorId: string,
    role: string,
    id: string,
    dto: UpdateRepairStatusDto,
  ) {
    const job = await this.prisma.repairJob.findUnique({ where: { id } });
    if (!job) throw new NotFoundException('Repair job not found');
    if (role === 'mechanic' && job.assigned_mechanic_id !== actorId)
      throw new ForbiddenException('You can only update jobs assigned to you');
    if (role === 'mechanic' && dto.status === 'delivered')
      throw new ForbiddenException(
        'Only an advisor can complete vehicle delivery',
      );
    if (dto.status === 'scheduled') {
      const estimate = await this.prisma.repairEstimate.findUnique({
        where: { repair_job_id: id },
        include: {
          revisions: {
            orderBy: { revision_number: 'desc' },
            take: 1,
          },
        },
      });
      const currentRevision = estimate?.revisions[0];
      if (
        !estimate ||
        estimate.status !== 'approved' ||
        !currentRevision ||
        currentRevision.status !== 'approved'
      )
        throw new BadRequestException(
          'Customer approval is required for the current estimate revision before scheduling this repair',
        );
    }
    if (!transitions[job.status]?.includes(dto.status))
      throw new BadRequestException(
        `Cannot move a job from ${job.status} to ${dto.status}`,
      );
    const now = new Date();
    const data: any = { status: dto.status };
    if (dto.inspection_findings !== undefined)
      data.inspection_findings = dto.inspection_findings;
    if (dto.work_performed !== undefined)
      data.work_performed = dto.work_performed;
    if (dto.quality_check_notes !== undefined)
      data.quality_check_notes = dto.quality_check_notes;
    if (dto.status === 'in_progress' && !job.work_started_at)
      data.work_started_at = now;
    if (dto.status === 'quality_check' || dto.status === 'ready_for_pickup')
      data.completed_at = now;
    if (dto.status === 'delivered') data.delivered_at = now;
    const updated = await this.prisma.repairJob.update({
      where: { id },
      data: {
        ...data,
        status_history: {
          create: {
            old_status: job.status,
            new_status: dto.status,
            changed_by: actorId,
          },
        },
      },
      include: fullJobInclude,
    });
    await this.audit(
      actorId,
      'repair_status_changed',
      'repair_job',
      id,
      `${job.status}->${dto.status}`,
    );
    const customer = await this.prisma.customer.findFirst({
      where: { vehicles: { some: { id: job.vehicle_id } } },
      select: { user_id: true },
    });
    if (customer)
      await this.notify(
        customer.user_id,
        'repair_status',
        `Repair job ${job.job_number} is now ${dto.status.replaceAll('_', ' ')}.`,
      );
    return updated;
  }

  async updateDocumentation(
    actorId: string,
    role: string,
    id: string,
    dto: UpdateRepairDocumentationDto,
  ) {
    const job = await this.prisma.repairJob.findUnique({ where: { id } });
    if (!job) throw new NotFoundException('Repair job not found');
    if (role === 'mechanic' && job.assigned_mechanic_id !== actorId)
      throw new ForbiddenException(
        'You can only document jobs assigned to you',
      );
    const updated = await this.prisma.$transaction(async (tx) => {
      const data: any = {};
      if (dto.inspection_findings !== undefined)
        data.inspection_findings = dto.inspection_findings;
      if (dto.work_performed !== undefined)
        data.work_performed = dto.work_performed;
      if (dto.quality_check_notes !== undefined)
        data.quality_check_notes = dto.quality_check_notes;
      await tx.repairJob.update({ where: { id }, data });
      if (dto.parts_used !== undefined) {
        await tx.repairPartUsed.deleteMany({ where: { repair_job_id: id } });
        if (dto.parts_used.length)
          await tx.repairPartUsed.createMany({
            data: dto.parts_used.map((part) => ({
              ...part,
              repair_job_id: id,
              created_by: actorId,
            })),
          });
      }
      if (dto.labor_entries !== undefined) {
        await tx.repairLaborEntry.deleteMany({ where: { repair_job_id: id } });
        if (dto.labor_entries.length)
          await tx.repairLaborEntry.createMany({
            data: dto.labor_entries.map((entry) => ({
              ...entry,
              repair_job_id: id,
              created_by: actorId,
            })),
          });
      }
      return tx.repairJob.findUnique({
        where: { id },
        include: fullJobInclude,
      });
    });
    await this.audit(actorId, 'repair_documentation_updated', 'repair_job', id);
    return updated;
  }

  async addNote(
    actorId: string,
    role: string,
    id: string,
    dto: CreateJobNoteDto,
  ) {
    const job = await this.prisma.repairJob.findUnique({ where: { id } });
    if (!job) throw new NotFoundException('Repair job not found');
    if (role === 'mechanic' && job.assigned_mechanic_id !== actorId)
      throw new ForbiddenException(
        'You can only add notes to jobs assigned to you',
      );
    const created = await this.prisma.jobNote.create({
      data: {
        repair_job_id: id,
        author_id: actorId,
        note: dto.note,
        visibility:
          role === 'mechanic'
            ? (dto.visibility ?? 'customer')
            : (dto.visibility ?? 'customer'),
      },
      include: { author: { select: { name: true, role: true } } },
    });
    await this.audit(
      actorId,
      'repair_note_added',
      'repair_job',
      id,
      dto.visibility ?? 'customer',
    );
    return created;
  }
}
