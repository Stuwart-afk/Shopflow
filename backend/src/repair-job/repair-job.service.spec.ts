import { describe, expect, it, vi } from 'vitest';
import { RepairJobService, transitions } from './repair-job.service.js';

describe('repair status transitions', () => {
  it('allows the normal inspection-to-approval flow', () => {
    expect(transitions.inspection).toContain('awaiting_approval');
    expect(transitions.awaiting_approval).toContain('scheduled');
    expect(transitions.scheduled).toContain('in_progress');
    expect(transitions.in_progress).toContain('completed_for_quality_check');
  });

  it('does not allow mechanics to skip approval scheduling', () => {
    expect(transitions.inspection).not.toContain('scheduled');
    expect(transitions.awaiting_approval).not.toContain('in_progress');
  });

  it('does not allow closed jobs to move again', () => {
    expect(transitions.delivered).toEqual([]);
    expect(transitions.cancelled).toEqual([]);
  });
});

function makePhase13WorkflowHarness(options: any = {}) {
  const job = {
    id: 'job-1',
    job_number: 'SF-2026-0001',
    vehicle_id: 'vehicle-1',
    status: options.status ?? 'received',
    checked_in_at: options.checked_in_at ?? null,
    assigned_mechanic_id: options.assigned_mechanic_id ?? 'mechanic-1',
    appointment: { service_id: 'service-1', service: { id: 'service-1' } },
  };
  const checkedInJob = { ...job, status: 'inspection', checked_in_at: new Date() };
  const tx: any = {
    $queryRaw: vi.fn(),
    repairJob: {
      findUnique: vi.fn()
        .mockResolvedValueOnce(job)
        .mockResolvedValue(checkedInJob),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    jobStatusHistory: { create: vi.fn().mockResolvedValue({ id: 'history-1' }) },
    auditLog: { create: vi.fn().mockResolvedValue({ id: 'audit-1' }) },
    repairEstimate: {
      upsert: vi.fn().mockResolvedValue({ id: 'estimate-1', status: 'sent' }),
    },
    estimateItem: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    estimateRevision: {
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockResolvedValue({ id: 'revision-1', items: [] }),
    },
  };
  const prisma: any = {
    $transaction: vi.fn((callback: any) => callback(tx)),
    notification: { create: vi.fn().mockResolvedValue({}) },
    vehicle: {
      findUnique: vi.fn().mockResolvedValue({ customer: { user_id: 'customer-1' } }),
    },
    repairJob: { findUnique: vi.fn().mockResolvedValue(job) },
    inspectionFinding: { findFirst: vi.fn() },
  };
  return { service: new RepairJobService(prisma), prisma, tx, job };
}

describe('Phase 13 transactional intake and estimate workflow', () => {
  it('checks in a received vehicle and records inspection history and audit context', async () => {
    const { service, tx, prisma } = makePhase13WorkflowHarness();

    const result = await service.checkIn('advisor-1', 'job-1');

    expect(result.status).toBe('inspection');
    expect(tx.repairJob.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'job-1', status: 'received', checked_in_at: null },
      data: expect.objectContaining({ status: 'inspection', checked_in_by: 'advisor-1' }),
    }));
    expect(tx.jobStatusHistory.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        old_status: 'received', new_status: 'inspection', changed_by: 'advisor-1',
      }),
    }));
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        action: 'vehicle_checked_in',
        details: expect.stringContaining('"new_status":"inspection"'),
      }),
    }));
    expect(prisma.notification.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ user_id: 'mechanic-1', type: 'vehicle_checked_in' }),
    }));
  });

  it('rejects duplicate or ineligible check-in before mutation', async () => {
    const duplicate = makePhase13WorkflowHarness({ checked_in_at: new Date() });
    await expect(duplicate.service.checkIn('advisor-1', 'job-1'))
      .rejects.toThrow('already been checked in');
    expect(duplicate.tx.repairJob.updateMany).not.toHaveBeenCalled();

    const wrongStage = makePhase13WorkflowHarness({ status: 'inspection' });
    await expect(wrongStage.service.checkIn('advisor-1', 'job-1'))
      .rejects.toThrow('Only received repair jobs');
    expect(wrongStage.tx.repairJob.updateMany).not.toHaveBeenCalled();
  });

  it('sends an estimate only from inspection with a submitted report and records approval-stage history and audit', async () => {
    const harness = makePhase13WorkflowHarness({ status: 'inspection' });
    harness.tx.repairJob.findUnique
      .mockReset()
      .mockResolvedValue({
        ...harness.job,
        status: 'inspection',
        inspection_report: { status: 'submitted' },
      });
    const result = await harness.service.createEstimate('advisor-1', 'job-1', {
      description: 'Brake service', labor_amount: 100, parts_amount: 250,
      items: [],
    } as any);

    expect(result.status).toBe('sent');
    expect(harness.tx.repairJob.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'job-1', status: 'inspection' },
      data: expect.objectContaining({ status: 'awaiting_approval' }),
    }));
    expect(harness.tx.jobStatusHistory.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        old_status: 'inspection', new_status: 'awaiting_approval', changed_by: 'advisor-1',
      }),
    }));
    expect(harness.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'estimate_sent', entity_id: 'job-1' }),
    }));
    expect(harness.prisma.notification.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ user_id: 'customer-1', type: 'estimate_requested' }),
    }));
  });

  it('rejects estimate submission outside inspection without mutating estimate or status', async () => {
    const harness = makePhase13WorkflowHarness({ status: 'received' });

    await expect(harness.service.createEstimate('advisor-1', 'job-1', {
      description: 'Brake service', labor_amount: 100, parts_amount: 250, items: [],
    } as any)).rejects.toThrow('only be sent for repair jobs in inspection');
    expect(harness.tx.repairEstimate.upsert).not.toHaveBeenCalled();
    expect(harness.tx.repairJob.updateMany).not.toHaveBeenCalled();
    expect(harness.tx.jobStatusHistory.create).not.toHaveBeenCalled();
    expect(harness.tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('does not advance status when estimate revision creation fails', async () => {
    const harness = makePhase13WorkflowHarness({ status: 'inspection' });
    harness.tx.repairJob.findUnique
      .mockReset()
      .mockResolvedValue({
        ...harness.job,
        status: 'inspection',
        inspection_report: { status: 'submitted' },
      });
    harness.tx.estimateRevision.create.mockRejectedValue(new Error('revision insert failed'));

    await expect(harness.service.createEstimate('advisor-1', 'job-1', {
      description: 'Brake service', labor_amount: 100, parts_amount: 250, items: [],
    } as any)).rejects.toThrow('revision insert failed');
    expect(harness.tx.repairJob.updateMany).not.toHaveBeenCalled();
    expect(harness.tx.jobStatusHistory.create).not.toHaveBeenCalled();
    expect(harness.tx.auditLog.create).not.toHaveBeenCalled();
    expect(harness.prisma.notification.create).not.toHaveBeenCalled();
  });
});

function makeAssignmentHarness(options: any = {}) {
  const job = {
    id: 'job-1',
    job_number: 'SF-2026-0001',
    status: 'scheduled',
    checked_in_at: new Date(),
    assigned_mechanic_id: null,
    assigned_mechanic: null,
    assigned_inspector_id: null,
    ...options.job,
  };
  const mechanic = {
    id: 'mechanic-new',
    name: 'Morgan Mechanic',
    role: 'mechanic',
    is_active: true,
    ...options.mechanic,
  };
  const revision = options.revision === undefined
    ? { id: 'revision-current', items: [{ id: 'approved-labor', item_type: 'labor', decision: 'approved' }] }
    : options.revision;
  const tx: any = {
    $executeRaw: vi.fn(),
    repairJob: {
      findUnique: vi.fn().mockResolvedValue(job),
      update: vi.fn().mockImplementation(({ data }: any) =>
        Promise.resolve({
          ...job,
          ...data,
          assigned_mechanic: { id: mechanic.id, name: mechanic.name },
        }),
      ),
    },
    user: { findUnique: vi.fn().mockResolvedValue(mechanic) },
    estimateRevision: { findFirst: vi.fn().mockResolvedValue(revision) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    notification: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma: any = {
    $transaction: vi.fn((callback: any) => callback(tx)),
  };
  return { service: new RepairJobService(prisma), tx, job, mechanic };
}

describe('mechanic assignment authorization', () => {
  it('assigns a job to an active mechanic and records the new assignment', async () => {
    const { service, tx, mechanic } = makeAssignmentHarness();

    const result = await service.assign('advisor-1', 'job-1', { mechanic_id: mechanic.id });

    expect(result!.assigned_mechanic_id).toBe(mechanic.id);
    expect(tx.repairJob.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'job-1', status: 'scheduled' },
        data: { assigned_mechanic_id: mechanic.id, chat_epoch: expect.any(String) },
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        action: 'mechanic_assigned',
        entity_id: 'job-1',
        details: expect.stringContaining('mechanic-new'),
      }),
    }));
    expect(tx.notification.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ user_id: mechanic.id, type: 'job_assigned' }),
    }));
  });

  it('blocks assignment when any customer decisions remain pending', async () => {
    const { service, tx } = makeAssignmentHarness({
      revision: {
        id: 'revision-current',
        items: [
          { id: 'approved-part', item_type: 'part', decision: 'approved' },
          { id: 'deferred-part', item_type: 'part', decision: 'deferred' },
          { id: 'pending-labor', item_type: 'labor', decision: 'pending' },
        ],
      },
    });

    await expect(
      service.assign('advisor-1', 'job-1', { mechanic_id: 'mechanic-new' }),
    ).rejects.toThrow(/pending/);
    expect(tx.repairJob.update).not.toHaveBeenCalled();
  });

  it('rejects assignment when the current revision has no customer-approved item', async () => {
    const { service, tx } = makeAssignmentHarness({
      revision: {
        id: 'revision-current',
        items: [
          { id: 'pending-part', item_type: 'part', decision: 'pending' },
          { id: 'rejected-labor', item_type: 'labor', decision: 'rejected' },
          { id: 'deferred-part', item_type: 'part', decision: 'deferred' },
        ],
      },
    });

    await expect(service.assign('advisor-1', 'job-1', { mechanic_id: 'mechanic-new' }))
      .rejects.toThrow('customer-approved repair items');
    expect(tx.repairJob.update).not.toHaveBeenCalled();
  });

  it('rejects assignment to an inactive mechanic', async () => {
    const { service, tx } = makeAssignmentHarness({ mechanic: { is_active: false } });

    await expect(service.assign('advisor-1', 'job-1', { mechanic_id: 'mechanic-new' }))
      .rejects.toThrow('active mechanic');
    expect(tx.repairJob.update).not.toHaveBeenCalled();
  });

  it('rejects assignment to a user with the wrong role', async () => {
    const { service, tx } = makeAssignmentHarness({ mechanic: { role: 'vehicle_inspector' } });

    await expect(service.assign('advisor-1', 'job-1', { mechanic_id: 'mechanic-new' }))
      .rejects.toThrow('active mechanic');
    expect(tx.repairJob.update).not.toHaveBeenCalled();
  });

  it('rejects assigning the currently assigned inspector as the mechanic', async () => {
    const { service, tx } = makeAssignmentHarness({
      job: { assigned_inspector_id: 'mechanic-new' },
    });

    await expect(service.assign('advisor-1', 'job-1', { mechanic_id: 'mechanic-new' }))
      .rejects.toThrow('different people');
    expect(tx.repairJob.update).not.toHaveBeenCalled();
  });

  it('reassigns without changing repair history and audits both mechanic identities', async () => {
    const { service, tx } = makeAssignmentHarness({
      job: {
        assigned_mechanic_id: 'mechanic-old',
        assigned_mechanic: { id: 'mechanic-old', name: 'Alex Former' },
      },
    });

    const result = await service.assign('advisor-1', 'job-1', { mechanic_id: 'mechanic-new' });
    const auditData = tx.auditLog.create.mock.calls[0][0].data;
    const assignmentHistory = JSON.parse(auditData.details);

    expect(result!.assigned_mechanic_id).toBe('mechanic-new');
    expect(tx.repairJob.update.mock.calls[0][0].data).toEqual({ assigned_mechanic_id: 'mechanic-new', chat_epoch: expect.any(String) });
    expect(auditData.action).toBe('mechanic_reassigned');
    expect(assignmentHistory).toMatchObject({
      previous_mechanic_id: 'mechanic-old',
      previous_mechanic_name: 'Alex Former',
      new_mechanic_id: 'mechanic-new',
      new_mechanic_name: 'Morgan Mechanic',
    });
    expect(tx.notification.create.mock.calls[0][0].data.user_id).toBe('mechanic-new');
  });
});

describe('mechanic-assigned job scope', () => {
  it('returns current-revision decisions and submitted inspection findings', async () => {
    const currentRevision = {
      id: 'revision-current',
      revision_number: 2,
      items: [
        { id: 'approved-item', decision: 'approved' },
        { id: 'deferred-item', decision: 'deferred' },
      ],
    };
    const submittedFindings = [{ id: 'finding-1', component: 'Brakes', result: 'Wear observed' }];
    const job: any = {
      id: 'job-1',
      estimate: { items: [], revisions: [currentRevision] },
      inspection_report: { status: 'submitted', findings: submittedFindings },
      notes: [],
    };
    const prisma: any = {
      operatingHour: { findMany: vi.fn().mockResolvedValue([]) },
      closedDay: { findMany: vi.fn().mockResolvedValue([]) },
      auditLog: { findMany: vi.fn().mockResolvedValue([]) },
      repairJob: {
        findMany: vi
          .fn()
          .mockResolvedValue([
            {
              ...job,
              status: 'scheduled',
              appointment: {
                start_at: new Date(),
                service: { estimated_duration_minutes: 60 },
              },
            },
          ]),
      },
    };

    const [assignedJob] = await new RepairJobService(prisma).listAssigned('mechanic-new');

    expect(assignedJob.estimate!.revisions).toEqual([currentRevision]);
    expect(assignedJob.estimate!.items).toEqual(currentRevision.items);
    expect(assignedJob.inspection_report!.findings).toEqual(submittedFindings);
    expect(prisma.repairJob.findMany.mock.calls[0][0].include.estimate.include.revisions)
      .toMatchObject({ orderBy: { revision_number: 'asc' } });
  });

  it('does not expose draft inspection findings to mechanics', async () => {
    const job: any = {
      id: 'job-1',
      estimate: null,
      inspection_report: { status: 'draft', findings: [{ id: 'draft-finding' }] },
      notes: [],
    };
    const prisma: any = {
      operatingHour: { findMany: vi.fn().mockResolvedValue([]) },
      closedDay: { findMany: vi.fn().mockResolvedValue([]) },
      auditLog: { findMany: vi.fn().mockResolvedValue([]) },
      repairJob: {
        findMany: vi
          .fn()
          .mockResolvedValue([
            {
              ...job,
              status: 'scheduled',
              appointment: {
                start_at: new Date(),
                service: { estimated_duration_minutes: 60 },
              },
            },
          ]),
      },
    };

    const [assignedJob] = await new RepairJobService(prisma).listAssigned('mechanic-new');

    expect(assignedJob.inspection_report).toBeNull();
  });
});

function makeDocumentationHarness(currentItems: any[], jobOverrides: any = {}) {
  const job = {
    id: 'job-1',
    status: 'in_progress',
    assigned_mechanic_id: 'mechanic-new',
    work_performed: 'Replaced brake pads and verified operation',
    ...jobOverrides,
  };
  const tx: any = {
    repairJob: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUnique: vi.fn().mockResolvedValue(job),
    },
    estimateRevision: {
      findFirst: vi.fn().mockResolvedValue({ id: 'revision-current', items: currentItems }),
    },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    repairPartUsed: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    repairLaborEntry: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
  };
  const prisma: any = {
    $transaction: vi.fn((callback: any) => callback(tx)),
  };
  return { service: new RepairJobService(prisma), tx };
}

describe('mechanic work documentation authorization', () => {
  it('accepts parts and labor that reference approved items in the current revision', async () => {
    const { service, tx } = makeDocumentationHarness([
      { id: 'approved-part', item_type: 'part', decision: 'approved' },
      { id: 'approved-labor', item_type: 'labor', decision: 'approved' },
    ]);

    await service.updateDocumentation('mechanic-new', 'mechanic', 'job-1', {
      parts_used: [{ estimate_revision_item_id: 'approved-part', part_name: 'Brake pad', quantity: 2 }],
      labor_entries: [{ estimate_revision_item_id: 'approved-labor', description: 'Install pads', minutes_worked: 45 }],
    });

    expect(tx.repairPartUsed.createMany.mock.calls[0][0].data[0].estimate_revision_item_id)
      .toBe('approved-part');
    expect(tx.repairLaborEntry.createMany.mock.calls[0][0].data[0].estimate_revision_item_id)
      .toBe('approved-labor');
    expect(tx.repairPartUsed.createMany.mock.calls[0][0].data[0].created_by).toBe('mechanic-new');
    expect(tx.repairPartUsed.createMany.mock.calls[0][0].data[0].created_at).toBeInstanceOf(Date);
    expect(tx.repairPartUsed.deleteMany).not.toHaveBeenCalled();
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ actor_id: 'mechanic-new', action: 'repair_documentation_updated' }),
    }));
  });

  it.each(['pending', 'rejected', 'deferred'])('rejects parts documentation for a %s item', async (decision) => {
    const { service, tx } = makeDocumentationHarness([
      { id: `item-${decision}`, item_type: 'part', decision },
    ]);

    await expect(service.updateDocumentation('mechanic-new', 'mechanic', 'job-1', {
      parts_used: [{ estimate_revision_item_id: `item-${decision}`, part_name: 'Brake pad', quantity: 1 }],
    })).rejects.toThrow('approved part items in the current estimate revision');
    expect(tx.repairPartUsed.createMany).not.toHaveBeenCalled();
  });

  it('rejects a reference to an approved item from a previous revision', async () => {
    const { service, tx } = makeDocumentationHarness([
      { id: 'approved-current-item', item_type: 'part', decision: 'approved' },
    ]);

    await expect(service.updateDocumentation('mechanic-new', 'mechanic', 'job-1', {
      parts_used: [{ estimate_revision_item_id: 'approved-previous-item', part_name: 'Brake pad', quantity: 1 }],
    })).rejects.toThrow('approved part items in the current estimate revision');
    expect(tx.repairPartUsed.createMany).not.toHaveBeenCalled();
  });

  it('rejects generic labor labels instead of meaningful work descriptions', async () => {
    const { service, tx } = makeDocumentationHarness([
      { id: 'approved-labor', item_type: 'labor', decision: 'approved' },
    ]);

    await expect(service.updateDocumentation('mechanic-new', 'mechanic', 'job-1', {
      labor_entries: [{ estimate_revision_item_id: 'approved-labor', description: 'Workshop labor', minutes_worked: 30 }],
    })).rejects.toThrow('meaningful description of the labor performed');
    expect(tx.repairLaborEntry.createMany).not.toHaveBeenCalled();
  });

  it('prevents mechanics from changing documentation after quality handoff', async () => {
    const { service, tx } = makeDocumentationHarness(
      [{ id: 'approved-labor', item_type: 'labor', decision: 'approved' }],
      { status: 'completed_for_quality_check' },
    );

    await expect(service.updateDocumentation('mechanic-new', 'mechanic', 'job-1', {
      work_performed: 'More work after submission',
    })).rejects.toThrow('authorized return-to-work');
    expect(tx.repairJob.updateMany).not.toHaveBeenCalled();
  });
});

function makeStatusHarness(options: any = {}) {
  const job = {
    id: 'job-1',
    job_number: 'SF-2026-0001',
    vehicle_id: 'vehicle-1',
    status: 'scheduled',
    checked_in_at: new Date(),
    assigned_mechanic_id: 'mechanic-new',
    work_started_at: null,
    completed_at: null,
    work_performed: 'Replaced the approved brake pads and verified braking',
    ...options.job,
  };
  const updatedJob = { ...job, status: options.updatedStatus ?? 'in_progress' };
  const currentRevision = options.revision ?? {
    id: 'revision-current',
    items: [{ id: 'approved-labor', item_type: 'labor', decision: 'approved' }],
  };
  const tx: any = {
    $queryRaw: vi.fn(),
    additionalFinding: { findFirst: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
    $executeRaw: vi.fn(),
    repairJob: {
      findUnique: vi
        .fn()
        .mockResolvedValueOnce(job)
        .mockResolvedValue(updatedJob),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    jobStatusHistory: {
      create: vi
        .fn()
        .mockImplementation(({ data }: any) =>
          Promise.resolve({ id: 'history-1', ...data }),
        ),
    },
    auditLog: {
      findMany: vi.fn().mockResolvedValue([
        {
          action: 'completion_proposed',
          entity_id: 'job-1',
          details: JSON.stringify({
            mechanicId: 'mechanic-new',
            state: 'pending',
            at: new Date(Date.now() + 3600000),
          }),
        },
      ]),
      create: vi.fn().mockResolvedValue({}),
    },
    jobNote: { create: vi.fn().mockResolvedValue({}) },
    qualityInspectionAttempt: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    repairEstimate: {
      findUnique: vi.fn().mockResolvedValue({ revisions: [currentRevision] }),
    },
    estimateRevision: { findFirst: vi.fn().mockResolvedValue(currentRevision) },
    repairPartUsed: {
      findMany: vi.fn().mockResolvedValue(options.parts ?? []),
    },
    repairLaborEntry: {
      findMany: vi
        .fn()
        .mockResolvedValue(
          options.labor ?? [{ estimate_revision_item_id: 'approved-labor' }],
        ),
    },
  };
  const prisma: any = {
    $transaction: vi.fn((callback: any) => callback(tx)),
    customer: { findFirst: vi.fn().mockResolvedValue({ user_id: 'customer-1' }) },
    notification: { create: vi.fn().mockResolvedValue({}) },
  };
  return { service: new RepairJobService(prisma), tx, prisma, job };
}

describe('Phase 9 mechanic execution workflow', () => {
  it.each(['inspection', 'awaiting_approval', 'scheduled'])(
    'requires a dedicated operation for %s',
    async (status) => {
      const { service, tx } = makeStatusHarness({
        job: {
          status:
            status === 'inspection'
              ? 'received'
              : status === 'scheduled'
                ? 'awaiting_approval'
                : 'inspection',
        },
      });
      await expect(
        service.updateStatus('advisor', 'service_advisor', 'job-1', { status }),
      ).rejects.toThrow('Use check-in');
      expect(tx.repairJob.updateMany).not.toHaveBeenCalled();
    },
  );

  it('starts only the assigned scheduled job and records actor and timestamp transactionally', async () => {
    const { service, tx } = makeStatusHarness({ updatedStatus: 'in_progress' });

    await service.updateStatus('mechanic-new', 'mechanic', 'job-1', { status: 'in_progress' });

    expect(tx.repairJob.updateMany.mock.calls[0][0].where).toMatchObject({
      id: 'job-1', status: 'scheduled', assigned_mechanic_id: 'mechanic-new',
    });
    expect(tx.repairJob.updateMany.mock.calls[0][0].data.work_started_at).toBeInstanceOf(Date);
    expect(tx.jobStatusHistory.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        old_status: 'scheduled', new_status: 'in_progress', changed_by: 'mechanic-new',
        changed_at: expect.any(Date),
      }),
    }));
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ actor_id: 'mechanic-new', action: 'repair_status_changed' }),
    }));
  });

  it('rejects status updates from a mechanic who is not assigned to the job', async () => {
    const { service, tx } = makeStatusHarness({
      job: { assigned_mechanic_id: 'mechanic-other' },
    });

    await expect(service.updateStatus('mechanic-new', 'mechanic', 'job-1', {
      status: 'in_progress',
    })).rejects.toThrow('assigned to you');
    expect(tx.repairJob.updateMany).not.toHaveBeenCalled();
  });

  it('prevents mechanics from advancing into pickup or delivery stages', async () => {
    const { service, tx } = makeStatusHarness({
      job: { status: 'quality_check' },
      updatedStatus: 'ready_for_pickup',
    });

    await expect(service.updateStatus('mechanic-new', 'mechanic', 'job-1', {
      status: 'ready_for_pickup',
    })).rejects.toThrow('dedicated final-inspection workflow');
    expect(tx.repairJob.updateMany).not.toHaveBeenCalled();
  });

  it('requires a meaningful completion summary before quality handoff', async () => {
    const { service, tx } = makeStatusHarness({
      job: { status: 'in_progress', work_performed: '' },
      updatedStatus: 'completed_for_quality_check',
    });

    await expect(service.updateStatus('mechanic-new', 'mechanic', 'job-1', {
      status: 'completed_for_quality_check',
    })).rejects.toThrow('meaningful work summary');
    expect(tx.repairJob.updateMany).not.toHaveBeenCalled();
  });

  it('allows a justified summary when neither parts nor labor were needed', async () => {
    const summary = 'Adjusted the existing linkage and verified operation; no parts or billable labor were needed.';
    const { service, tx } = makeStatusHarness({
      job: { status: 'in_progress', work_performed: summary },
      parts: [],
      labor: [],
      updatedStatus: 'completed_for_quality_check',
    });

    await service.updateStatus('mechanic-new', 'mechanic', 'job-1', {
      status: 'completed_for_quality_check',
    });

    expect(tx.repairJob.updateMany.mock.calls[0][0].data.completed_at).toBeInstanceOf(Date);
    expect(tx.jobStatusHistory.create.mock.calls[0][0].data.new_status)
      .toBe('completed_for_quality_check');
  });

  it('accepts item-linked parts without requiring labor entries before handoff', async () => {
    const { service, tx } = makeStatusHarness({
      job: { status: 'in_progress' },
      revision: { id: 'revision-current', items: [{ id: 'approved-part', item_type: 'part', decision: 'approved' }] },
      parts: [{ estimate_revision_item_id: 'approved-part' }],
      labor: [],
      updatedStatus: 'completed_for_quality_check',
    });

    await service.updateStatus('mechanic-new', 'mechanic', 'job-1', {
      status: 'completed_for_quality_check',
    });

    expect(tx.jobStatusHistory.create.mock.calls[0][0].data.new_status)
      .toBe('completed_for_quality_check');
  });

  it('rejects handoff when any saved work row points outside the current approved scope', async () => {
    const { service, tx } = makeStatusHarness({
      job: { status: 'in_progress' },
      parts: [{ estimate_revision_item_id: 'approved-from-previous-revision' }],
      labor: [],
      updatedStatus: 'completed_for_quality_check',
    });

    await expect(service.updateStatus('mechanic-new', 'mechanic', 'job-1', {
      status: 'completed_for_quality_check',
    })).rejects.toThrow('Every documented part and labor entry');
    expect(tx.repairJob.updateMany).not.toHaveBeenCalled();
  });

  it('requires administrator override (blocking mechanic and advisor) before submitted QC work can return via status update', async () => {
    const mechanicHarness = makeStatusHarness({
      job: { status: 'completed_for_quality_check' },
    });
    await expect(mechanicHarness.service.updateStatus(
      'mechanic-new', 'mechanic', 'job-1', { status: 'in_progress' },
    )).rejects.toThrow('Only an administrator or the assigned vehicle inspector');
    expect(mechanicHarness.tx.repairJob.updateMany).not.toHaveBeenCalled();

    const advisorHarness = makeStatusHarness({
      job: { status: 'completed_for_quality_check' },
      updatedStatus: 'in_progress',
    });
    await expect(advisorHarness.service.updateStatus(
      'advisor-1', 'service_advisor', 'job-1', { status: 'in_progress' },
    )).rejects.toThrow('Only an administrator or the assigned vehicle inspector');
    expect(advisorHarness.tx.repairJob.updateMany).not.toHaveBeenCalled();

    const adminHarness = makeStatusHarness({
      job: { status: 'completed_for_quality_check' },
      updatedStatus: 'in_progress',
    });
    await adminHarness.service.updateStatus(
      'admin-1', 'admin', 'job-1', { status: 'in_progress' },
    );
    expect(adminHarness.tx.auditLog.create.mock.calls[0][0].data.action)
      .toBe('repair_returned_to_work');
    expect(adminHarness.prisma.notification.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ user_id: 'mechanic-new', type: 'repair_returned_to_work' }),
    }));

    const legacyHarness = makeStatusHarness({
      job: { status: 'quality_check' },
      updatedStatus: 'in_progress',
    });
    await legacyHarness.service.updateStatus(
      'admin-1', 'admin', 'job-1', { status: 'in_progress', reason: 'Re-check brake line routing' },
    );
    expect(legacyHarness.tx.auditLog.create.mock.calls[0][0].data.action)
      .toBe('repair_returned_to_work');
    expect(legacyHarness.tx.qualityInspectionAttempt.deleteMany).toHaveBeenCalledWith({
      where: { repair_job_id: 'job-1', status: 'draft' },
    });
    expect(legacyHarness.tx.jobNote.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        repair_job_id: 'job-1',
        visibility: 'internal',
        note: 'Returned to mechanic by advisor: Re-check brake line routing',
      }),
    });
  });
});

function makeNoteHarness() {
  const job = { id: 'job-1', status: 'in_progress', assigned_mechanic_id: 'mechanic-new' };
  const tx: any = {
    repairJob: { findUnique: vi.fn().mockResolvedValue(job) },
    jobNote: {
      create: vi.fn().mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'note-1', ...data, author: { name: 'Morgan Mechanic', role: 'mechanic' } })),
    },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma: any = {
    notification: { create: vi.fn() },
    customer: { findFirst: vi.fn().mockResolvedValue(null) },
    $transaction: vi.fn((callback: any) => callback(tx)),
  };
  return { service: new RepairJobService(prisma), tx, prisma };
}

describe('Phase 9 mechanic notes and customer privacy', () => {
  it.each(['internal', 'customer'])('stores a %s note with its author, timestamp, and audit entry', async (visibility) => {
    const { service, tx, prisma } = makeNoteHarness();

    await service.addNote('mechanic-new', 'mechanic', 'job-1', {
      note: 'Repair update recorded for the job.', visibility,
    });

    const noteData = tx.jobNote.create.mock.calls[0][0].data;
    expect(noteData).toMatchObject({
      repair_job_id: 'job-1', author_id: 'mechanic-new', visibility,
    });
    expect(noteData.created_at).toBeInstanceOf(Date);
    expect(tx.auditLog.create.mock.calls[0][0].data.actor_id).toBe('mechanic-new');
    expect(tx.auditLog.create.mock.calls[0][0].data.created_at).toBeInstanceOf(Date);
    expect(tx.auditLog.create.mock.calls[0][0].data.details).toContain(visibility);
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('notifies the vehicle owner only for customer-visible notes', async () => {
    const customerHarness = makeNoteHarness();
    customerHarness.tx.repairJob.findUnique.mockResolvedValue({
      id: 'job-1', job_number: 'SF-2026-0001', vehicle_id: 'vehicle-1',
      status: 'in_progress', assigned_mechanic_id: 'mechanic-new',
    });
    customerHarness.prisma.customer.findFirst.mockResolvedValue({ user_id: 'customer-user' });
    await customerHarness.service.addNote('mechanic-new', 'mechanic', 'job-1', {
      note: 'Brake pads replaced, road test next.', visibility: 'customer',
    });
    expect(customerHarness.prisma.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ user_id: 'customer-user', type: 'repair_message' }),
    });

    const internalHarness = makeNoteHarness();
    internalHarness.prisma.customer.findFirst.mockResolvedValue({ user_id: 'customer-user' });
    await internalHarness.service.addNote('mechanic-new', 'mechanic', 'job-1', {
      note: 'Internal torque spec reminder.', visibility: 'internal',
    });
    expect(internalHarness.prisma.customer.findFirst).not.toHaveBeenCalled();
    expect(internalHarness.prisma.notification.create).not.toHaveBeenCalled();
  });

  it('filters internal notes out of customer-facing repair-job queries', async () => {
    const prisma: any = {
      customer: { findUnique: vi.fn().mockResolvedValue({ id: 'customer-1' }) },
      repairJob: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new RepairJobService(prisma);

    await service.listForCustomer('customer-user');

    expect(prisma.repairJob.findMany.mock.calls[0][0].include.notes)
      .toMatchObject({ where: { visibility: 'customer' } });
  });
});

function makeQualityInspectionHarness(options: any = {}) {
  const now = new Date('2026-12-06T10:00:00.000Z');
  const job = {
    id: 'job-1',
    job_number: 'SF-2026-0001',
    vehicle_id: 'vehicle-1',
    status: 'completed_for_quality_check',
    checked_in_at: now,
    assigned_inspector_id: 'inspector-1',
    assigned_mechanic_id: 'mechanic-1',
    ...options.job,
  };
  const inspector = {
    id: 'inspector-1',
    role: 'vehicle_inspector',
    is_active: true,
    ...options.inspector,
  };
  const revision = options.revision ?? {
    id: 'revision-current',
    items: [
      { id: 'approved-item', description: 'Replace front brake pads', decision: 'approved' },
      { id: 'pending-item', description: 'Replace air filter', decision: 'pending' },
    ],
  };
  let attempt = {
    id: 'attempt-1',
    repair_job_id: 'job-1',
    estimate_revision_id: 'revision-current',
    inspector_id: 'inspector-1',
    attempt_number: 1,
    status: 'draft',
    outcome: null,
    notes: null,
    updated_at: now,
    checklist_items: options.checks ?? [
      {
        id: 'check-1',
        estimate_revision_item_id: 'approved-item',
        label: 'Replace front brake pads',
        is_required: true,
        result: 'pass',
        failure_reason: null,
      },
    ],
    ...options.attempt,
  };
  const latest = options.latest === undefined ? null : options.latest;
  const tx: any = {
    repairJob: {
      findUnique: vi.fn().mockResolvedValue(job),
      updateMany: vi.fn().mockResolvedValue({ count: options.jobUpdateCount ?? 1 }),
    },
    user: {
      findUnique: vi.fn().mockResolvedValue(inspector),
      findMany: vi.fn().mockResolvedValue([{ id: 'advisor-1' }]),
    },
    estimateRevision: { findFirst: vi.fn().mockResolvedValue(revision) },
    qualityInspectionAttempt: {
      findFirst: vi.fn().mockResolvedValue(latest),
      create: vi.fn().mockImplementation(({ data }: any) => {
        const id = `attempt-${data.attempt_number}`;
        const created = {
          ...data,
          id,
          checklist_items: (data.checklist_items?.create ?? []).map((check: any, index: number) => ({
            ...check,
            id: `generated-check-${index + 1}`,
            attempt_id: id,
          })),
        };
        attempt = created;
        return Promise.resolve(created);
      }),
      findUnique: vi.fn().mockImplementation(() => Promise.resolve(attempt)),
      updateMany: vi.fn().mockImplementation(({ data }: any) => {
        attempt = { ...attempt, ...data };
        return Promise.resolve({ count: 1 });
      }),
      findUniqueOrThrow: vi.fn().mockImplementation(() => Promise.resolve(attempt)),
    },
    qualityInspectionCheck: {
      findMany: vi.fn().mockImplementation(({ where }: any) =>
        Promise.resolve(attempt.checklist_items.filter((check: any) => where.id.in.includes(check.id))),
      ),
      update: vi.fn().mockResolvedValue({}),
      create: vi.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'extra-check', ...data })),
    },
    jobStatusHistory: { create: vi.fn().mockResolvedValue({ id: 'history-1' }) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    customer: { findFirst: vi.fn().mockResolvedValue({ user_id: 'customer-1' }) },
    notification: { createMany: vi.fn().mockResolvedValue({ count: 0 }) },
  };
  const prisma: any = {
    $transaction: vi.fn((callback: any) => callback(tx)),
  };
  return { service: new RepairJobService(prisma), prisma, tx, job, attempt };
}

describe('Phase 10 final quality inspection and reinspection', () => {
  it('rejects an inspector who is not assigned to the repair', async () => {
    const { service, tx } = makeQualityInspectionHarness({
      job: { assigned_inspector_id: 'inspector-other' },
    });

    await expect(service.startQualityInspection('inspector-1', 'job-1'))
      .rejects.toThrow('Only the assigned inspector');
    expect(tx.qualityInspectionAttempt.create).not.toHaveBeenCalled();
  });

  it('prevents the assigned mechanic from approving their own repair quality', async () => {
    const { service, tx } = makeQualityInspectionHarness({
      job: { assigned_mechanic_id: 'inspector-1' },
    });

    await expect(service.startQualityInspection('inspector-1', 'job-1'))
      .rejects.toThrow('cannot approve their own repair quality');
    expect(tx.qualityInspectionAttempt.create).not.toHaveBeenCalled();
  });

  it('rejects assigning the repair mechanic as the inspector', async () => {
    const repairJob = {
      id: 'job-1',
      status: 'scheduled',
      assigned_mechanic_id: 'inspector-1',
      assigned_inspector_id: null,
      checked_in_at: new Date(),
    };
    const prisma: any = {
      repairJob: {
        findUnique: vi.fn().mockResolvedValue(repairJob),
        update: vi.fn(),
      },
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'inspector-1', role: 'vehicle_inspector', is_active: true,
        }),
      },
    };

    await expect(new RepairJobService(prisma).assignInspector(
      'advisor-1', 'job-1', { inspector_id: 'inspector-1' },
    )).rejects.toThrow('different people');
    expect(prisma.repairJob.update).not.toHaveBeenCalled();
  });

  it('builds a required checklist from only approved items in the current revision and starts quality_check transactionally', async () => {
    const { service, tx } = makeQualityInspectionHarness();

    const attempt = await service.startQualityInspection('inspector-1', 'job-1');

    const data = tx.qualityInspectionAttempt.create.mock.calls[0][0].data;
    expect(data.estimate_revision_id).toBe('revision-current');
    expect(data.checklist_items.create).toEqual([
      { estimate_revision_item_id: 'approved-item', label: 'Replace front brake pads', is_required: true },
    ]);
    expect(attempt.attempt_number).toBe(1);
    expect(tx.repairJob.updateMany.mock.calls[0][0].data.status).toBe('quality_check');
    expect(tx.jobStatusHistory.create.mock.calls[0][0].data).toMatchObject({
      old_status: 'completed_for_quality_check',
      new_status: 'quality_check',
      changed_by: 'inspector-1',
    });
    expect(tx.auditLog.create.mock.calls[0][0].data.action).toBe('quality_inspection_started');
    expect(tx.notification.createMany).toHaveBeenCalled();
  });

  it('allows legacy quality_check jobs with no recorded attempt to start their first inspection', async () => {
    const { service, tx } = makeQualityInspectionHarness({
      job: { status: 'quality_check' },
      latest: null,
    });

    await service.startQualityInspection('inspector-1', 'job-1');

    expect(tx.qualityInspectionAttempt.create).toHaveBeenCalledOnce();
    expect(tx.repairJob.updateMany).not.toHaveBeenCalled();
    expect(tx.jobStatusHistory.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create.mock.calls[0][0].data.details).toContain('"legacy_quality_check":true');
  });

  it('does not overwrite a failed attempt when the mechanic resubmits corrected work for reinspection', async () => {
    const { service, tx } = makeQualityInspectionHarness({
      job: { status: 'completed_for_quality_check' },
      latest: { id: 'attempt-1', attempt_number: 1, status: 'submitted', outcome: 'failed' },
    });

    const next = await service.startQualityInspection('inspector-1', 'job-1');

    expect(tx.qualityInspectionAttempt.create.mock.calls[0][0].data.attempt_number).toBe(2);
    expect(next.id).toBe('attempt-2');
    expect(tx.qualityInspectionAttempt.updateMany).not.toHaveBeenCalled();
    expect(tx.jobStatusHistory.create.mock.calls[0][0].data).toMatchObject({
      old_status: 'completed_for_quality_check',
      new_status: 'quality_check',
    });
  });

  it('rejects submission until every required checklist item has a result', async () => {
    const { service, tx } = makeQualityInspectionHarness({
      job: { status: 'quality_check' },
      latest: { id: 'attempt-1', attempt_number: 1 },
      checks: [{
        id: 'check-1', estimate_revision_item_id: 'approved-item',
        label: 'Replace front brake pads', is_required: true, result: null,
      }],
    });

    await expect(service.submitQualityInspection('inspector-1', 'job-1', 'attempt-1'))
      .rejects.toThrow('Every required checklist item');
    expect(tx.qualityInspectionAttempt.updateMany).not.toHaveBeenCalled();
    expect(tx.repairJob.updateMany).not.toHaveBeenCalled();
  });

  it('rejects failed checks without meaningful documented reasons', async () => {
    const { service, tx } = makeQualityInspectionHarness({
      job: { status: 'quality_check' },
      latest: { id: 'attempt-1', attempt_number: 1 },
      checks: [{
        id: 'check-1', estimate_revision_item_id: 'approved-item',
        label: 'Replace front brake pads', is_required: true,
        result: 'fail', failure_reason: 'failed',
      }],
    });

    await expect(service.submitQualityInspection('inspector-1', 'job-1', 'attempt-1'))
      .rejects.toThrow('meaningful failure reason');
    expect(tx.qualityInspectionAttempt.updateMany).not.toHaveBeenCalled();
  });

  it('moves a passing inspection to ready_for_pickup and records attempt, status, audit, and notices', async () => {
    const { service, tx } = makeQualityInspectionHarness({
      job: { status: 'quality_check' },
      latest: { id: 'attempt-1', attempt_number: 1 },
    });

    const submitted = await service.submitQualityInspection('inspector-1', 'job-1', 'attempt-1');

    expect(tx.qualityInspectionAttempt.updateMany.mock.calls[0][0].data).toMatchObject({
      status: 'submitted', outcome: 'passed', submitted_by: 'inspector-1',
    });
    expect(tx.repairJob.updateMany.mock.calls[0][0].data.status).toBe('ready_for_pickup');
    expect(tx.jobStatusHistory.create.mock.calls[0][0].data).toMatchObject({
      old_status: 'quality_check', new_status: 'ready_for_pickup', changed_by: 'inspector-1',
    });
    expect(tx.auditLog.create.mock.calls[0][0].data.action).toBe('quality_inspection_passed');
    expect(tx.notification.createMany).toHaveBeenCalled();
    expect(submitted.outcome).toBe('passed');
  });

  it('returns a failed inspection to mechanic correction and includes failed reasons in the mechanic notice', async () => {
    const { service, tx } = makeQualityInspectionHarness({
      job: { status: 'quality_check' },
      latest: { id: 'attempt-1', attempt_number: 1 },
      checks: [{
        id: 'check-1', estimate_revision_item_id: 'approved-item',
        label: 'Replace front brake pads', is_required: true,
        result: 'fail', failure_reason: 'Brake pedal travel exceeds the safe limit during the test.',
      }],
    });

    const submitted = await service.submitQualityInspection('inspector-1', 'job-1', 'attempt-1');

    expect(tx.qualityInspectionAttempt.updateMany.mock.calls[0][0].data.outcome).toBe('failed');
    expect(tx.repairJob.updateMany.mock.calls[0][0].data.status).toBe('in_progress');
    expect(tx.jobStatusHistory.create.mock.calls[0][0].data).toMatchObject({
      old_status: 'quality_check', new_status: 'in_progress', changed_by: 'inspector-1',
    });
    expect(tx.auditLog.create.mock.calls[0][0].data.action).toBe('quality_inspection_failed');
    const notices = tx.notification.createMany.mock.calls[0][0].data;
    expect(notices).toEqual(expect.arrayContaining([
      expect.objectContaining({
        user_id: 'mechanic-1',
        type: 'quality_inspection_failed',
        message: expect.stringContaining('Brake pedal travel exceeds the safe limit'),
      }),
      expect.objectContaining({ user_id: 'customer-1', type: 'repair_status' }),
    ]));
    expect(submitted.outcome).toBe('failed');
  });

  it('keeps submitted attempts immutable for both draft edits and resubmission', async () => {
    const { service, tx } = makeQualityInspectionHarness({
      job: { status: 'quality_check' },
      attempt: { status: 'submitted', outcome: 'failed' },
    });

    await expect(service.updateQualityInspection('inspector-1', 'job-1', 'attempt-1', {
      notes: 'Attempt to change submitted notes',
    })).rejects.toThrow('immutable');
    await expect(service.submitQualityInspection('inspector-1', 'job-1', 'attempt-1'))
      .rejects.toThrow('immutable');
    expect(tx.qualityInspectionAttempt.updateMany).not.toHaveBeenCalled();
  });

  it('blocks generic status changes and delivery when no submitted pass exists', async () => {
    const statusHarness = makeStatusHarness({ job: { status: 'quality_check' } });
    await expect(statusHarness.service.updateStatus('advisor-1', 'service_advisor', 'job-1', {
      status: 'ready_for_pickup',
    })).rejects.toThrow('dedicated final-inspection workflow');
    expect(statusHarness.tx.repairJob.updateMany).not.toHaveBeenCalled();

    const deliveryStatusHarness = makeStatusHarness({ job: { status: 'ready_for_pickup' } });
    await expect(deliveryStatusHarness.service.updateStatus('advisor-1', 'service_advisor', 'job-1', {
      status: 'delivered',
    })).rejects.toThrow('dedicated delivery action');
    expect(deliveryStatusHarness.tx.repairJob.updateMany).not.toHaveBeenCalled();

    const deliveryHarness = makeDeliveryHarness({
      latest: { status: 'submitted', outcome: 'failed' },
    });
    await expect(deliveryHarness.service.completeDelivery('advisor-1', 'job-1', validDeliveryPayload))
      .rejects.toThrow('latest final inspection attempt');
    expect(deliveryHarness.tx.vehicleDelivery.create).not.toHaveBeenCalled();
  });
});

const validDeliveryPayload = {
  recipient_type: 'registered_customer',
  recipient_name: 'Taylor Customer',
  identity_verification_method: 'government_id_sighted',
  advisor_confirmed_identity: true,
};

function makeDeliveryHarness(options: any = {}) {
  const job = {
    id: 'job-1',
    job_number: 'SF-2026-0001',
    appointment_id: 'appt-1',
    vehicle_id: 'vehicle-1',
    status: 'ready_for_pickup',
    delivered_at: null,
    ...options.job,
  };
  const actor = {
    id: 'advisor-1',
    role: 'service_advisor',
    is_active: true,
    ...options.actor,
  };
  const tx: any = {
    user: { findUnique: vi.fn().mockResolvedValue(actor) },
    repairJob: {
      findUnique: vi.fn().mockResolvedValue(job),
      updateMany: vi.fn().mockResolvedValue({ count: options.updateCount ?? 1 }),
      findUniqueOrThrow: vi.fn().mockResolvedValue({ ...job, status: 'delivered' }),
    },
    vehicleDelivery: {
      findUnique: vi.fn().mockResolvedValue(options.existingDelivery ?? null),
      create: vi.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'delivery-1', ...data })),
    },
    qualityInspectionAttempt: {
      findFirst: vi.fn().mockResolvedValue(options.latest === undefined
        ? { status: 'submitted', outcome: 'passed' }
        : options.latest),
    },
    customer: { findFirst: vi.fn().mockResolvedValue(options.customer === undefined ? { user_id: 'customer-1' } : options.customer) },
    appointment: { update: vi.fn().mockResolvedValue({ id: 'appt-1', status: 'completed' }) },
    jobStatusHistory: { create: vi.fn().mockResolvedValue({ id: 'history-1' }) },
    auditLog: { create: vi.fn().mockResolvedValue({ id: 'audit-1' }) },
    notification: { create: vi.fn().mockResolvedValue({ id: 'notification-1' }) },
  };
  const prisma: any = {
    $transaction: vi.fn((callback: any) => callback(tx)),
  };
  return { service: new RepairJobService(prisma), prisma, tx, job };
}

describe('Phase 11 vehicle delivery recording', () => {
  it.each([
    [{ role: 'mechanic', is_active: true }, 'service advisor'],
    [{ role: 'service_advisor', is_active: false }, 'service advisor'],
  ])('rejects non-authorized or inactive delivery actors', async (actor, message) => {
    const { service, tx } = makeDeliveryHarness({ actor });

    await expect(service.completeDelivery('advisor-1', 'job-1', validDeliveryPayload))
      .rejects.toThrow(message);
    expect(tx.vehicleDelivery.create).not.toHaveBeenCalled();
  });

  it('requires the job to be ready for pickup', async () => {
    const { service, tx } = makeDeliveryHarness({ job: { status: 'in_progress' } });

    await expect(service.completeDelivery('advisor-1', 'job-1', validDeliveryPayload))
      .rejects.toThrow('Only jobs ready for pickup');
    expect(tx.vehicleDelivery.create).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: 'submitted', outcome: 'failed' }],
    [{ status: 'draft', outcome: null }],
    [null],
  ])('rejects delivery unless the latest inspection attempt is submitted and passed', async (latest) => {
    const { service, tx } = makeDeliveryHarness({ latest });

    await expect(service.completeDelivery('advisor-1', 'job-1', validDeliveryPayload))
      .rejects.toThrow('latest final inspection attempt');
    expect(tx.repairJob.updateMany).not.toHaveBeenCalled();
    expect(tx.vehicleDelivery.create).not.toHaveBeenCalled();
  });

  it('requires an explicit advisor verification attestation', async () => {
    const { service, tx } = makeDeliveryHarness();

    await expect(service.completeDelivery('advisor-1', 'job-1', {
      ...validDeliveryPayload,
      advisor_confirmed_identity: false,
    })).rejects.toThrow('must confirm identity verification');
    expect(tx.vehicleDelivery.create).not.toHaveBeenCalled();
  });

  it('requires representative relationship details without accepting ID data', async () => {
    const { service, tx } = makeDeliveryHarness();

    await expect(service.completeDelivery('advisor-1', 'job-1', {
      ...validDeliveryPayload,
      recipient_type: 'authorized_representative',
    })).rejects.toThrow('representative’s relationship');
    expect(tx.vehicleDelivery.create).not.toHaveBeenCalled();
  });

  it('prevents a second delivery record for the same job', async () => {
    const { service, tx } = makeDeliveryHarness({ existingDelivery: { id: 'delivery-existing' } });

    await expect(service.completeDelivery('advisor-1', 'job-1', validDeliveryPayload))
      .rejects.toThrow('delivery record already exists');
    expect(tx.repairJob.updateMany).not.toHaveBeenCalled();
    expect(tx.vehicleDelivery.create).not.toHaveBeenCalled();
  });

  it('records delivery, status history, audit, and customer notification in one transaction', async () => {
    const { service, prisma, tx } = makeDeliveryHarness();

    await service.completeDelivery('advisor-1', 'job-1', validDeliveryPayload);

    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(tx.repairJob.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'job-1', status: 'ready_for_pickup', delivered_at: null },
      data: expect.objectContaining({ status: 'delivered', delivered_at: expect.any(Date) }),
    }));
    expect(tx.appointment.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'appt-1' },
      data: expect.objectContaining({ status: 'completed', updated_at: expect.any(Date) }),
    }));
    const record = tx.vehicleDelivery.create.mock.calls[0][0].data;
    expect(record).toMatchObject({
      repair_job_id: 'job-1',
      recipient_type: 'registered_customer',
      recipient_name: 'Taylor Customer',
      identity_verification_method: 'government_id_sighted',
      identity_verified: true,
      delivered_by_id: 'advisor-1',
      delivered_at: expect.any(Date),
    });
    expect(Object.keys(record)).not.toContain('government_id_number');
    expect(tx.jobStatusHistory.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ old_status: 'ready_for_pickup', new_status: 'delivered', changed_by: 'advisor-1' }),
    }));
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ actor_id: 'advisor-1', action: 'vehicle_delivered', entity_type: 'vehicle_delivery' }),
    }));
    expect(tx.notification.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ user_id: 'customer-1', type: 'vehicle_delivered' }),
    }));
  });

  it('rejects a concurrent status change before creating any delivery records', async () => {
    const { service, tx } = makeDeliveryHarness({ updateCount: 0 });

    await expect(service.completeDelivery('advisor-1', 'job-1', validDeliveryPayload))
      .rejects.toThrow('changed or delivered by another advisor');
    expect(tx.vehicleDelivery.create).not.toHaveBeenCalled();
    expect(tx.jobStatusHistory.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
    expect(tx.notification.create).not.toHaveBeenCalled();
  });
});

describe('RepairJobService partial estimate approval totals', () => {
  it('recalculates repairEstimate totals from only approved items', async () => {
    const tx: any = {
      $queryRaw:vi.fn(), additionalFinding:{findMany:vi.fn().mockResolvedValue([])},
      estimateRevision: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'rev-1',
          status: 'sent',
          items: [
            { id: 'item-1', item_type: 'labor', quantity: 1, unit_price: 1500 },
            { id: 'item-2', item_type: 'part', quantity: 2, unit_price: 1750 },
          ],
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      estimateRevisionItem: {
        update: vi.fn().mockResolvedValue({}),
        findMany: vi.fn().mockResolvedValue([
          { decision: 'approved', item_type: 'labor', quantity: 1, unit_price: 1500 },
          { decision: 'rejected', item_type: 'part', quantity: 2, unit_price: 1750 },
        ]),
      },
      estimateItemDecision: {
        create: vi.fn().mockResolvedValue({ id: 'dec-1', decision: 'approved' }),
      },
      repairEstimate: {
        update: vi.fn().mockResolvedValue({}),
      },
    };
    const prisma: any = {
      customer: { findUnique: vi.fn().mockResolvedValue({ id: 'cust-1' }) },
      repairJob: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'job-1',
          job_number: 'SF-2026-0009',
          status: 'awaiting_approval',
          estimate: { id: 'est-1' },
          vehicle: { customer_id: 'cust-1' },
        }),
      },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
      user: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn(async (fn: any) => fn(tx)),
    };
    const service = new RepairJobService(prisma);

    await service.decideEstimateItem('user-1', 'job-1', {
      revision_item_id: 'item-1',
      decision: 'approved',
    });

    expect(tx.repairEstimate.update).toHaveBeenCalledWith({
      where: { id: 'est-1' },
      data: expect.objectContaining({
        status: 'approved',
        labor_amount: 1500,
        parts_amount: 0,
        total_amount: 1500,
      }),
    });
  });

  it.each(['scheduled', 'in_progress', 'ready_for_pickup', 'delivered'])(
    'rejects estimate decisions once the job has moved past approval (%s)',
    async (status) => {
      const prisma: any = {
        customer: { findUnique: vi.fn().mockResolvedValue({ id: 'cust-1' }) },
        repairJob: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'job-1',
            job_number: 'SF-2026-0009',
            status,
            estimate: { id: 'est-1', status: 'approved' },
            vehicle: { customer_id: 'cust-1' },
          }),
        },
        $transaction: vi.fn(),
      };
      const service = new RepairJobService(prisma);

      await expect(
        service.decideEstimateItem('user-1', 'job-1', {
          revision_item_id: 'item-1',
          decision: 'rejected',
        }),
      ).rejects.toThrow('awaiting your approval');
      await expect(
        service.decideEstimate('user-1', 'job-1', { decision: 'rejected' } as any),
      ).rejects.toThrow('awaiting your approval');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );
});

describe('RepairJobService updateInspectionReport', () => {
  it('deletes removed findings, updates kept findings, and creates new findings in one transaction', async () => {
    const tx: any = {
      inspectionFinding: {
        findFirst: vi.fn().mockResolvedValue({ id: 'finding-1', inspection_report_id: 'report-1' }),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({ id: 'finding-1' }),
        create: vi.fn().mockResolvedValue({ id: 'finding-2' }),
      },
      inspectionReport: {
        updateMany: vi.fn().mockResolvedValue({count:1}),
        update: vi.fn().mockResolvedValue({ id: 'report-1', status: 'draft', findings: [] }),
      },
      auditLog: { create: vi.fn().mockResolvedValue({ id: 'audit-1' }) },
    };
    const prisma: any = {
      repairJob: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'job-1',
          job_number: 'SF-2026-0010',
          assigned_inspector_id: 'inspector-1',
          checked_in_at: new Date(),
          inspection_report: {
            id: 'report-1',
            status: 'draft',
            findings: [{ id: 'finding-1' }, { id: 'finding-removed' }],
          },
        }),
      },
      $transaction: vi.fn((callback: any) => callback(tx)),
    };
    const service = new RepairJobService(prisma);

    await service.updateInspectionReport('inspector-1', 'job-1', {
      findings: [
        {
          id: 'finding-1',
          component: 'Front brakes',
          description: 'Pads worn',
          result: 'attention_needed',
          severity: 'high',
          recommendation: 'Replace front pads',
          source: 'discovered_issue',
        },
        {
          component: 'Battery',
          description: 'Low cranking voltage',
          result: 'attention_needed',
          severity: 'medium',
          recommendation: 'Replace battery',
          source: 'discovered_issue',
        },
      ],
    });

    expect(tx.inspectionFinding.findFirst).toHaveBeenCalledWith({
      where: { id: 'finding-1', inspection_report_id: 'report-1' },
    });
    expect(tx.inspectionFinding.deleteMany).toHaveBeenCalledWith({
      where: {
        inspection_report_id: 'report-1',
        id: { notIn: ['finding-1'] },
      },
    });
    expect(tx.inspectionFinding.update).toHaveBeenCalledWith({
      where: { id: 'finding-1' },
      data: expect.objectContaining({ component: 'Front brakes' }),
    });
    expect(tx.inspectionFinding.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        component: 'Battery',
        inspection_report_id: 'report-1',
      }),
    });
  });
});
