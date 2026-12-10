import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  assertCanReturnFromQualityCheck,
  assertInspectionSubmittedForEstimate,
  REPAIR_JOB_TRANSITIONS,
} from './repair-job.domain.js';

describe('RepairJobDomain (DDD Business Rules)', () => {
  it('allows awaiting_approval -> cancelled and on_hold -> scheduled', () => {
    expect(REPAIR_JOB_TRANSITIONS.awaiting_approval).toContain('cancelled');
    expect(REPAIR_JOB_TRANSITIONS.on_hold).toContain('scheduled');
  });

  it('blocks preparing an estimate unless inspection report is submitted', () => {
    expect(() =>
      assertInspectionSubmittedForEstimate({
        status: 'inspection',
        inspection_report: null,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      assertInspectionSubmittedForEstimate({
        status: 'inspection',
        inspection_report: { status: 'draft' },
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      assertInspectionSubmittedForEstimate({
        status: 'inspection',
        inspection_report: { status: 'submitted' },
      }),
    ).not.toThrow();

    expect(() =>
      assertInspectionSubmittedForEstimate({
        status: 'on_hold',
        inspection_report: { status: 'submitted' },
        hasMechanicRevisionProposal: false,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      assertInspectionSubmittedForEstimate({
        status: 'on_hold',
        inspection_report: { status: 'submitted' },
        hasMechanicRevisionProposal: true,
      }),
    ).not.toThrow();

    expect(() =>
      assertInspectionSubmittedForEstimate({
        status: 'awaiting_approval',
        inspection_report: { status: 'submitted' },
        latestRevisionStatus: 'sent',
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      assertInspectionSubmittedForEstimate({
        status: 'awaiting_approval',
        inspection_report: { status: 'submitted' },
        latestRevisionStatus: 'rejected',
      }),
    ).not.toThrow();
  });

  it('blocks service_advisor from returning QC work to mechanic while allowing admin override', () => {
    expect(() => assertCanReturnFromQualityCheck('service_advisor')).toThrow(
      ForbiddenException,
    );
    expect(() => assertCanReturnFromQualityCheck('admin')).not.toThrow();
  });
});
