import { describe, expect, it, vi } from 'vitest';
import { OperationsService } from './operations.service.js';

function makePrisma(job: any = null) {
  return {
    customer: { findUnique: vi.fn().mockResolvedValue({ id: 'customer-1' }) },
    vehicle: { findMany: vi.fn().mockResolvedValue([{ id: 'vehicle-1', make: 'Toyota', model: 'Vios', year: 2022, plate_number: 'ABC-123' }]) },
    appointment: { findMany: vi.fn().mockResolvedValue([]) },
    repairJob: { findMany: vi.fn().mockResolvedValue(job ? [job] : []) },
  } as any;
}

const baseJob = {
  id: 'job-1',
  job_number: 'SF-0001',
  vehicle_id: 'vehicle-1',
  status: 'delivered',
  work_performed: 'Replaced approved brake pads',
  completed_at: new Date('2026-12-05T10:00:00Z'),
  updated_at: new Date('2026-12-06T10:00:00Z'),
  vehicle: { id: 'vehicle-1', make: 'Toyota', model: 'Vios', year: 2022, plate_number: 'ABC-123' },
  appointment: { id: 'appointment-1', start_at: new Date(), end_at: new Date(), status: 'completed', service: { id: 'service-1', name: 'Brake service', description: null } },
  assigned_mechanic: { id: 'mechanic-1', name: 'Mechanic One', role: 'mechanic' },
  inspection_report: { id: 'inspection-1', status: 'submitted', submitted_at: new Date(), findings: [{ id: 'finding-1', component: 'Brakes', description: 'Pad wear', result: 'fail', severity: 'medium', recommendation: 'Replace pads', source: 'inspection' }] },
  estimate: { revisions: [{ id: 'revision-1', revision_number: 1, status: 'approved', customer_decision_at: new Date(), items: [
    { id: 'approved-1', description: 'Brake pads', quantity: 1, unit_price: 2500, item_type: 'part', source_type: 'inspection_finding', source_label: 'Brake finding', decision: 'approved', decisions: [{ decision: 'approved', decided_at: new Date() }] },
    { id: 'rejected-1', description: 'Tire rotation', quantity: 1, unit_price: 500, item_type: 'labor', source_type: 'inspection_finding', source_label: 'Tire finding', decision: 'rejected', decisions: [{ decision: 'rejected', decided_at: new Date() }] },
    { id: 'deferred-1', description: 'Battery replacement', quantity: 1, unit_price: 4000, item_type: 'part', source_type: 'inspection_finding', source_label: 'Battery finding', decision: 'deferred', decisions: [{ decision: 'deferred', decided_at: new Date() }] },
  ] }] },
  parts_used: [{ id: 'part-1', part_name: 'Brake pad set', part_number: 'BP-1', quantity: 1, estimate_revision_item_id: 'approved-1', created_at: new Date() }],
  labor_entries: [{ id: 'labor-1', description: 'Install brake pads', minutes_worked: 60, estimate_revision_item_id: 'approved-1', created_at: new Date() }],
  quality_inspections: [
    { id: 'attempt-1', attempt_number: 1, status: 'submitted', outcome: 'failed', submitted_at: new Date(), estimate_revision_id: 'revision-1', checklist_items: [{ id: 'check-1', label: 'Brake test', result: 'fail' }] },
    { id: 'attempt-2', attempt_number: 2, status: 'submitted', outcome: 'passed', submitted_at: new Date(), estimate_revision_id: 'revision-1', checklist_items: [{ id: 'check-2', label: 'Brake test', result: 'pass' }] },
  ],
  delivery: { delivered_at: new Date(), recipient_type: 'registered_customer', recipient_name: 'Taylor Customer', recipient_relationship: null },
  notes: [{ id: 'note-1', note: 'Your vehicle is ready.', created_at: new Date() }],
};

describe('Phase 12 customer vehicle and service history', () => {
  it('filters vehicles, appointments, and repair jobs by the authenticated customer', async () => {
    const prisma = makePrisma(baseJob);
    const result = await new OperationsService(prisma).history('customer-user');

    expect(prisma.vehicle.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { customer_id: 'customer-1' } }));
    expect(prisma.appointment.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { customer_id: 'customer-1' } }));
    expect(prisma.repairJob.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { vehicle: { customer_id: 'customer-1' } } }));
    expect(result.vehicles).toHaveLength(1);
    expect(result.repairs[0].vehicle.id).toBe('vehicle-1');
  });

  it('separates approved, rejected, and deferred decisions from completed work', async () => {
    const result = await new OperationsService(makePrisma(baseJob)).history('customer-user');
    const repair = result.repairs[0];

    expect(repair.recommendations.approved.map((item: any) => item.id)).toEqual(['approved-1']);
    expect(repair.recommendations.rejected.map((item: any) => item.id)).toEqual(['rejected-1']);
    expect(repair.recommendations.deferred.map((item: any) => item.id)).toEqual(['deferred-1']);
    expect(repair.completed_work).toBe('Replaced approved brake pads');
    expect(repair.parts_used.map((item: any) => item.id)).toEqual(['part-1']);
    expect(repair.labor_performed.map((item: any) => item.id)).toEqual(['labor-1']);
    expect(repair.recommendations.rejected).not.toContainEqual(expect.objectContaining({ id: 'part-1' }));
  });

  it('keeps cancelled and active repairs out of completed work', async () => {
    const cancelled = { ...baseJob, id: 'job-cancelled', status: 'cancelled', work_performed: 'Should not be shown as completed' };
    const active = { ...baseJob, id: 'job-active', status: 'in_progress', work_performed: 'Not finished' };
    const prisma = makePrisma();
    prisma.repairJob.findMany.mockResolvedValue([cancelled, active]);
    const result = await new OperationsService(prisma).history('customer-user');

    expect(result.repairs).toHaveLength(2);
    expect(result.repairs.every((repair: any) => repair.completed_work === null)).toBe(true);
    expect(result.repairs.every((repair: any) => repair.parts_used.length === 0 && repair.labor_performed.length === 0)).toBe(true);
  });

  it('preserves inspection attempt sequence and exposes only safe mechanic and inspection fields', async () => {
    const result = await new OperationsService(makePrisma(baseJob)).history('customer-user');
    const repair = result.repairs[0];

    expect(repair.quality_inspections.map((attempt: any) => attempt.outcome)).toEqual(['failed', 'passed']);
    expect(repair.final_quality_result).toBe('passed');
    expect(repair.mechanic).toEqual({ id: 'mechanic-1', name: 'Mechanic One', role: 'mechanic' });
    expect(repair.quality_inspections[0]).not.toHaveProperty('notes');
    expect(repair.delivery).not.toHaveProperty('identity_verification_method');
    expect(repair.delivery).not.toHaveProperty('identity_verified');
  });

  it('does not expose audit or internal notes through the customer projection', async () => {
    const prisma = makePrisma(baseJob);
    const result = await new OperationsService(prisma).history('customer-user');
    const query = prisma.repairJob.findMany.mock.calls[0][0];

    expect(query.select).not.toHaveProperty('audit_logs');
    expect(query.select.notes.where).toEqual({ visibility: 'customer' });
    expect(result.repairs[0].service_notes).toEqual([{ id: 'note-1', note: 'Your vehicle is ready.', created_at: expect.any(Date) }]);
  });
});
