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
  latestRevisionStatus?: string | null;
}) {
  const canNegotiateRejectedQuote =
    job.status === 'awaiting_approval' &&
    job.latestRevisionStatus === 'rejected';
  if (
    job.status !== 'inspection' &&
    job.status !== 'on_hold' &&
    !canNegotiateRejectedQuote
  ) {
    throw new BadRequestException(
      'Estimates can only be sent for repair jobs in inspection, awaiting a revised quote after rejection, or on hold after a mechanic proposal',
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

export function assertCanReturnFromQualityCheck(role: string) {
  if (role !== 'admin') {
    throw new ForbiddenException(
      'Only an administrator or the assigned vehicle inspector (via failed quality inspection) can return submitted work to the mechanic',
    );
  }
}
