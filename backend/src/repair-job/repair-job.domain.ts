import { BadRequestException, ForbiddenException } from '@nestjs/common';

export const REPAIR_JOB_TRANSITIONS: Record<string, string[]> = {
  received: ['inspection', 'cancelled'],
  inspection: ['awaiting_approval', 'on_hold'],
  awaiting_approval: ['scheduled', 'on_hold', 'cancelled'],
  scheduled: ['in_progress', 'on_hold'],
  in_progress: ['completed_for_quality_check', 'on_hold'],
  completed_for_quality_check: ['in_progress'],
  quality_check: ['in_progress'],
  ready_for_pickup: ['delivered'],
  on_hold: ['inspection', 'awaiting_approval', 'scheduled', 'in_progress', 'cancelled'],
  delivered: [],
  cancelled: [],
};

export const MECHANIC_PROPOSAL_PREFIX = '[MECHANIC_PROPOSAL]';

export function assertInspectionSubmittedForEstimate(job: {
  status: string;
  inspection_report?: { status?: string | null } | null;
  hasMechanicRevisionProposal?: boolean;
}) {
  if (job.status !== 'inspection' && job.status !== 'on_hold') {
    throw new BadRequestException(
      'Estimates can only be sent for repair jobs in inspection or on hold after a mechanic proposal',
    );
  }
  if (job.inspection_report?.status !== 'submitted') {
    throw new BadRequestException(
      'An inspection report must be submitted by the vehicle inspector before preparing an estimate',
    );
  }
  if (job.status === 'on_hold' && !job.hasMechanicRevisionProposal) {
    throw new BadRequestException(
      'A mechanic additional-work proposal is required before revising an estimate while on hold',
    );
  }
}

export function summarizeAllEstimateStatements(
  revisions: Array<{
    items: Array<{
      decision: string | null;
      item_type: string;
      quantity: unknown;
      unit_price: unknown;
    }>;
  }>,
) {
  const allItems = revisions.flatMap((rev) => rev.items);
  const hasPending = allItems.some(
    (entry) => !entry.decision || entry.decision === 'pending',
  );
  const approvedItems = allItems.filter(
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

export function assertCanReturnFromQualityCheck(role: string) {
  if (role !== 'admin') {
    throw new ForbiddenException(
      'Only an administrator or the assigned vehicle inspector (via failed quality inspection) can return submitted work to the mechanic',
    );
  }
}
