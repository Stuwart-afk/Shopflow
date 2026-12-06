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

function makeAssignmentHarness(options: any = {}) {
  const job = {
    id: 'job-1',
    job_number: 'SF-2026-0001',
    status: 'scheduled',
    assigned_mechanic_id: null,
    assigned_mechanic: null,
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
    repairJob: {
      findUnique: vi.fn().mockResolvedValue(job),
      update: vi.fn().mockImplementation(({ data }: any) => Promise.resolve({
        ...job,
        ...data,
        assigned_mechanic: { id: mechanic.id, name: mechanic.name },
      })),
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
    expect(tx.repairJob.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'job-1' },
      data: { assigned_mechanic_id: mechanic.id },
    }));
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

  it('allows assignment when the current revision has an approved item even if other items are excluded or pending', async () => {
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

    await service.assign('advisor-1', 'job-1', { mechanic_id: 'mechanic-new' });

    expect(tx.repairJob.update).toHaveBeenCalledOnce();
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
    expect(tx.repairJob.update.mock.calls[0][0].data).toEqual({ assigned_mechanic_id: 'mechanic-new' });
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
      repairJob: { findMany: vi.fn().mockResolvedValue([job]) },
    };

    const [assignedJob] = await new RepairJobService(prisma).listAssigned('mechanic-new');

    expect(assignedJob.estimate!.revisions).toEqual([currentRevision]);
    expect(assignedJob.estimate!.items).toEqual(currentRevision.items);
    expect(assignedJob.inspection_report!.findings).toEqual(submittedFindings);
    expect(prisma.repairJob.findMany.mock.calls[0][0].include.estimate.include.revisions)
      .toMatchObject({ take: 1, orderBy: { revision_number: 'desc' } });
  });

  it('does not expose draft inspection findings to mechanics', async () => {
    const job: any = {
      id: 'job-1',
      estimate: null,
      inspection_report: { status: 'draft', findings: [{ id: 'draft-finding' }] },
      notes: [],
    };
    const prisma: any = {
      repairJob: { findMany: vi.fn().mockResolvedValue([job]) },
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
    repairJob: {
      findUnique: vi.fn().mockResolvedValueOnce(job).mockResolvedValue(updatedJob),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    jobStatusHistory: {
      create: vi.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'history-1', ...data })),
    },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    repairEstimate: {
      findUnique: vi.fn().mockResolvedValue({ revisions: [currentRevision] }),
    },
    estimateRevision: { findFirst: vi.fn().mockResolvedValue(currentRevision) },
    repairPartUsed: {
      findMany: vi.fn().mockResolvedValue(options.parts ?? []),
    },
    repairLaborEntry: {
      findMany: vi.fn().mockResolvedValue(options.labor ?? [
        { estimate_revision_item_id: 'approved-labor' },
      ]),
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
    })).rejects.toThrow('Mechanics may only start');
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

  it('requires advisor authorization before submitted work can return to the mechanic', async () => {
    const mechanicHarness = makeStatusHarness({
      job: { status: 'completed_for_quality_check' },
    });
    await expect(mechanicHarness.service.updateStatus(
      'mechanic-new', 'mechanic', 'job-1', { status: 'in_progress' },
    )).rejects.toThrow('Only an administrator or service advisor');
    expect(mechanicHarness.tx.repairJob.updateMany).not.toHaveBeenCalled();

    const advisorHarness = makeStatusHarness({
      job: { status: 'completed_for_quality_check' },
      updatedStatus: 'in_progress',
    });
    await advisorHarness.service.updateStatus(
      'advisor-1', 'service_advisor', 'job-1', { status: 'in_progress' },
    );
    expect(advisorHarness.tx.auditLog.create.mock.calls[0][0].data.action)
      .toBe('repair_returned_to_work');
    expect(advisorHarness.prisma.notification.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ user_id: 'mechanic-new', type: 'repair_returned_to_work' }),
    }));

    const legacyHarness = makeStatusHarness({
      job: { status: 'quality_check' },
      updatedStatus: 'in_progress',
    });
    await legacyHarness.service.updateStatus(
      'advisor-1', 'service_advisor', 'job-1', { status: 'in_progress' },
    );
    expect(legacyHarness.tx.auditLog.create.mock.calls[0][0].data.action)
      .toBe('repair_returned_to_work');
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
