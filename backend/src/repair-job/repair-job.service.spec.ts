import { describe, expect, it, vi } from 'vitest';
import { RepairJobService, transitions } from './repair-job.service.js';

describe('repair status transitions', () => {
  it('allows the normal inspection-to-approval flow', () => {
    expect(transitions.inspection).toContain('awaiting_approval');
    expect(transitions.awaiting_approval).toContain('scheduled');
    expect(transitions.scheduled).toContain('in_progress');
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

function makeDocumentationHarness(currentItems: any[]) {
  const job = { id: 'job-1', assigned_mechanic_id: 'mechanic-new' };
  const tx: any = {
    repairJob: {
      update: vi.fn().mockResolvedValue(job),
      findUnique: vi.fn().mockResolvedValue(job),
    },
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
    repairJob: { findUnique: vi.fn().mockResolvedValue(job) },
    estimateRevision: {
      findFirst: vi.fn().mockResolvedValue({ id: 'revision-current', items: currentItems }),
    },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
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
});
